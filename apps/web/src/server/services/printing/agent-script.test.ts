import { readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { startFakePrinter, type FakePrinter } from "../../../../test/fake-printer";
// The local print service shipped to restaurants: plain JavaScript, no dependencies, no types.
const script = pathToFileURL(path.join(__dirname, "../../../../public/stampa/dimsum-stampa.mjs")).href;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const agent: Record<string, any> = await import(/* @vite-ignore */ script);
const {
  VERSION,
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
