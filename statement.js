// Lays out the salary statement, in Bahasa Indonesia with English beside it.
import { makePDF, wrap } from './pdf.js';
import { fmtRM } from './logic.js';
import { fmtIDR, totals, newest, last4, paidTo, byReceiver } from './salary.js';

const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayText = (d) => { const [y, m, day] = d.split('-').map(Number); return `${day} ${MONTHS_EN[m - 1]} ${y}`; };
export const dayID = (d) => { const [y, m, day] = d.split('-').map(Number); return `${day} ${MONTHS_ID[m - 1]} ${y}`; };
export const monthText = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS_EN[m - 1]} ${y}`; };
const METHOD = { wise: 'Wise', bank: 'Bank transfer', cash: 'Tunai / Cash' };

// `rows` are payments that still stand, `cfg` the statement details kept in the database.
export function statementPDF({ cfg, rows, from, to, number, issued }) {
  const pdf = makePDF();
  const M = pdf.margin, R = pdf.width - M, grey = 0.4;
  const list = [...rows].sort(newest).reverse(); // oldest first, like a bank statement
  let y = M + 8;
  pdf.text(M, y, 'LAPORAN PEMBAYARAN GAJI', { size: 17, bold: true });
  y += 17;
  pdf.text(M, y, 'Salary Payment Statement', { size: 11, grey });
  pdf.text(R, M + 8, number, { size: 10, bold: true, align: 'right' });
  pdf.text(R, M + 22, `Dibuat / Issued: ${dayText(issued)}`, { size: 9, grey, align: 'right' });
  y += 16;
  pdf.line(M, y, R, y, { grey: 0.2, width: 1.2 });
  y += 20;

  const detail = (label, value) => {
    pdf.text(M, y, label, { size: 9, grey });
    const lines = wrap(value, 10.5, R - M - 190, true);
    lines.forEach((l, i) => pdf.text(M + 190, y + i * 13, l, { size: 10.5, bold: true }));
    y += Math.max(1, lines.length) * 13 + 5;
  };
  const receivers = byReceiver(list, cfg.holder);
  // money sent to someone else is shown under that person's name, not hers
  const others = receivers.some((r) => r.name.toLowerCase() !== cfg.holder.toLowerCase());
  detail(others ? 'Nama pekerja / Employee' : 'Nama penerima / Recipient', cfg.holder);
  if (cfg.bank || last4(cfg.last4)) detail('Rekening / Account', [cfg.bank, last4(cfg.last4) && '**** ' + last4(cfg.last4)].filter(Boolean).join('  '));
  detail('Pemberi kerja terdaftar / Registered employer', cfg.employer);
  detail('Gaji dibayar oleh / Salary paid by', cfg.payer);
  detail('Periode / Period', `${dayID(from)} - ${dayID(to)}`);
  y += 8;

  // columns: paid on, salary month, method and reference, RM, rupiah
  const col = { date: M + 6, month: M + 88, ref: M + 172, rm: M + 408, idr: R - 6 };
  const head = () => {
    pdf.box(M, y, R - M, 32);
    const h = (x, id, en, align) => { pdf.text(x, y + 13, id, { size: 8.5, bold: true, align }); pdf.text(x, y + 25, en, { size: 8, grey, align }); };
    h(col.date, 'Tanggal', 'Date paid');
    h(col.month, 'Gaji bulan', 'Salary month');
    h(col.ref, 'Cara / Referensi', 'Method / Reference');
    h(col.rm, 'Dibayar (RM)', 'Paid', 'right');
    h(col.idr, 'Diterima (IDR)', 'Received', 'right');
    y += 32;
  };
  const room = (need) => { if (y + need > pdf.height - 70) { pdf.page(); y = M + 8; head(); } };
  head();
  for (const e of list) {
    const split = e.extraSen || e.deductSen;
    const to = others ? wrap(`Dibayar ke / Paid to: ${paidTo(e, cfg.holder)}`, 8.5, R - col.month - 6) : [];
    room((split ? 34 : 22) + to.length * 12);
    y += 15;
    pdf.text(col.date, y, dayText(e.date), { size: 9.5 });
    pdf.text(col.month, y, monthText(e.month), { size: 9.5 });
    pdf.text(col.ref, y, [METHOD[e.method] || e.method, e.ref].filter(Boolean).join('  ').slice(0, 34), { size: 9.5 });
    pdf.text(col.rm, y, fmtRM(e.sen), { size: 9.5, align: 'right' });
    pdf.text(col.idr, y, e.idr ? fmtIDR(e.idr) : '-', { size: 9.5, align: 'right' });
    for (const l of to) { y += 12; pdf.text(col.month, y, l, { size: 8.5 }); }
    if (split) {
      y += 12;
      const parts = [`Pokok / Basic ${fmtRM(e.basicSen)}`, e.extraSen && `Lembur / Overtime ${fmtRM(e.extraSen)}`, e.deductSen && `Potongan / Deduction -${fmtRM(e.deductSen)}`];
      pdf.text(col.month, y, parts.filter(Boolean).join('     '), { size: 8.5, grey });
    }
    y += 7;
    pdf.line(M, y, R, y, { grey: 0.88 });
  }

  const sum = totals(list);
  room(50);
  y += 18;
  pdf.text(col.date, y, `Total  (${list.length} pembayaran / payments)`, { size: 10, bold: true });
  pdf.text(col.rm, y, fmtRM(sum.sen), { size: 10, bold: true, align: 'right' });
  pdf.text(col.idr, y, sum.idr ? fmtIDR(sum.idr) : '-', { size: 10, bold: true, align: 'right' });
  y += 9;
  pdf.line(M, y, R, y, { grey: 0.2, width: 1.2 });
  const deducted = list.reduce((a, e) => a + (e.deductSen || 0), 0);
  if (deducted) {
    room(34);
    for (const [label, sen] of [['Gaji sebelum potongan / Salary before deductions', sum.sen + deducted], ['Jumlah potongan / Total deductions', deducted]]) {
      y += 15;
      pdf.text(col.date, y, label, { size: 9.5 });
      pdf.text(col.rm, y, fmtRM(sen), { size: 9.5, align: 'right' });
    }
  }

  if (others) {
    room(40 + Math.min(receivers.length, 3) * 15);
    y += 24;
    pdf.text(col.date, y, 'Ringkasan per penerima / Totals by receiver', { size: 10, bold: true });
    for (const r of receivers) {
      const lines = wrap(`${r.name}  (${r.n})`, 9.5, col.rm - col.date - 80);
      room(lines.length * 13 + 4);
      y += 15;
      lines.forEach((l, i) => pdf.text(col.date, y + i * 13, l, { size: 9.5 }));
      pdf.text(col.rm, y, fmtRM(r.sen), { size: 9.5, align: 'right' });
      pdf.text(col.idr, y, r.idr ? fmtIDR(r.idr) : '-', { size: 9.5, align: 'right' });
      y += (lines.length - 1) * 13;
    }
  }

  const notes = [
    'Dokumen ini dibuat secara otomatis dari catatan pembayaran rumah tangga. Tidak memerlukan tanda tangan. Bukti transfer tersedia atas permintaan.',
    'Computer-generated from the household payment record. No signature required. Transfer receipts are available on request.',
  ].flatMap((s, i) => wrap(s, 8.5, R - M).map((l) => [l, i]));
  room(22 + notes.length * 12);
  y += 24;
  for (const [l] of notes) { pdf.text(M, y, l, { size: 8.5, grey }); y += 12; }

  return pdf.bytes('Salary Payment Statement ' + number, (p, page, pages) => {
    p.text(M, p.height - 30, number, { size: 8, grey });
    p.text(R, p.height - 30, `Halaman / Page ${page} / ${pages}`, { size: 8, grey, align: 'right' });
  });
}
