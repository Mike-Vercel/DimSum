import net from "node:net";

/**
 * A network thermal printer for tests: answers ESC/POS real-time status requests (DLE EOT n) and
 * process ID requests (GS ( H fn48) like an Epson TM, and keeps everything else as printed data.
 */
export interface FakePrinterOptions {
  /** Answers to DLE EOT 1..4 (Epson layout; 0x12 = all fine). */
  status?: { s1: number; s2: number; s3: number; s4: number };
  /** Generic printers may not answer status requests at all. */
  answersStatus?: boolean;
  /** Models without "process ID response". */
  answersProcessId?: boolean;
}

export interface FakePrinter {
  port: number;
  /** Printed bytes (status/confirmation requests removed). */
  printed: () => Buffer;
  connections: () => number;
  setStatus: (status: FakePrinterOptions["status"]) => void;
  close: () => Promise<void>;
}

export async function startFakePrinter(options: FakePrinterOptions = {}): Promise<FakePrinter> {
  let status = options.status ?? { s1: 0x12, s2: 0x12, s3: 0x12, s4: 0x12 };
  const printed: number[] = [];
  let connections = 0;
  const server = net.createServer((socket) => {
    connections++;
    let buf: number[] = [];
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      buf.push(...chunk);
      for (;;) {
        const dle = buf.findIndex((b, i) => b === 0x10 && buf[i + 1] === 0x04);
        const gsh = buf.findIndex(
          (b, i) => b === 0x1d && buf[i + 1] === 0x28 && buf[i + 2] === 0x48 && buf[i + 3] === 0x06,
        );
        const next = [dle, gsh].filter((i) => i >= 0).sort((a, b) => a - b)[0];
        if (next === undefined) {
          printed.push(...buf);
          buf = [];
          return;
        }
        printed.push(...buf.slice(0, next));
        buf = buf.slice(next);
        if (next === dle) {
          if (buf.length < 3) return;
          const n = buf[2]!;
          buf = buf.slice(3);
          if (options.answersStatus !== false) {
            const byte = n === 1 ? status.s1 : n === 2 ? status.s2 : n === 3 ? status.s3 : status.s4;
            socket.write(Buffer.from([byte]));
          }
        } else {
          if (buf.length < 11) return;
          const id = buf.slice(7, 11);
          buf = buf.slice(11);
          if (options.answersProcessId !== false)
            setTimeout(() => socket.write(Buffer.from([0x37, 0x22, ...id, 0x00])), 30);
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as net.AddressInfo).port;
  return {
    port,
    printed: () => Buffer.from(printed),
    connections: () => connections,
    setStatus: (s) => {
      if (s) status = s;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
