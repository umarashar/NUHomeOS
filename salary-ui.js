// The salary screen: a bank-style list, records from admins, "Received" from the helper, and the PDF.
import { t } from './i18n.js';
import * as L from './logic.js';
import { $, esc, say, facts, openSheet, closeSheet, onSubmit, choice, toast, armed } from './ui.js';
import * as P from './salary.js';
import { statementDoc } from './statement.js';
import { loanState, dueSen } from './loan.js';
import { loanView, wireLoan, loanSheet } from './loan-ui.js';

// The Salary half of the Money tab. Returns what paints it into a box.
export function salaryView(app) {
  let picked = '', all_ = false; // which helper, and whether every past payment is showing
  const me = () => app.S.me;
  const admin = () => app.isAdmin();
  const helpers = () => app.S.members.filter((m) => m.role === 'helper');
  const who = () => (admin() ? (helpers().some((h) => h.id === picked) ? picked : helpers()[0]?.id || '') : app.S.user);
  const list = () => app.S.salaries.filter((e) => e.to === who()).sort(P.newest);
  const cfg = () => app.S.salaryCfg.find((c) => c.id === who()) || null;
  const loan = () => app.S.salaryLoans.find((c) => c.id === who()) || null;
  const owed = () => (loan() ? loanState(loan(), P.validSalaries(list()), app.S.today) : null);
  // what comes off a month's salary for the loan: nothing if that month has already had it taken
  const repay = (month) => (P.validSalaries(list()).some((e) => e.month === month && e.deductSen) ? 0 : dueSen(loan(), owed()));
  const monthName = (ym) => app.fmtDate(ym + '-01', { month: 'long', year: 'numeric' });
  const longDate = (d) => app.fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' });
  const methodName = (m) => (m === 'wise' ? 'Wise' : t(m === 'cash' ? 'salCash' : 'salBank'));
  const sayMonth = (ym) => (lang) => new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : lang === 'ms' ? 'ms-MY' : 'en-MY', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(ym + '-01T00:00:00Z'));
  const tellHer = (to, month) => app.tell([app.S.members.find((m) => m.id === to)], '💼', 'n_salary', (lang) => ({ month: sayMonth(month)(lang) }));

  const payeeField = (attrs) => `<label>${t('salPayee')}<input ${attrs} maxlength="100" autocomplete="off" autocapitalize="words" list="payees" placeholder="${esc(cfg()?.holder || '')}"></label>`;
  const payeeList = () => `<datalist id="payees">${[...new Set([cfg()?.holder, ...list().map((e) => e.note)].filter(Boolean))].map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>`;

  function row(e, off) {
    const state = off ? t('cancelled') : '';
    return `<button type="button" class="row salrow ${off ? 'off' : ''}" data-entry="${esc(e.id)}">
      <span class="main"><span class="title">${say(t('salFor', { month: monthName(e.month) }))}</span><span class="sub">${facts([app.fmtDate(e.date, { day: 'numeric', month: 'short' }), methodName(e.method), P.paidTo(e, cfg()?.holder), state])}</span></span>
      <span class="amt">${L.fmtRM(e.sen)}${e.idr ? `<small>${P.fmtIDR(e.idr)}</small>` : ''}</span></button>`;
  }

  function paint(box) {
    const all = list(), off = P.cancelledIds(all), shown = all.filter((e) => e.kind === 'salary'), valid = P.validSalaries(all);
    const today = app.S.today, thisYear = today.slice(0, 4);
    const inYear = (yr) => P.totals(valid.filter((e) => e.date.slice(0, 4) === yr));
    const last12 = P.totals(P.inPeriod(valid, P.monthsBack(today, 12), today));
    const due = P.dueMonth(today, valid), done = valid.find((e) => e.month === due), last = valid[0];
    const day = (d) => app.fmtDate(d, { day: 'numeric', month: 'long' });
    const card = (label, sen, under, id) => `<${id ? `button type="button" data-entry="${esc(id)}"` : 'div'} class="card balance salnow">
      <span class="muted small">${esc(label)}</span>${sen ? `<b class="big">${L.fmtRM(sen)}</b>` : ''}<span class="small">${under}</span></${id ? 'button' : 'div'}>`;

    // first on the page: for whoever pays, is this month done; for her, what last arrived
    let now = '';
    if (!admin()) {
      if (last) now = card(t('salLastPay'), last.sen, facts([say(t('salFor', { month: monthName(last.month) })), day(last.date), last.idr ? P.fmtIDR(last.idr) : '']), last.id);
    } else if (who() && !app.S.salaryDenied) {
      const label = t('salFor', { month: monthName(due) });
      if (done) now = card(label, done.sen, '✓ ' + esc(t('salPaidTick', { date: day(done.date) })), done.id);
      else {
        const usual = last ? P.salaryMoney({ basicSen: last.basicSen, extraSen: last.extraSen, deductSen: loan() ? repay(due) : last.deductSen }) : 0;
        now = card(label, usual, esc(t('salNotYet'))) +
          `<button class="btn primary wide" id="salquick">${esc(t('salQuick', { month: app.fmtDate(due + '-01', { month: 'long' }) }))}</button>`;
      }
    }

    // she reads her whole history; whoever pays sees the last few until they ask for all of it
    const short = admin() && !all_ && shown.length > 3;
    let body = '', y = '';
    if (short) body = `<h3 class="salyear"><span>${t('salRecent')}</span></h3><div class="card">${shown.slice(0, 3).map((e) => row(e, off.has(e.id))).join('')}</div>
      <button class="link" type="button" data-all>${t('salShowAll')}</button>`;
    else {
      for (const e of shown) {
        if (e.date.slice(0, 4) !== y) { y = e.date.slice(0, 4);
          body += `${body ? '</div>' : ''}<h3 class="salyear"><span>${y}</span><span>${L.fmtRM(inYear(y).sen)}</span></h3><div class="card">`; }
        body += row(e, off.has(e.id));
      }
      if (body) body += `</div>${last12.sen ? `<p class="sal12 small"><span class="muted">${t('salLast12')}</span><b>${L.fmtRM(last12.sen)}</b></p>` : ''}`;
    }
    // opened out, there is a way back at the top and at the bottom, so nobody has to scroll for it
    if (!short && admin() && shown.length > 3) { const less = `<button class="link" type="button" data-all>${t('salShowLess')}</button>`; body = less + body + less; }
    body ||= `<p class="card muted">${t('salNone')}</p>`;

    const debt = app.S.loanDenied ? (admin() ? `<p class="card alert">${t('loanLocked')}</p>` : '') : loanView(app, loan(), owed());
    const pdf = `<button class="btn ${admin() ? '' : 'primary '}wide" id="salpdf"><i class="em">📄</i>${t('salStatement')}</button>`;
    const more = admin() ? `<details class="salmore"><summary>${t('salMore')}</summary><div class="stack">
        <button class="btn wide" id="saladd"><i class="em">＋</i>${t('salAdd')}</button>
        <button class="btn wide" id="salpast"><i class="em">🗓️</i>${t('salPast')}</button>
        ${list().length ? `<button class="btn wide" type="button" id="salcsv">${t('salExport')}</button>` : ''}
        <button class="link" type="button" id="salcfg">${t('salDetails')}</button>
        ${app.S.loanDenied || !who() ? '' : `<button class="link" type="button" id="loanset">${t('loanDetails')}</button>`}</div></details>` : '';
    box.innerHTML = `<div class="stack">
      ${admin() && helpers().length > 1 ? `<div class="chips">${helpers().map((h) => `<button type="button" class="chip ${h.id === who() ? 'on' : ''}" data-helper="${esc(h.id)}">${esc(h.name)}</button>`).join('')}</div>` : ''}
      ${app.S.salaryDenied ? `<p class="card alert">${t('salLocked')}</p>` : ''}
      ${now}
      ${(admin() ? [debt, body, pdf, more] : [pdf, debt, body]).join('')}</div>`;
    $('#salpdf', box).onclick = pdfSheet;
    if ($('#salcsv', box)) $('#salcsv', box).onclick = exportCSV;
    wireLoan(app, box, owed(), () => loanSheet(app, who(), loan(), P.validSalaries(list())));
    box.querySelectorAll('[data-all]').forEach((b) => { b.onclick = () => { all_ = !all_; app.repaint(); }; });
    if ($('#salquick', box)) $('#salquick', box).onclick = () => quickSheet(due);
    if (admin()) { $('#saladd', box).onclick = addSheet; $('#salpast', box).onclick = pastSheet; $('#salcfg', box).onclick = cfgSheet; }
    box.querySelectorAll('[data-helper]').forEach((b) => { b.onclick = () => { picked = b.dataset.helper; all_ = false; app.repaint(); }; });
    box.querySelectorAll('[data-entry]').forEach((b) => { b.onclick = () => entrySheet(b.dataset.entry); });
  }

  function exportCSV() {
    const name = app.S.members.find((m) => m.id === who())?.name || 'salary';
    save(new File(['\ufeff' + P.salaryCSV(list(), cfg()?.holder)], `salary-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${app.S.today}.csv`, { type: 'text/csv' }));
  }
  function save(file) {
    if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file] }).catch(() => {});
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  }

  function entrySheet(id) {
    const e = list().find((x) => x.id === id);
    if (!e) return;
    const off = P.cancelledIds(list()).has(e.id);
    const lines = [
      [t('salPaidOn'), longDate(e.date)],
      [t('salBasic'), L.fmtRM(e.basicSen)],
      e.extraSen ? [t('salExtra'), L.fmtRM(e.extraSen)] : null,
      e.deductSen ? [t('salDeduct'), L.fmtRM(e.deductSen)] : null,
      [t('salTotal'), L.fmtRM(e.sen)],
      e.idr ? [t('salIDR'), P.fmtIDR(e.idr)] : null,
      e.rate ? [t('salRate'), 'RM 1 = ' + P.fmtIDR(e.rate)] : null,
      admin() && e.feeSen ? [t('salFee'), L.fmtRM(e.feeSen)] : null,
      [t('salMethod'), methodName(e.method)],
      e.ref ? [t('salRef'), e.ref] : null,
      P.paidTo(e, cfg()?.holder) ? [t('salPayee'), P.paidTo(e, cfg()?.holder)] : null,
      off ? [t('status'), t('cancelled')] : null,
    ].filter(Boolean);
    const s = openSheet(t('salFor', { month: monthName(e.month) }), `<dl>${lines.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${e.hasReceipt ? `<div id="salphoto"><p class="muted">${t('receiptLoading')}</p></div>` : ''}
      <div class="stack">${!off && P.statementReady(cfg()) ? `<button class="btn" type="button" id="slip"><i class="em">📄</i>${t('salSlip')}</button>` : ''}
      ${admin() && !off ? `<form class="stack" id="payee" novalidate>${payeeField(`name="note" value="${esc(e.note || '')}"`)}${payeeList()}<button class="btn">${t('salEditTo')}</button></form>` : ''}
      ${admin() && !off ? `<button class="btn danger" type="button" id="cancel">${t('cancelEntry')}</button>` : ''}</div>`);
    if (e.hasReceipt) {
      const show = (html) => { const b = $('#salphoto', s); if (b) b.innerHTML = html; };
      app.getDoc('salaryReceipts', e.id).then((r) => show(r && String(r.img).startsWith('data:image/') ? `<img class="receipt" src="${esc(r.img)}" alt="${t('receipt')}">` : `<p class="muted">${t('receiptMissing')}</p>`))
        .catch(() => show(`<p class="muted">${t('receiptMissing')}</p>`));
    }
    if ($('#slip', s)) $('#slip', s).onclick = () => view(slip(e));
    if ($('#payee', s)) $('#payee', s).onsubmit = (ev) => {
      ev.preventDefault();
      app.act(app.actions().setSalaryPayee(e, ev.target.note.value.trim()));
      closeSheet();
      toast(t('saved'));
    };
    if ($('#cancel', s)) $('#cancel', s).onclick = (ev) => { if (armed(ev.currentTarget)) { app.act(app.actions().cancelSalary(e)); closeSheet(); } };
  }

  const made = (o, name) => {
    const doc = statementDoc(o);
    return { pages: doc.pages, file: new File([doc.bytes], name, { type: 'application/pdf' }) };
  };
  const slip = (e) => made({ cfg: cfg(), loan: owed(), rows: [e], months: [e.month, e.month], number: P.statementNo(), issued: app.S.today }, `salary-${e.month}.pdf`);

  const photoField = () => `<label class="btn filebtn"><input type="file" accept="image/*" name="photo"><span><i class="em">📷</i>${t('receiptAdd')}</span></label><img class="preview" alt="${t('receipt')}" hidden>
      <p class="muted small">${t('salCheckReceipt')}</p>`;
  function wirePhoto(s, f) {
    let img = null, busy = null;
    f.photo.addEventListener('change', (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      busy = app.shrink(file).then(({ img: data }) => {
        img = data;
        const pv = $('.preview', s); pv.src = data; pv.hidden = false;
        $('.filebtn span', s).textContent = '✓ ' + t('receiptReady');
      }).catch(() => { $('.error', s).textContent = t('receiptBad'); });
    });
    return { ready: () => busy, img: () => img };
  }

  // one tap for the usual month: a summary, the loan repayment open to change, then it goes to her
  function quickSheet(month) {
    const to = who(), today = app.S.today, last = P.validSalaries(list())[0];
    const name = app.S.members.find((m) => m.id === to)?.name || '';
    const val = (sen) => (sen ? (sen / 100).toFixed(2) : '');
    const money = (n, label, sen) => `<label>${label}<input name="${n}" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${val(sen)}"></label>`;
    const deduct = money('deduct', t('salLoan'), loan() ? repay(month) : last?.deductSen);
    const s = openSheet(t('salFor', { month: monthName(month) }), `<form class="stack" novalidate>
      <dl id="summary"></dl>
      ${loan() ? '' : deduct}
      <dl id="topay" aria-live="polite"></dl>
      <label>${t('salIDR')}<input name="idr" inputmode="numeric" autocomplete="off"></label>
      <details class="salmore" ${last ? '' : 'open'}><summary>${t('salChange')}</summary><div class="stack">
        ${loan() ? deduct : ''}
        ${money('basic', t('salBasic'), last?.basicSen)}
        ${money('extra', t('salExtra'), last?.extraSen)}
        <label>${t('salPaidOn')}<input name="date" type="date" value="${today}" max="${today}"></label></div></details>
      ${payeeField('name="note"')}${payeeList()}
      ${photoField()}
      <p class="error" role="alert"></p>
      <button class="btn primary">${t('save')}</button></form>`);
    const f = $('form', s);
    const photo = wirePhoto(s, f);
    const read = (input) => (input.value.trim() ? L.parseRM(input.value) : 0);
    const amounts = () => ({ basicSen: read(f.basic), extraSen: read(f.extra), deductSen: read(f.deduct) });
    const sum = () => {
      const a = amounts(), bad = Object.values(a).includes(null);
      const line = (label, v) => `<dt>${esc(label.replace(/\s*\(RM\)/, ''))}</dt><dd>${esc(v)}</dd>`;
      $('#summary', s).innerHTML = bad ? '' : line(t('salBasic'), L.fmtRM(a.basicSen)) + line(t('salExtra'), L.fmtRM(a.extraSen))
        + (loan() && a.deductSen ? line(t('salLoan'), '− ' + L.fmtRM(a.deductSen)) : '');
      $('#topay', s).innerHTML = bad ? '' : line(t('salTotal'), L.fmtRM(P.salaryMoney(a)));
    };
    f.addEventListener('input', sum);
    sum();
    let saving = false;
    onSubmit(s, async () => {
      const a = amounts();
      if (Object.values(a).includes(null) || !a.basicSen || P.salaryMoney(a) <= 0) { $('.error', s).textContent = t('badAmount'); return; }
      const idr = f.idr.value.trim() ? P.parseIDR(f.idr.value) : 0;
      if (idr === null) { $('.error', s).textContent = t('salBadIDR'); return; }
      const id = P.freeId(list(), 's_' + month + '_' + to);
      if (!id) { $('.error', s).textContent = t('salAdded'); return; }
      if (saving) return;
      saving = true;
      await photo.ready();
      const e = { id, to, month, date: f.date.value || today, ...a, method: last?.method || 'wise', note: f.note.value.trim(), idr, rate: idr ? idr / (P.salaryMoney(a) / 100) : 0, img: photo.img() };
      app.act(app.actions().addSalary(e));
      tellHer(to, month);
      closeSheet();
      toast(t('salSent', { name }));
    });
  }

  function addSheet() {
    const to = who(), today = app.S.today, last = P.validSalaries(list())[0];
    let saving = false;
    const val = (sen) => (sen ? (sen / 100).toFixed(2) : '');
    const money = (name, label, value = '') => `<label>${label}<input name="${name}" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${value}"></label>`;
    const s = openSheet(t('salAdd'), `<form class="stack" novalidate>
      <label>${t('salPaidOn')}<input name="date" type="date" value="${today}" max="${today}"></label>
      <label>${t('salMonth')}<input name="month" type="month" value="${today.slice(0, 7)}"></label>
      ${money('basic', t('salBasic'), last ? (last.basicSen / 100).toFixed(2) : '')}
      ${money('extra', t('salExtra'), last?.extraSen ? (last.extraSen / 100).toFixed(2) : '')}
      ${money('deduct', t('salDeduct'), val(loan() ? repay(today.slice(0, 7)) : last?.deductSen))}
      <p class="card" id="saltotal" aria-live="polite"></p>
      <p class="label">${t('salMethod')}</p>${choice('method', [['wise', 'Wise'], ['bank', t('salBank')], ['cash', t('salCash')]], 'wise')}
      <label>${t('salIDR')}<input name="idr" inputmode="numeric" autocomplete="off"></label>
      ${money('fee', t('salFee'))}
      <label>${t('salRef')}<input name="ref" maxlength="100" autocomplete="off"></label>
      ${payeeField('name="note"')}${payeeList()}
      ${photoField()}
      <p class="error" role="alert"></p>
      <button class="btn primary">${t('save')}</button></form>`);
    const f = $('form', s);
    const read = (input) => (input.value.trim() ? L.parseRM(input.value) : 0);
    const amounts = () => ({ basicSen: read(f.basic), extraSen: read(f.extra), deductSen: read(f.deduct) });
    const total = () => { const a = amounts(); $('#saltotal', s).textContent = t('salTotal') + ': ' + (Object.values(a).includes(null) ? '—' : L.fmtRM(P.salaryMoney(a))); };
    f.addEventListener('input', total);
    total();
    let typed = false;
    f.deduct.addEventListener('input', () => { typed = true; });
    f.month.addEventListener('input', () => { if (loan() && !typed) { f.deduct.value = val(repay(f.month.value)); total(); } });
    const photo = wirePhoto(s, f);
    onSubmit(s, async () => {
      const error = (key) => { $('.error', s).textContent = t(key); };
      const a = amounts(), feeSen = read(f.fee);
      if (Object.values(a).includes(null) || feeSen === null || P.salaryMoney(a) <= 0) return error('badAmount');
      const idr = f.idr.value.trim() ? P.parseIDR(f.idr.value) : 0;
      if (idr === null) return error('salBadIDR');
      const date = f.date.value || today, month = /^\d{4}-\d{2}$/.test(f.month.value) ? f.month.value : date.slice(0, 7);
      const ref = f.ref.value.trim(), method = f.method.value;
      // a Wise transfer number can only be recorded once
      const id = method === 'wise' && ref ? P.freeId(list(), P.wiseBase(ref)) : 's_' + app.newId('salaries');
      if (!id) return error('salAdded');
      if (saving) return;
      saving = true;
      await photo.ready();
      app.act(app.actions().addSalary({ id, to, date, month, ...a, feeSen, idr, rate: idr ? idr / (P.salaryMoney(a) / 100) : 0, method, ref, note: f.note.value.trim(), img: photo.img() }));
      tellHer(to, month);
      closeSheet();
      toast(t('saved'));
    });
  }

  // months paid before the app had a salary record, filled in together
  function pastSheet() {
    const to = who(), today = app.S.today, have = P.validSalaries(list()), last = have[0];
    const val = (sen) => (sen ? (sen / 100).toFixed(2) : '');
    const money = (n, label, sen) => `<label>${label}<input name="${n}" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${val(sen)}"></label>`;
    const month = (n, label, value) => `<label>${label}<input name="${n}" type="month" value="${value}" max="${today.slice(0, 7)}"></label>`;
    const s = openSheet(t('salPast'), `<form class="stack" novalidate>
      ${month('first', t('salFirst'), today.slice(0, 4) + '-01')}
      ${month('until', t('salUntil'), today.slice(0, 7))}
      ${money('basic', t('salBasic'), last?.basicSen)}
      ${money('extra', t('salExtra'), last?.extraSen)}
      ${money('deduct', t('salLoan'), loan() ? loan().monthlySen : last?.deductSen)}
      ${month('loan', t('salLoanFrom'), loan()?.first || '')}
      <p class="muted small">${t('salPastHelp')}</p>
      ${payeeList()}<div id="months" class="stack"></div>
      <p class="error" role="alert"></p>
      <button class="btn primary" id="addpast"></button></form>`);
    const f = $('form', s), box = $('#months', s);
    const read = (input) => (input.value.trim() ? L.parseRM(input.value) : 0);
    const usual = () => [read(f.basic), read(f.extra), read(f.deduct)];
    const count = () => {
      const n = box.querySelectorAll('[data-pick]:checked').length;
      $('#addpast', s).textContent = t('salAddN', { n });
      $('#addpast', s).disabled = !n;
    };
    const draw = () => {
      const [b, x, d] = usual();
      const recorded = new Set(have.map((e) => e.month));
      const months = b && x !== null && d !== null ? P.monthRange(f.first.value, f.until.value).filter((m) => !recorded.has(m)) : [];
      box.innerHTML = months.map((m) => {
        const paid = b + x - (!f.loan.value || m >= f.loan.value ? d : 0);
        const end = P.monthEnd(m);
        return `<div class="card stack" data-month="${m}"><label class="pickrow"><input type="checkbox" data-pick checked><span class="main"><span class="title">${esc(monthName(m))}</span></span></label>
          <label>${t('salPaidOn')}<input type="date" data-date value="${end > today ? today : end}" max="${today}"></label>
          <label>RM<input data-rm inputmode="decimal" autocomplete="off" value="${val(paid)}"></label>
          <label>${t('salIDR')}<input data-idr inputmode="numeric" autocomplete="off"></label>
          ${payeeField('data-to')}</div>`;
      }).join('') || `<p class="muted">${t('salNoMonths')}</p>`;
      count();
    };
    [f.first, f.until, f.basic, f.extra, f.deduct, f.loan].forEach((i) => i.addEventListener('input', draw));
    box.addEventListener('change', count);
    draw();
    let saving = false;
    onSubmit(s, () => {
      const [basic, extra] = usual();
      const rows = [...box.querySelectorAll('[data-month]')].filter((c) => $('[data-pick]', c).checked).map((c) => {
        const idr = $('[data-idr]', c).value.trim();
        return { month: c.dataset.month, date: $('[data-date]', c).value, paid: L.parseRM($('[data-rm]', c).value), note: $('[data-to]', c).value.trim(), idr: idr ? P.parseIDR(idr) : 0 };
      });
      const bad = rows.some((r) => r.idr === null) ? 'salBadIDR' : rows.some((r) => !r.paid || !r.date) ? 'badAmount' : '';
      if (bad) { $('.error', s).textContent = t(bad); return; }
      if (saving) return;
      saving = true;
      const taken = [...app.S.salaries.filter((e) => e.to === to)];
      for (const r of rows) {
        const id = P.freeId(taken, 's_' + r.month + '_' + to);
        if (!id) continue;
        taken.push({ id });
        app.act(app.actions().addSalary({ id, to, month: r.month, date: r.date, ...P.splitPay(r.paid, basic, extra), idr: r.idr, rate: r.idr ? r.idr / (r.paid / 100) : 0, method: 'wise', note: r.note }));
      }
      closeSheet();
      toast(t('saved'));
    });
  }

  function cfgSheet() {
    const to = who(), c = cfg() || {};
    const field = (name, label, max, extra = '') => `<label>${label}<input name="${name}" maxlength="${max}" autocomplete="off" value="${esc(c[name] || '')}" ${extra}></label>`;
    const s = openSheet(t('salDetails'), `<form class="stack" novalidate>
      ${field('holder', t('salHolder'), 80, 'autocapitalize="words"')}
      ${field('employer', t('salEmployer'), 80, 'autocapitalize="words"')}
      ${field('payer', t('salPayer'), 80, 'autocapitalize="words"')}
      <p class="error" role="alert"></p>
      <button class="btn primary">${t('save')}</button></form>`);
    onSubmit(s, (f) => {
      const v = { holder: f.holder.value.trim(), bank: '', last4: '', employer: f.employer.value.trim(), payer: f.payer.value.trim() };
      if (!P.statementReady(v)) { $('.error', s).textContent = t('salNeed'); return; }
      app.act(app.actions().saveSalaryCfg(to, v));
      closeSheet();
      toast(t('saved'));
    });
  }

  function pdfSheet() {
    const c = cfg(), today = app.S.today;
    if (!P.statementReady(c)) {
      if (admin()) { toast(t('salNeed')); return cfgSheet(); }
      return toast(t('salAsk'));
    }
    const valid = P.validSalaries(list());
    const s = openSheet(t('salStatement'), `<form class="stack" novalidate>
      <p class="label">${t('salPeriod')}</p>${choice('period', [['3', t('salM3')], ['6', t('salM6')], ['12', t('salM12')], ['all', t('salAll')], ['custom', t('salCustom')]], '6')}
      <div id="dates" class="stack" hidden><label>${t('salFrom')}<input name="from" type="date" value="${P.monthsBack(today, 6)}" max="${today}"></label>
      <label>${t('salTo')}<input name="to" type="date" value="${today}" max="${today}"></label></div>
      <p class="muted" id="howmany" aria-live="polite"></p>
      <button class="btn primary" id="make">${t('salMake')}</button></form>`);
    const f = $('form', s);
    // ready-made periods follow the records, so a month not yet entered never looks unpaid
    const chosen = () => {
      const p = f.period.value;
      if (p === 'custom') return { rows: P.inPeriod(valid, f.from.value, f.to.value), from: f.from.value, to: f.to.value, name: `${f.from.value}-to-${f.to.value}` };
      const { rows, first, last } = P.lastMonths(valid, p === 'all' ? 0 : Number(p));
      return { rows, months: [first, last], name: `${first}-to-${last}` };
    };
    const update = () => {
      $('#dates', s).hidden = f.period.value !== 'custom';
      const n = chosen().rows.length;
      $('#howmany', s).textContent = t('salCount', { n });
      $('#make', s).disabled = !n;
    };
    f.addEventListener('change', update);
    update();
    onSubmit(s, () => {
      const { name, ...period } = chosen(), number = P.statementNo();
      view(made({ cfg: c, loan: owed(), ...period, number, issued: today }, `salary-statement-${name}.pdf`));
    });
  }

  // shows the pages; saving is a second tap, so the phone lets the app open its share sheet
  function view({ pages, file }) {
    const s = openSheet(t('salStatement'), `<button class="btn primary wide" type="button" id="savefile">${t('salSavePDF')}</button>
      <p class="muted small">${t('salZoom')}</p><div class="pdfview">${pages.join('')}</div>`);
    const shown = $('.pdfview', s);
    shown.onclick = () => shown.classList.toggle('big');
    $('#savefile', s).onclick = () => save(file);
  }

  return paint;
}
