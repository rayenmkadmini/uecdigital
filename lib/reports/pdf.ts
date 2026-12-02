import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

/**
 * Tiny layout engine on top of pdf-lib (pure JS, works on Vercel/Node without
 * native deps): headings, paragraphs, key/value grids, tables with page breaks,
 * KPI tiles and a simple bar chart. Text is sanitised to WinAnsi.
 */

const A4 = { w: 595.28, h: 841.89 };
const M = 44;
const BRAND = rgb(0.84, 0.16, 0.22);
const INK = rgb(0.09, 0.11, 0.17);
const MUTED = rgb(0.42, 0.46, 0.53);
const LINE = rgb(0.88, 0.9, 0.93);
const ZEBRA = rgb(0.97, 0.98, 0.99);

const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ".split(""));
const REPLACEMENTS: Record<string, string> = {
  "→": "->",
  "←": "<-",
  "★": "*",
  "☆": "*",
  "✔": "v",
  "✓": "v",
  "▲": "+",
  "▼": "-",
  "≥": ">=",
  "≤": "<=",
  " ": " ",
  " ": " ",
};

export function sanitize(text: string): string {
  let out = "";
  for (const ch of String(text ?? "")) {
    if (REPLACEMENTS[ch] !== undefined) out += REPLACEMENTS[ch];
    else if (ch === "\n" || ch === "\t") out += " ";
    else if (ch.charCodeAt(0) < 256 && ch.charCodeAt(0) >= 32) out += ch;
    else if (WIN_ANSI_EXTRA.has(ch)) out += ch;
    else if (/\p{Extended_Pictographic}/u.test(ch)) out += "";
    else out += "?";
  }
  return out;
}

export interface TableColumn {
  header: string;
  width: number; // fraction of the content width
  align?: "left" | "right" | "center";
}

export class ReportPdf {
  private doc!: PDFDocument;
  private page!: PDFPage;
  private font!: PDFFont;
  private bold!: PDFFont;
  private y = 0;
  private readonly title: string;
  private readonly subtitle: string;

  private constructor(title: string, subtitle: string) {
    this.title = title;
    this.subtitle = subtitle;
  }

  static async create(title: string, subtitle: string): Promise<ReportPdf> {
    const r = new ReportPdf(title, subtitle);
    r.doc = await PDFDocument.create();
    r.doc.setTitle(sanitize(title));
    r.doc.setAuthor("UEC — Digital Manager");
    r.doc.setCreator("UEC Digital Manager");
    r.font = await r.doc.embedFont(StandardFonts.Helvetica);
    r.bold = await r.doc.embedFont(StandardFonts.HelveticaBold);
    r.newPage(true);
    return r;
  }

  private get width() {
    return A4.w - 2 * M;
  }

  private newPage(first = false) {
    this.page = this.doc.addPage([A4.w, A4.h]);
    if (first) {
      this.page.drawRectangle({ x: 0, y: A4.h - 96, width: A4.w, height: 96, color: INK });
      this.page.drawRectangle({ x: 0, y: A4.h - 100, width: A4.w, height: 4, color: BRAND });
      this.page.drawText("UEC · DIGITAL MANAGER", { x: M, y: A4.h - 34, size: 9, font: this.bold, color: rgb(0.96, 0.45, 0.5) });
      this.page.drawText(sanitize(this.title), { x: M, y: A4.h - 60, size: 19, font: this.bold, color: rgb(1, 1, 1) });
      this.page.drawText(sanitize(this.subtitle), { x: M, y: A4.h - 80, size: 10, font: this.font, color: rgb(0.8, 0.83, 0.88) });
      this.y = A4.h - 126;
    } else {
      this.page.drawText(sanitize(this.title), { x: M, y: A4.h - 30, size: 9, font: this.bold, color: MUTED });
      this.page.drawLine({ start: { x: M, y: A4.h - 38 }, end: { x: A4.w - M, y: A4.h - 38 }, thickness: 0.6, color: LINE });
      this.y = A4.h - 58;
    }
  }

  private ensure(space: number) {
    if (this.y - space < M + 20) this.newPage();
  }

  private wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
    const words = sanitize(text).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
      else {
        if (line) lines.push(line);
        let chunk = w;
        while (font.widthOfTextAtSize(chunk, size) > maxWidth && chunk.length > 1) {
          let cut = chunk.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(chunk.slice(0, cut), size) > maxWidth) cut--;
          lines.push(chunk.slice(0, cut));
          chunk = chunk.slice(cut);
        }
        line = chunk;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  heading(text: string) {
    this.ensure(40);
    this.y -= 8;
    this.page.drawRectangle({ x: M, y: this.y - 2, width: 3, height: 14, color: BRAND });
    this.page.drawText(sanitize(text), { x: M + 9, y: this.y, size: 13, font: this.bold, color: INK });
    this.y -= 20;
  }

  paragraph(text: string, opts: { size?: number; color?: RGB; bold?: boolean } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    for (const line of this.wrap(text, font, size, this.width)) {
      this.ensure(size + 4);
      this.page.drawText(line, { x: M, y: this.y, size, font, color: opts.color ?? INK });
      this.y -= size + 4;
    }
    this.y -= 4;
  }

  bullets(items: string[], color: RGB = INK) {
    for (const item of items) {
      const lines = this.wrap(item, this.font, 10, this.width - 14);
      lines.forEach((line, i) => {
        this.ensure(14);
        if (i === 0) this.page.drawText("•", { x: M + 2, y: this.y, size: 10, font: this.bold, color: BRAND });
        this.page.drawText(line, { x: M + 14, y: this.y, size: 10, font: this.font, color });
        this.y -= 14;
      });
    }
    this.y -= 4;
  }

  keyValues(pairs: [string, string][], columns = 2) {
    const colW = this.width / columns;
    for (let i = 0; i < pairs.length; i += columns) {
      this.ensure(30);
      for (let c = 0; c < columns && i + c < pairs.length; c++) {
        const [k, v] = pairs[i + c];
        const x = M + c * colW;
        this.page.drawText(sanitize(k).toUpperCase(), { x, y: this.y, size: 7.5, font: this.bold, color: MUTED });
        this.page.drawText(this.wrap(v, this.font, 10.5, colW - 10)[0], { x, y: this.y - 13, size: 10.5, font: this.font, color: INK });
      }
      this.y -= 30;
    }
  }

  kpis(items: { label: string; value: string }[]) {
    const n = items.length;
    const gap = 8;
    const w = (this.width - gap * (n - 1)) / n;
    this.ensure(60);
    items.forEach((it, i) => {
      const x = M + i * (w + gap);
      this.page.drawRectangle({ x, y: this.y - 44, width: w, height: 50, color: ZEBRA, borderColor: LINE, borderWidth: 0.8 });
      this.page.drawText(sanitize(it.value), { x: x + 8, y: this.y - 18, size: 15, font: this.bold, color: INK });
      this.page.drawText(this.wrap(it.label, this.font, 7.5, w - 14)[0], { x: x + 8, y: this.y - 34, size: 7.5, font: this.font, color: MUTED });
    });
    this.y -= 62;
  }

  table(columns: TableColumn[], rows: string[][], opts: { size?: number } = {}) {
    const size = opts.size ?? 8.5;
    const widths = columns.map((c) => c.width * this.width);
    const drawHeader = () => {
      this.ensure(24);
      this.page.drawRectangle({ x: M, y: this.y - 6, width: this.width, height: 18, color: INK });
      let x = M;
      columns.forEach((c, i) => {
        const text = this.wrap(c.header, this.bold, size, widths[i] - 8)[0];
        const tw = this.bold.widthOfTextAtSize(text, size);
        const tx = c.align === "right" ? x + widths[i] - 4 - tw : c.align === "center" ? x + (widths[i] - tw) / 2 : x + 4;
        this.page.drawText(text, { x: tx, y: this.y, size, font: this.bold, color: rgb(1, 1, 1) });
        x += widths[i];
      });
      this.y -= 18;
    };
    drawHeader();
    rows.forEach((row, r) => {
      const cells = row.map((cell, i) => this.wrap(cell ?? "", this.font, size, widths[i] - 8));
      const lines = Math.max(...cells.map((c) => c.length));
      const h = lines * (size + 3) + 6;
      if (this.y - h < M + 20) {
        this.newPage();
        drawHeader();
      }
      if (r % 2 === 0) this.page.drawRectangle({ x: M, y: this.y - h + size + 1, width: this.width, height: h, color: ZEBRA });
      let x = M;
      cells.forEach((cellLines, i) => {
        cellLines.forEach((line, li) => {
          const tw = this.font.widthOfTextAtSize(line, size);
          const align = columns[i].align;
          const tx = align === "right" ? x + widths[i] - 4 - tw : align === "center" ? x + (widths[i] - tw) / 2 : x + 4;
          this.page.drawText(line, { x: tx, y: this.y - li * (size + 3), size, font: this.font, color: INK });
        });
        x += widths[i];
      });
      this.y -= h;
    });
    this.y -= 10;
  }

  barChart(points: { label: string; value: number; secondary?: number }[], opts: { height?: number; legend?: [string, string?] } = {}) {
    const height = opts.height ?? 120;
    this.ensure(height + 40);
    const max = Math.max(1, ...points.map((p) => Math.max(p.value, p.secondary ?? 0)));
    const top = this.y;
    const base = top - height;
    const slot = this.width / Math.max(points.length, 1);
    const bw = Math.min(26, slot * 0.6);
    this.page.drawLine({ start: { x: M, y: base }, end: { x: M + this.width, y: base }, thickness: 0.6, color: LINE });
    points.forEach((p, i) => {
      const x = M + i * slot + (slot - bw) / 2;
      const h = (p.value / max) * (height - 16);
      this.page.drawRectangle({ x, y: base, width: bw, height: Math.max(h, 0.5), color: BRAND });
      if (p.secondary !== undefined) {
        const h2 = (p.secondary / max) * (height - 16);
        this.page.drawRectangle({ x: x + bw * 0.25, y: base, width: bw * 0.5, height: Math.max(h2, 0.5), color: rgb(0.23, 0.51, 0.96), opacity: 0.85 });
      }
      const v = String(Math.round(p.value * 10) / 10);
      this.page.drawText(v, { x: x + bw / 2 - this.font.widthOfTextAtSize(v, 7) / 2, y: base + h + 3, size: 7, font: this.font, color: MUTED });
      const label = sanitize(p.label);
      this.page.drawText(label, { x: x + bw / 2 - this.font.widthOfTextAtSize(label, 7) / 2, y: base - 11, size: 7, font: this.font, color: MUTED });
    });
    this.y = base - 24;
    if (opts.legend) {
      this.page.drawRectangle({ x: M, y: this.y + 1, width: 8, height: 8, color: BRAND });
      this.page.drawText(sanitize(opts.legend[0]), { x: M + 12, y: this.y + 2, size: 8, font: this.font, color: MUTED });
      if (opts.legend[1]) {
        this.page.drawRectangle({ x: M + 150, y: this.y + 1, width: 8, height: 8, color: rgb(0.23, 0.51, 0.96) });
        this.page.drawText(sanitize(opts.legend[1]), { x: M + 162, y: this.y + 2, size: 8, font: this.font, color: MUTED });
      }
      this.y -= 18;
    }
  }

  spacer(h = 8) {
    this.y -= h;
  }

  async bytes(): Promise<Uint8Array> {
    const pages = this.doc.getPages();
    const stamp = sanitize(
      `Généré le ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Tunis" }).format(new Date())}`
    );
    pages.forEach((p, i) => {
      p.drawText(stamp, { x: M, y: 24, size: 7.5, font: this.font, color: MUTED });
      const n = `${i + 1} / ${pages.length}`;
      p.drawText(n, { x: A4.w - M - this.font.widthOfTextAtSize(n, 7.5), y: 24, size: 7.5, font: this.font, color: MUTED });
    });
    return this.doc.save();
  }
}

/** CSV (semicolon separated, UTF-8 BOM) that opens cleanly in French Excel. */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [headers, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
}
