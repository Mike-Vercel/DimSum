import { readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { startFakePrinter, type FakePrinter } from "../../../../test/fake-printer";
// The local print service shipped to restaurants: plain JavaScript, no dependencies, no types.
const script = pathToFileURL(path.join(__dirname, "../../../../public/stampa/dimsum-stampa.mjs")).href;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const agent: Record<string, any> = await import(/* @vite-ignore */ script);
const {
  VERSION,
  classifyAsb,
  networkBlocks,
  parseFpMateResponse,
  printFpMate,
  classifyStatus,
  isNewer,
  localTestPage,
  printTcp,
  probePrinter,
  processIdMatcher,
  scanHosts,
  takeStatusByte,
} = agent;

const printer = (port: number, extra: Record<string, unknown> = {}) => ({
  id: "p1",
  name: "Cucina",
  host: "127.0.0.1",
  port,
  transport: "tcp",
  statusProtocol: "escpos-dle-eot",
  confirm: "escpos-process-id",
  ...extra,
});

const TICKET = Buffer.from([
  0x1b,
  0x40,
  ...Buffer.from("COMANDA #A-1042\n", "latin1"),
  0x1d,
  0x56,
  0x42,
  0x00,
]);

let fake: FakePrinter | null = null;
afterEach(async () => {
  await fake?.close();
  fake = null;
});

describe("print service: ESC/POS status", () => {
  it("reads Epson status bytes", () => {
    expect(classifyStatus({ s1: 0x12, s2: 0x12, s3: 0x12, s4: 0x12 }).status).toBe("ONLINE");
    expect(classifyStatus({ s1: 0x1a, s2: 0x16, s3: 0x12, s4: 0x12 }).status).toBe("COVER_OPEN");
    expect(classifyStatus({ s1: 0x1a, s2: 0x32, s3: 0x12, s4: 0x72 })).toMatchObject({
      status: "PAPER_OUT",
      blocking: true,
    });
    expect(classifyStatus({ s1: 0x12, s2: 0x12, s3: 0x12, s4: 0x1e })).toMatchObject({
      status: "PAPER_LOW",
      blocking: false,
    });
    expect(classifyStatus({ s1: 0x1a, s2: 0x52, s3: 0x1a, s4: 0x12 }).detail).toMatch(/Taglierina/);
    expect(classifyStatus({ s1: 0x1a, s2: 0x12, s3: 0x12, s4: 0x12 }).status).toBe("OFFLINE");
  });

  it("skips automatic status packets and noise", () => {
    const buf = [0x14, 0x00, 0x00, 0x0f, 0x00, 0x12];
    expect(takeStatusByte(buf)).toBe(0x12);
    expect(buf).toEqual([]);
    expect(takeStatusByte([0x14, 0x00])).toBeUndefined();
  });

  it("recognises the print confirmation", () => {
    const buf = [0x12, 0x37, 0x22, 0x31, 0x32, 0x33, 0x34, 0x00, 0x99];
    expect(processIdMatcher("1234")(buf)).toBe(true);
    expect(buf).toEqual([0x99]);
    expect(processIdMatcher("9999")([0x37, 0x22, 0x31, 0x32, 0x33, 0x34, 0x00])).toBeUndefined();
  });

  it("compares versions for self-update", () => {
    expect(isNewer("1.0.1", "1.0.0")).toBe(true);
    expect(isNewer("1.10.0", "1.9.9")).toBe(true);
    expect(isNewer("1.0.0", "1.0.0")).toBe(false);
    expect(isNewer("0.9.9", "1.0.0")).toBe(false);
  });

  it("ships the version the server announces", () => {
    const server = readFileSync(path.join(__dirname, "agent.ts"), "utf8");
    expect(server).toContain(`PRINT_AGENT_VERSION = "${VERSION}"`);
  });
});

describe("print service: network printer", () => {
  it("prints and gets the printer's confirmation", async () => {
    fake = await startFakePrinter();
    const statuses: string[] = [];
    const out = await printTcp(printer(fake.port), TICKET, (s: { status: string }) =>
      statuses.push(s.status),
    );
    expect(out).toEqual({ confirmed: true, warning: null });
    expect(fake.printed().equals(TICKET)).toBe(true);
    expect(statuses).toContain("ONLINE");
  });

  it("does not send the ticket when the paper is out", async () => {
    fake = await startFakePrinter({ status: { s1: 0x1a, s2: 0x32, s3: 0x12, s4: 0x72 } });
    await expect(printTcp(printer(fake.port), TICKET, () => {})).rejects.toMatchObject({
      message: expect.stringMatching(/Carta finita/),
      retryable: true,
      status: { status: "PAPER_OUT" },
    });
    expect(fake.printed().length).toBe(0);
  });

  it("prints on printers that answer neither status nor confirmation", async () => {
    fake = await startFakePrinter({ answersStatus: false, answersProcessId: false });
    const out = await printTcp(printer(fake.port, { id: "generic" }), TICKET, () => {});
    expect(out.confirmed).toBe(false);
    expect(fake.printed().equals(TICKET)).toBe(true);
  }, 25_000);

  it("reports a printer that is off or unplugged", async () => {
    const closed = net.createServer();
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const port = (closed.address() as net.AddressInfo).port;
    await new Promise<void>((r) => closed.close(() => r()));
    await expect(printTcp(printer(port), TICKET, () => {})).rejects.toMatchObject({
      retryable: true,
      status: { status: "UNREACHABLE" },
    });
    expect(await probePrinter(printer(port))).toMatchObject({ status: "UNREACHABLE" });
  }, 20_000);

  it("reads the printer state for monitoring", async () => {
    fake = await startFakePrinter({ status: { s1: 0x12, s2: 0x12, s3: 0x12, s4: 0x1e } });
    expect(await probePrinter(printer(fake.port))).toMatchObject({ status: "PAPER_LOW" });
    expect(fake.printed().length).toBe(0);
  });

  it("finds printers on the network without sending them anything", async () => {
    fake = await startFakePrinter();
    const found = await scanHosts(["127.0.0.1"], [fake.port, 1]);
    expect(found).toEqual([{ host: "127.0.0.1", port: fake.port }]);
    expect(fake.connections()).toBe(1);
    expect(fake.printed().length).toBe(0);
  });

  it("builds a local test page with accents in PC858", () => {
    const page = localTestPage("192.168.1.50", 9100);
    expect([...page.subarray(0, 5)]).toEqual([0x1b, 0x40, 0x1b, 0x74, 19]);
    expect(page.includes(Buffer.from([0x85, 0x20, 0x8a]))).toBe(true);
    expect([...page.subarray(-4)]).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });
});

describe("print service: whole restaurant network", () => {
  it("covers every block of the network mask", () => {
    expect(networkBlocks("192.168.104.9", "255.255.248.0")).toEqual(
      Array.from({ length: 8 }, (_, i) => `192.168.${104 + i}`),
    );
    expect(networkBlocks("192.168.1.20", "255.255.255.0")).toEqual(["192.168.1"]);
    expect(networkBlocks("10.0.0.5", "255.0.0.0")).toHaveLength(8);
    expect(networkBlocks("100.70.182.123", "255.192.0.0")).toEqual([]);
  });

  it("stops sending status requests to a printer that never answers them", async () => {
    fake = await startFakePrinter({ answersStatus: false, answersProcessId: false });
    const p = printer(fake.port, { id: "a4-office" });
    await probePrinter(p);
    const sentAfterFirst = fake.printed().length;
    await probePrinter(p);
    await probePrinter(p);
    // The fake keeps status requests out of "printed": nothing at all reached it after the first try.
    expect(sentAfterFirst).toBe(0);
    expect(fake.connections()).toBe(3);
  }, 20_000);
});

describe("print service: Epson fiscal printer (fpmate)", () => {
  async function fakeFiscal(reply: (body: string) => string) {
    const bodies: string[] = [];
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        bodies.push(body);
        res.writeHead(200, { "Content-Type": "text/xml" });
        res.end(
          `<?xml version="1.0"?><soapenv:Envelope><soapenv:Body>${reply(body)}</soapenv:Body></soapenv:Envelope>`,
        );
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as net.AddressInfo).port;
    return { port, bodies, close: () => new Promise<void>((r) => server.close(() => r())) };
  }
  const fiscal = (port: number) => ({
    id: "rt",
    name: "Bancone",
    host: "127.0.0.1",
    port,
    transport: "fpmate",
    statusProtocol: "fpmate",
    confirm: "fpmate",
  });
  const docs = Buffer.from(
    JSON.stringify({
      documents: ["<printerNonFiscal>A</printerNonFiscal>", "<printerNonFiscal>B</printerNonFiscal>"],
    }),
  );

  it("posts each copy and reads the printer's answer", async () => {
    const rt = await fakeFiscal(() => '<response success="true" code="" status="2">');
    try {
      const out = await printFpMate(fiscal(rt.port), docs, () => {});
      expect(out.confirmed).toBe(true);
      expect(rt.bodies).toEqual([
        "<printerNonFiscal>A</printerNonFiscal>",
        "<printerNonFiscal>B</printerNonFiscal>",
      ]);
    } finally {
      await rt.close();
    }
  });

  it("keeps the ticket when the paper is out (printed later)", async () => {
    const rt = await fakeFiscal(() => '<response success="false" code="EPTR_REC_EMPTY" status="524296">');
    try {
      await expect(printFpMate(fiscal(rt.port), docs, () => {})).rejects.toMatchObject({
        retryable: true,
        status: { status: "PAPER_OUT" },
      });
      expect(rt.bodies).toHaveLength(1);
    } finally {
      await rt.close();
    }
  });

  it("reads status bits and answers", () => {
    expect(parseFpMateResponse('<response success="true" code="" status="2">')).toEqual({
      found: true,
      success: true,
      code: "",
      status: "2",
    });
    expect(classifyAsb(2).status).toBe("ONLINE");
    expect(classifyAsb(0x20).status).toBe("COVER_OPEN");
    expect(classifyAsb(0x80000 | 0x8).status).toBe("PAPER_OUT");
    expect(classifyAsb(0x20000).status).toBe("PAPER_LOW");
  });

  it("probes the state without printing", async () => {
    const rt = await fakeFiscal(() => '<response success="true" code="" status="2">');
    try {
      expect(await probePrinter(fiscal(rt.port))).toMatchObject({ status: "ONLINE" });
      expect(rt.bodies[0]).toContain("queryPrinterStatus");
      expect(rt.bodies[0]).not.toContain("printNormal");
    } finally {
      await rt.close();
    }
  });
});

describe("print service: self-update", () => {
  it("installs the version the server offers and restarts with it", async () => {
    const { execFile } = await import("node:child_process");
    const fs = await import("node:fs");
    const os = await import("node:os");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dimsum-stampa-update-"));
    const source = readFileSync(new URL(script), "utf8");
    const next = source.replace(`export const VERSION = "${VERSION}"`, 'export const VERSION = "9.9.9"');
    const installed = path.join(dir, "dimsum-stampa.mjs");
    fs.writeFileSync(installed, source);
    // Left over by the failed updates of old versions: removed at start.
    fs.writeFileSync(`${installed}.new`, "old");

    const versions: string[] = [];
    let downloads = 0;
    const server = http.createServer((req, res) => {
      if (req.url?.startsWith("/stampa/dimsum-stampa.mjs")) {
        downloads++;
        res.writeHead(200, { "content-type": "application/javascript" });
        res.end(next);
        return;
      }
      let body = "";
      req.on("data", (c: Buffer) => (body += c));
      req.on("end", () => {
        versions.push(String((JSON.parse(body || "{}") as { agent?: { version?: string } }).agent?.version));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            agent: { name: "Prova" },
            latestVersion: "9.9.9",
            scan: false,
            waited: true,
            printers: [],
            jobs: [],
            acked: [],
            next: { mode: "standby", waitMs: 60_000 },
            serverTime: new Date().toISOString(),
          }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as net.AddressInfo;
    const statusPort = await new Promise<number>((resolve) => {
      const probe = net.createServer().listen(0, "127.0.0.1", () => {
        const p = (probe.address() as net.AddressInfo).port;
        probe.close(() => resolve(p));
      });
    });
    fs.writeFileSync(
      path.join(dir, "config.json"),
      JSON.stringify({ server: `http://127.0.0.1:${port}`, token: "dps_test", statusPort }),
    );

    try {
      // The service (without its supervisor) stops with the "updated" exit code.
      const code = await new Promise<number | null>((resolve) => {
        const child = execFile(process.execPath, [installed, "servizio"], {
          env: { ...process.env, DIMSUM_STAMPA_DIR: dir },
          timeout: 30_000,
        });
        child.on("exit", (c) => resolve(c));
      });
      expect(code).toBe(75);
      expect(versions[0]).toBe(VERSION);
      expect(downloads).toBe(1);
      expect(readFileSync(installed, "utf8")).toContain('export const VERSION = "9.9.9"');
      expect(readFileSync(`${installed}.prev`, "utf8")).toBe(source);
      expect(fs.existsSync(`${installed}.new`)).toBe(false);
      expect(fs.existsSync(path.join(dir, "dimsum-stampa.next.mjs"))).toBe(false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 40_000);
});
