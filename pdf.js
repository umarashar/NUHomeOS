// A very small PDF writer for the salary statement: A4, Helvetica, lines and text.
// Written here so the app needs no outside library and the statement never leaves the phone.
const W = 595.28, H = 841.89, M = 44;

// Helvetica's widths for characters 32 to 126, in thousandths of the font size.
const NARROW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975,
  722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333,
  556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

// Only characters the built-in font can draw: Latin letters, with accents.
const clean = (s) => String(s ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014\u2212]/g, '-').replace(/\u00a0/g, ' ').replace(/[^\x20-\x7e\xa1-\xff]/g, '?');
export const widthOf = (s, size, bold) => [...clean(s)].reduce((a, c) => a + ((bold ? BOLD : NARROW)[c.charCodeAt(0) - 32] ?? 600), 0) * size / 1000;
const esc = (s) => clean(s).replace(/[\\()]/g, '\\$&');
const n = (v) => Number(v.toFixed(2));

// Cut text into lines no wider than `max`.
export function wrap(s, size, max, bold) {
  const lines = [];
  let line = '';
  for (const word of clean(s).split(/\s+/).filter(Boolean)) {
    const next = line ? line + ' ' + word : word;
    if (line && widthOf(next, size, bold) > max) { lines.push(line); line = word; } else line = next;
  }
  return line ? [...lines, line] : lines;
}

const xml = (s) => clean(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const shade = (g) => `rgb(${Math.round(g * 255)},${Math.round(g * 255)},${Math.round(g * 255)})`;

export function makePDF() {
  const pages = [], shown = [];
  let ops, art;
  const page = () => { ops = []; pages.push(ops); art = []; shown.push(art); };
  page();
  return {
    width: W, height: H, margin: M, page,
    // y is measured from the top of the page
    text(x, y, s, { size = 10, bold = false, grey = 0, align = 'left' } = {}) {
      const w = widthOf(s, size, bold);
      const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      art.push(`<text x="${n(left)}" y="${n(y)}" font-size="${size}"${bold ? ' font-weight="700"' : ''} fill="${shade(grey)}" textLength="${n(w)}" lengthAdjust="spacingAndGlyphs">${xml(s)}</text>`);
      ops.push(`BT /F${bold ? 2 : 1} ${size} Tf ${grey} g ${n(left)} ${n(H - y)} Td (${esc(s)}) Tj ET`);
    },
    line(x1, y1, x2, y2, { grey = 0.75, width = 0.7 } = {}) { art.push(`<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${shade(grey)}" stroke-width="${width}"/>`); ops.push(`${width} w ${grey} G ${n(x1)} ${n(H - y1)} m ${n(x2)} ${n(H - y2)} l S`); },
    box(x, y, w, h, grey = 0.94) { art.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${shade(grey)}"/>`); ops.push(`${grey} g ${n(x)} ${n(H - y - h)} ${n(w)} ${n(h)} re f`); },
    // one picture per page; ask after bytes(), which draws the page numbers
    pictures: () => shown.map((a) => `<svg viewBox="0 0 ${W} ${H}" role="img" font-family="Helvetica, Arial, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>${a.join('')}</svg>`),
    get count() { return pages.length; },
    // `foot(pdf, pageNumber, pages)` is drawn on every page once their number is known
    bytes(title, foot) {
      pages.forEach((p, i) => { ops = p; art = shown[i]; foot?.(this, i + 1, pages.length); });
      const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        `<< /Title (${esc(title)}) >>`,
      ];
      pages.forEach((p, i) => {
        const stream = p.join('\n');
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
        objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      });
      // every character is below 256, so one character is one byte and lengths are byte offsets
      let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
      const at = objects.map((body, i) => { const here = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return here; });
      const xref = out.length;
      out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
      out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return Uint8Array.from(out, (c) => c.charCodeAt(0));
    },
  };
}
