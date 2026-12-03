import { toPrintable } from "./codepages";
import type { CodePage } from "./models";

/**
 * A ticket as a printer-independent document. Drivers (ESC/POS today) turn it into the printer's
 * language; the text renderer shows the same layout as a preview.
 */

export type TextSize =
  /** Normal font. */
  | "normal"
  /** Double height: same characters per line, more visible. */
  | "tall"
  /** Double width and height: half the characters per line. */
  | "big";

export type Align = "left" | "center" | "right";

export interface RowCell {
  text: string;
  /** Columns the cell takes (longer text pushes the rest of the row to the right). */
  width: number;
  align?: "left" | "right";
}

export type Block =
  | {
      kind: "text";
      text: string;
      align?: Align;
      bold?: boolean;
      size?: TextSize;
      /** White on black. */
      invert?: boolean;
      /** Every line starts this many columns in. */
      indent?: number;
      /** Continuation lines start this many further columns in (lists, quantities). */
      hang?: number;
    }
  /** Text on the left, value on the right (prices, totals). */
  | { kind: "pair"; left: string; right: string; bold?: boolean; size?: TextSize; indent?: number }
  /**
   * Table row, like a till receipt: fixed-width cells (quantity, price), then text that wraps
   * within its own column, and a value on the right of the first line.
   */
  | {
      kind: "row";
      cells: RowCell[];
      text: string;
      right?: string;
      bold?: boolean;
      size?: TextSize;
    }
  | { kind: "rule"; char?: "-" | "=" }
  | { kind: "feed"; lines?: number }
  | { kind: "cut" };

export interface TicketDocument {
  blocks: Block[];
}

export interface LaidLine {
  kind: "line";
  text: string;
  align: Align;
  bold: boolean;
  size: TextSize;
  invert: boolean;
}

export type LaidOut = LaidLine | { kind: "feed"; lines: number } | { kind: "cut" };

export interface LayoutOptions {
  columns: number;
  codePage: CodePage;
  /** The printer can print double width/height text. */
  bigText?: boolean;
}

function widthFor(size: TextSize, columns: number): number {
  return size === "big" ? Math.floor(columns / 2) : columns;
}

/** Word wrap; words longer than a line are split. Continuation lines get `hang` leading spaces. */
export function wrap(text: string, width: number, hang = 0): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const indent = " ".repeat(Math.min(hang, Math.max(0, width - 8)));
  const lines: string[] = [];
  let current = "";
  const room = () => width - (lines.length > 0 ? indent.length : 0);
  const push = () => {
    lines.push((lines.length > 0 ? indent : "") + current);
    current = "";
  };
  for (let word of words) {
    while (word.length > 0) {
      const space = current ? 1 : 0;
      if (current.length + space + word.length <= room()) {
        current += (space ? " " : "") + word;
        word = "";
      } else if (!current && word.length > room()) {
        current = word.slice(0, room());
        word = word.slice(room());
        push();
      } else {
        push();
      }
    }
  }
  if (current) push();
  return lines;
}

/** Lines exactly as they will be printed, for a given paper width and character table. */
export function layout(doc: TicketDocument, options: LayoutOptions): LaidOut[] {
  const { columns, codePage } = options;
  const out: LaidOut[] = [];
  const sized = (s: TextSize | undefined): TextSize =>
    options.bigText === false ? "normal" : (s ?? "normal");

  for (const block of doc.blocks) {
    switch (block.kind) {
      case "text": {
        const size = sized(block.size);
        const width = widthFor(size, columns);
        const indent = Math.max(0, Math.min(block.indent ?? 0, width - 12));
        for (const text of wrap(toPrintable(block.text, codePage), width - indent, block.hang ?? 0)) {
          out.push({
            kind: "line",
            text: " ".repeat(indent) + text,
            align: block.align ?? "left",
            bold: !!block.bold,
            size,
            invert: !!block.invert,
          });
        }
        break;
      }
      case "pair": {
        const size = sized(block.size);
        const width = widthFor(size, columns);
        const right = toPrintable(block.right, codePage).trim();
        const indent = " ".repeat(Math.max(0, Math.min(block.indent ?? 0, width - 20)));
        const leftWidth = Math.max(8, width - right.length - 1 - indent.length);
        const left = wrap(toPrintable(block.left, codePage), leftWidth, 2).map((l) => indent + l);
        left.forEach((l, i) => {
          const last = i === left.length - 1;
          const text = last ? l + " ".repeat(Math.max(1, width - l.length - right.length)) + right : l;
          out.push({ kind: "line", text, align: "left", bold: !!block.bold, size, invert: false });
        });
        break;
      }
      case "row": {
        const size = sized(block.size);
        const width = widthFor(size, columns);
        const prefix = block.cells
          .map((c) => {
            const text = toPrintable(c.text, codePage).trim();
            return c.align === "right" ? text.padStart(c.width) : text.padEnd(c.width);
          })
          .map((cell) => `${cell} `)
          .join("");
        const right = block.right ? toPrintable(block.right, codePage).trim() : "";
        const reserved = right ? right.length + 1 : 0;
        const room = width - prefix.length - reserved;
        const text = toPrintable(block.text, codePage);
        const withRight = (l: string) =>
          right ? l + " ".repeat(Math.max(1, width - l.length - right.length)) + right : l;
        let lines: string[];
        if (room >= 10) {
          lines = wrap(text, room).map((l, i) =>
            i === 0 ? withRight(prefix + l) : " ".repeat(prefix.length) + l,
          );
        } else {
          // Narrow paper or big text: cells and value on the first line, the text below at full width.
          const head = prefix.trimEnd();
          lines = [
            ...(head.length + reserved <= width
              ? [withRight(head)]
              : [head, ...(right ? [withRight("")] : [])]),
            ...wrap(text, width - 2).map((l) => `  ${l}`),
          ];
        }
        for (const l of lines)
          out.push({ kind: "line", text: l, align: "left", bold: !!block.bold, size, invert: false });
        break;
      }
      case "rule":
        out.push({
          kind: "line",
          text: (block.char ?? "-").repeat(columns),
          align: "left",
          bold: false,
          size: "normal",
          invert: false,
        });
        break;
      case "feed":
        out.push({ kind: "feed", lines: Math.max(1, Math.min(10, block.lines ?? 1)) });
        break;
      case "cut":
        out.push({ kind: "cut" });
        break;
    }
  }
  return out;
}

/** Plain-text preview of the printed ticket (big text shown in capitals, one cell per character). */
export function renderText(doc: TicketDocument, options: LayoutOptions): string {
  const { columns } = options;
  const rows: string[] = [];
  for (const item of layout(doc, options)) {
    if (item.kind === "feed") {
      for (let i = 0; i < item.lines; i++) rows.push("");
      continue;
    }
    if (item.kind === "cut") {
      rows.push("✂" + "┈".repeat(columns - 1));
      continue;
    }
    const text = item.size === "big" ? [...item.text].join(" ").trimEnd() : item.text;
    const pad = Math.max(0, columns - text.length);
    const left = item.align === "center" ? Math.floor(pad / 2) : item.align === "right" ? pad : 0;
    rows.push((" ".repeat(left) + text).trimEnd());
  }
  return rows.join("\n");
}
