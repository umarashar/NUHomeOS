// Lays out the salary statement, in Bahasa Indonesia with English beside it.
import { makePDF, wrap } from './pdf.js';
import { fmtRM } from './logic.js';
import { fmtIDR, totals, newest, paidTo, byReceiver } from './salary.js';
import { leftAfter } from './loan.js';

const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayText = (d) => { const [y, m, day] = d.split('-').map(Number); return `${day} ${MONTHS_EN[m - 1]} ${y}`; };
export const dayID = (d) => { const [y, m, day] = d.split('-').map(Number); return `${day} ${MONTHS_ID[m - 1]} ${y}`; };
export const monthText = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS_EN[m - 1]} ${y}`; };
const monthID = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS_ID[m - 1]} ${y}`; };
const METHOD = { wise: 'Wise', bank: 'Bank transfer', cash: 'Tunai / Cash' };

// `rows` are payments that still stand, `cfg` the statement details kept in the database.
// Gives the file and a picture of each page.
// `months` ([first, last]) names the period by salary month; otherwise it is the dates `from` to `to`.
export function statementDoc({ cfg, rows, from, to, months, number, issued, loan }) {
  const period = !months ? `${dayText(from)} - ${dayText(to)}` : months[0] === months[1] ? monthText(months[0]) : `${monthText(months[0])} - ${monthText(months[1])}`;
  const pdf = makePDF();
  const M = pdf.margin, R = pdf.width - M, grey = 0.45, half = M + (R - M) / 2 + 10;
  const list = [...rows].sort(newest).reverse(); // oldest first, like a bank statement
  let y = M + 12;
  pdf.text(M, y, 'Salary Statement', { size: 22, bold: true });
  pdf.text(M, y + 18, 'Laporan Pembayaran Gaji', { size: 11, grey });
  pdf.text(R, y - 4, number, { size: 10, bold: true, align: 'right' });
  pdf.text(R, y + 12, `Issued ${dayText(issued)}`, { size: 10, grey, align: 'right' });
  y += 56;

  const pair = (a, b) => {
    let deepest = 1;
    for (const [x, field] of [[M, a], [half, b]]) {
      pdf.text(x, y, field[0], { size: 9, grey });
      const lines = wrap(field[1], 12.5, R - half, true);
      lines.forEach((l, i) => pdf.text(x, y + 17 + i * 15, l, { size: 12.5, bold: true }));
      deepest = Math.max(deepest, lines.length);
    }
    y += 32 + deepest * 15;
  };
  pair(['Employee / Nama pekerja', cfg.holder], ['Period / Periode', period]);
  pair(['Employer / Pemberi kerja', cfg.employer], ['Paid by / Dibayar oleh', cfg.payer]);
  y += 6;

  const col = { date: M, to: M + 96, rm: R - 106, idr: R };
  const head = () => {
    const h = (x, text, align) => pdf.text(x, y, text, { size: 9, grey, align });
    h(col.date, 'Date / Tanggal');
    h(col.to, 'Paid to / Dibayar ke');
    h(col.rm, 'Amount (RM)', 'right');
    h(col.idr, 'Rupiah (IDR)', 'right');
    y += 9;
    pdf.line(M, y, R, y, { grey: 0.1, width: 1 });
  };
  const room = (need, again = true) => { if (y + need > pdf.height - 60) { pdf.page(); y = M + 12; if (again) head(); } };
  head();
  for (const e of list) {
    const names = wrap(paidTo(e, cfg.holder), 11.5, col.rm - col.to - 80);
    room(28 + names.length * 14);
    y += 20;
    pdf.text(col.date, y, dayText(e.date), { size: 11.5 });
    names.forEach((l, i) => pdf.text(col.to, y + i * 14, l, { size: 11.5 }));
    pdf.text(col.rm, y, fmtRM(e.sen), { size: 11.5, bold: true, align: 'right' });
    pdf.text(col.idr, y, e.idr ? fmtIDR(e.idr) : '-', { size: 11.5, align: 'right' });
    y += names.length * 14;
    pdf.text(col.to, y, [`Salary for ${monthText(e.month)}`, METHOD[e.method] || e.method, e.ref].filter(Boolean).join(', ').slice(0, 70), { size: 9, grey });
    const left = loan && e.deductSen ? leftAfter(loan, e.month) : null;
    if (left !== null) { y += 13; pdf.text(col.to, y, `Loan repayment / Potongan pinjaman ${fmtRM(e.deductSen)}, balance / sisa ${fmtRM(left)}`, { size: 9, grey }); }
    y += 10;
    pdf.line(M, y, R, y, { grey: 0.88 });
  }

  const sum = totals(list);
  room(40, false);
  y += 10;
  pdf.box(M, y, R - M, 28);
  pdf.text(col.date + 8, y + 18, `Total paid / Total dibayar (${list.length})`, { size: 11.5, bold: true });
  pdf.text(col.rm, y + 18, fmtRM(sum.sen), { size: 11.5, bold: true, align: 'right' });
  pdf.text(col.idr - 4, y + 18, sum.idr ? fmtIDR(sum.idr) : '-', { size: 11.5, bold: true, align: 'right' });
  y += 28;

  // how the total is made up, said once and not under every payment
  const add = (key) => list.reduce((a, e) => a + (e[key] || 0), 0);
  const block = (title, lines) => {
    room(40 + lines.length * 18, false);
    y += 30;
    pdf.text(M, y, title, { size: 11.5, bold: true });
    for (const [label, sen, bold] of lines) {
      y += 18;
      pdf.text(M, y, label, { size: 10.5, bold });
      pdf.text(M + 330, y, sen, { size: 10.5, bold, align: 'right' });
    }
  };
  if (add('extraSen') || add('deductSen')) {
    block('Breakdown / Rincian', [
      ['Basic pay / Gaji pokok', fmtRM(add('basicSen'))],
      add('extraSen') && ['Overtime and extras / Lembur', fmtRM(add('extraSen'))],
      add('deductSen') && ['Deductions / Potongan', '- ' + fmtRM(add('deductSen'))],
      ['Total paid / Total dibayar', fmtRM(sum.sen), true],
    ].filter(Boolean));
  }
  // where the loan stood at the end of the period
  const until = list.reduce((a, e) => (e.month > a ? e.month : a), '');
  const left = loan ? leftAfter(loan, until) : null;
  if (left !== null) {
    const total = loan.paidSen + loan.leftSen;
    block(`Loan as of ${monthText(until)} / Pinjaman`, [
      ['Loan amount / Jumlah pinjaman', fmtRM(total)],
      ['Paid back / Sudah dibayar', fmtRM(total - left)],
      ['Balance / Sisa pinjaman', fmtRM(left), true],
    ]);
  }
  const receivers = byReceiver(list, cfg.holder);
  if (receivers.length > 1) block('By receiver / Per penerima', receivers.map((r) => [`${r.name} (${r.n})`.slice(0, 48), fmtRM(r.sen)]));

  const notes = [
    'Computer-generated from the household payment record. No signature required. Transfer receipts are available on request.',
    'Dibuat otomatis dari catatan pembayaran rumah tangga. Tidak memerlukan tanda tangan. Bukti transfer tersedia atas permintaan.',
  ].flatMap((s) => wrap(s, 9, R - M));
  room(30 + notes.length * 13, false);
  y += 30;
  for (const l of notes) { pdf.text(M, y, l, { size: 9, grey }); y += 13; }

  const bytes = pdf.bytes('Salary Statement ' + number, (p, page, pages) => {
    p.text(M, p.height - 30, number, { size: 8, grey });
    p.text(R, p.height - 30, `Page ${page} of ${pages}`, { size: 8, grey, align: 'right' });
  });
  return { bytes, pages: pdf.pictures() };
}
export const statementPDF = (o) => statementDoc(o).bytes;
