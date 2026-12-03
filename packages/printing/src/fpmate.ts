import { layout, type TicketDocument } from "./document";
import type { CodePage } from "./models";

/**
 * Epson fiscal printers (RT: FP-81 II, FP-90 III…), often used in Italy for kitchen and bar tickets
 * too. They are driven over HTTP (fpmate.cgi, Epson's fiscal ePOS-Print XML), not with raw ESC/POS:
 * the ticket is printed as a NON-FISCAL document, which never touches receipts or fiscal memory.
 *
 * Fonts: 1 normal, 2 bold, 3 double height, 4 bold double height (no double width: "big" text is
 * printed double height at full width).
 */

export interface FpMateOptions {
  columns: number;
  codePage: CodePage;
}

function attr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const ENVELOPE_START =
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">\n<s:Body>\n';
const ENVELOPE_END = "</s:Body>\n</s:Envelope>\n";

/** One non-fiscal document (one paper cut) as the fpmate XML request. */
function renderDocument(doc: TicketDocument, options: FpMateOptions): string {
  // No double width on these printers: big text becomes double height at full width.
  const flat: TicketDocument = {
    blocks: doc.blocks.map((b) => ("size" in b && b.size === "big" ? { ...b, size: "tall" as const } : b)),
  };
  const out: string[] = ["<printerNonFiscal>", '<beginNonFiscal operator="1" />'];
  const line = (text: string, font: number) =>
    out.push(`<printNormal operator="1" font="${font}" data="${attr(text.length ? text : " ")}" />`);
  for (const item of layout(flat, { columns: options.columns, codePage: options.codePage, bigText: true })) {
    if (item.kind === "feed") {
      for (let i = 0; i < item.lines; i++) line(" ", 1);
      continue;
    }
    if (item.kind === "cut") continue;
    const bold = item.bold || item.invert;
    const tall = item.size !== "normal";
    const font = tall ? (bold ? 4 : 3) : bold ? 2 : 1;
    const text = item.text.trimEnd();
    const pad = Math.max(0, options.columns - text.length);
    const left = item.align === "center" ? Math.floor(pad / 2) : item.align === "right" ? pad : 0;
    line(" ".repeat(left) + text, font);
  }
  out.push('<endNonFiscal operator="1" />', "</printerNonFiscal>");
  return ENVELOPE_START + out.join("\n") + "\n" + ENVELOPE_END;
}

/**
 * Data for the local print service: one fpmate request per copy, as JSON
 * `{ "documents": [xml, …] }` (each document ends with its own cut).
 */
export function renderFpMate(doc: TicketDocument, options: FpMateOptions, copies = 1): string {
  const one = renderDocument(doc, options);
  const total = Math.max(1, Math.min(5, copies));
  return JSON.stringify({ documents: Array.from({ length: total }, () => one) });
}
