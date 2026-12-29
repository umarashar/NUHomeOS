// The salary screen: a bank-style list, records from admins, "Received" from the helper, and the PDF.
import { t } from './i18n.js';
import * as L from './logic.js';
import { $, esc, say, facts, openSheet, closeSheet, onSubmit, choice, toast, armed } from './ui.js';
import * as P from './salary.js';
import { statementPDF } from './statement.js';

// The Salary half of the Money tab. Returns what paints it into a box.
export function salaryView(app) {
  let picked = '';
  const me = () => app.S.me;
  const admin = () => app.isAdmin();
  const helpers = () => app.S.members.filter((m) => m.role === 'helper');
  const who = () => (admin() ? (helpers().some((h) => h.id === picked) ? picked : helpers()[0]?.id || '') : app.S.user);
  const list = () => app.S.salaries.filter((e) => e.to === who()).sort(P.newest);
  const cfg = () => app.S.salaryCfg.find((c) => c.id === who()) || null;
  const monthName = (ym) => app.fmtDate(ym + '-01', { month: 'long', year: 'numeric' });
  const longDate = (d) => app.fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' });
  const methodName = (m) => (m === 'wise' ? 'Wise' : t(m === 'cash' ? 'salCash' : 'salBank'));
  const sayMonth = (ym) => (lang) => new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : lang === 'ms' ? 'ms-MY' : 'en-MY', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(ym + '-01T00:00:00Z'));
  const tellHer = (to, month) => app.tell([app.S.members.find((m) => m.id === to)], '💼', 'n_salary', (lang) => ({ month: sayMonth(month)(lang) }));

  function row(e, off) {
    const state = off ? t('cancelled') : e.receivedAt ? '✓ ' + t('received') : t('notReceived');
    return `<button type="button" class="row salrow ${off ? 'off' : ''}" data-entry="${esc(e.id)}">
      <span class="main"><span class="title">${say(t('salFor', { month: monthName(e.month) }))}</span><span class="sub">${facts([app.fmtDate(e.date, { day: 'numeric', month: 'short' }), methodName(e.method), state])}</span></span>
      <span class="amt">${L.fmtRM(e.sen)}${e.idr ? `<small>${P.fmtIDR(e.idr)}</small>` : ''}</span></button>`;
  }

  function paint(box) {
    const all = list(), off = P.cancelledIds(all), shown = all.filter((e) => e.kind === 'salary'), valid = P.validSalaries(all);
    const today = app.S.today;
    const year = P.totals(P.inPeriod(valid, P.monthsBack(today, 12), today));
    const c = cfg();
    const waiting = admin() ? [] : valid.filter((e) => !e.receivedAt);
    let body = '', y = '';
    for (const e of shown) {
      if (e.date.slice(0, 4) !== y) { body += `${y ? '</div>' : ''}<h3>${e.date.slice(0, 4)}</h3><div class="card">`; y = e.date.slice(0, 4); }
      body += row(e, off.has(e.id));
    }
    const due = P.dueMonth(today, valid), done = valid.find((e) => e.month === due);
    const name = app.S.members.find((m) => m.id === who())?.name || '';
    const quick = !admin() || !who() || app.S.salaryDenied ? '' : done
      ? `<button type="button" class="card paidnote" data-entry="${esc(done.id)}"><b>✓ ${esc(t('salFor', { month: monthName(due) }))} · ${L.fmtRM(done.sen)}</b><span class="muted small">${esc(done.receivedAt ? t('received') : t('salWaitHer', { name }))}</span></button>`
      : `<button class="btn primary wide" id="salquick">${esc(t('salQuick', { month: app.fmtDate(due + '-01', { month: 'long' }) }))}</button>`;
    box.innerHTML = `<div class="stack">
      ${admin() && helpers().length > 1 ? `<div class="chips">${helpers().map((h) => `<button type="button" class="chip ${h.id === who() ? 'on' : ''}" data-helper="${esc(h.id)}">${esc(h.name)}</button>`).join('')}</div>` : ''}
      ${app.S.salaryDenied ? `<p class="card alert">${t('salLocked')}</p>` : ''}
      <div class="card balance"><p class="muted small">${t('salYear')}</p><h2>${L.fmtRM(year.sen)}</h2>
        <p class="small">${facts([year.idr ? P.fmtIDR(year.idr) : '', c?.holder, c?.last4 ? [c.bank, '•••• ' + c.last4].filter(Boolean).join(' ') : ''])}</p></div>
      ${waiting.map((e) => `<div class="card alert"><span>${esc(t('salFor', { month: monthName(e.month) }))} · ${L.fmtRM(e.sen)}</span><button class="btn small primary" data-received="${esc(e.id)}">${t('received')}</button></div>`).join('')}
      ${quick}
      <button class="btn ${admin() ? '' : 'primary '}wide" id="salpdf"><i class="em">📄</i>${t('salStatement')}</button>
      ${admin() ? `<details class="salmore"><summary>${t('salMore')}</summary><div class="stack">
        <button class="btn wide" id="saladd"><i class="em">＋</i>${t('salAdd')}</button>
        <button class="btn wide" id="salimport"><i class="em">⬇️</i>${t('salImport')}</button>
        <button class="link" type="button" id="salcfg">${t('salDetails')}</button></div></details>` : ''}
      ${body ? body + '</div>' : `<p class="card muted">${t('salNone')}</p>`}</div>`;
    $('#salpdf', box).onclick = pdfSheet;
    if ($('#salquick', box)) $('#salquick', box).onclick = () => quickSheet(due);
    if (admin()) { $('#saladd', box).onclick = addSheet; $('#salimport', box).onclick = importSheet; $('#salcfg', box).onclick = cfgSheet; }
    box.querySelectorAll('[data-helper]').forEach((b) => { b.onclick = () => { picked = b.dataset.helper; app.repaint(); }; });
    box.querySelectorAll('[data-entry]').forEach((b) => { b.onclick = () => entrySheet(b.dataset.entry); });
    box.querySelectorAll('[data-received]').forEach((b) => { b.onclick = () => { if (b.disabled) return; b.disabled = true; app.salaryGot(b.dataset.received); }; });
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
      e.note ? [t('note'), e.note] : null,
      [t('received'), off ? t('cancelled') : e.receivedAt ? '✓' : t('notReceived')],
    ].filter(Boolean);
    const s = openSheet(t('salFor', { month: monthName(e.month) }), `<dl>${lines.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${e.hasReceipt ? `<div id="salphoto"><p class="muted">${t('receiptLoading')}</p></div>` : ''}
      <div class="stack">${!off && P.statementReady(cfg()) ? `<button class="btn" type="button" id="slip"><i class="em">📄</i>${t('salSlip')}</button>` : ''}${!admin() && !off && !e.receivedAt ? `<button class="btn primary" id="got">${t('received')}</button>` : ''}
      ${admin() && !off ? `<button class="btn danger" type="button" id="cancel">${t('cancelEntry')}</button>` : ''}</div>`);
    if (e.hasReceipt) {
      const show = (html) => { const b = $('#salphoto', s); if (b) b.innerHTML = html; };
      app.getDoc('salaryReceipts', e.id).then((r) => show(r && String(r.img).startsWith('data:image/') ? `<img class="receipt" src="${esc(r.img)}" alt="${t('receipt')}">` : `<p class="muted">${t('receiptMissing')}</p>`))
        .catch(() => show(`<p class="muted">${t('receiptMissing')}</p>`));
    }
    if ($('#slip', s)) $('#slip', s).onclick = () => share(slip(e));
    if ($('#got', s)) $('#got', s).onclick = () => { app.salaryGot(e.id); closeSheet(); };
    if ($('#cancel', s)) $('#cancel', s).onclick = (ev) => { if (armed(ev.currentTarget)) { app.act(app.actions().cancelSalary(e)); closeSheet(); } };
  }

  function slip(e) {
    const bytes = statementPDF({ cfg: cfg(), rows: [e], from: e.date, to: e.date, number: P.statementNo(), issued: app.S.today });
    return new File([bytes], `salary-${e.month}.pdf`, { type: 'application/pdf' });
  }

  // one tap for the usual month: a summary, the loan repayment open to change, then it goes to her
  function quickSheet(month) {
    const to = who(), today = app.S.today, last = P.validSalaries(list())[0];
    const name = app.S.members.find((m) => m.id === to)?.name || '';
    const val = (sen) => (sen ? (sen / 100).toFixed(2) : '');
    const money = (n, label, sen) => `<label>${label}<input name="${n}" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${val(sen)}"></label>`;
    const s = openSheet(t('salFor', { month: monthName(month) }), `<form class="stack" novalidate>
      <dl id="summary"></dl>
      ${money('deduct', t('salLoan'), last?.deductSen)}
      <dl id="topay" aria-live="polite"></dl>
      <details class="salmore" ${last ? '' : 'open'}><summary>${t('salChange')}</summary><div class="stack">
        ${money('basic', t('salBasic'), last?.basicSen)}
        ${money('extra', t('salExtra'), last?.extraSen)}
        <label>${t('salPaidOn')}<input name="date" type="date" value="${today}" max="${today}"></label></div></details>
      <p class="error" role="alert"></p>
      <button class="btn primary">${esc(t('salSend', { name }))}</button></form>`);
    const f = $('form', s);
    const read = (input) => (input.value.trim() ? L.parseRM(input.value) : 0);
    const amounts = () => ({ basicSen: read(f.basic), extraSen: read(f.extra), deductSen: read(f.deduct) });
    const sum = () => {
      const a = amounts(), bad = Object.values(a).includes(null);
      const line = (label, v) => `<dt>${esc(label.replace(' (RM)', ''))}</dt><dd>${esc(v)}</dd>`;
      $('#summary', s).innerHTML = bad ? '' : line(t('salBasic'), L.fmtRM(a.basicSen)) + line(t('salExtra'), L.fmtRM(a.extraSen));
      $('#topay', s).innerHTML = bad ? '' : line(t('salTotal'), L.fmtRM(P.salaryMoney(a)));
    };
    f.addEventListener('input', sum);
    sum();
    let saving = false;
    onSubmit(s, () => {
      const a = amounts();
      if (Object.values(a).includes(null) || !a.basicSen || P.salaryMoney(a) <= 0) { $('.error', s).textContent = t('badAmount'); return; }
      const id = P.freeId(list(), 's_' + month + '_' + to);
      if (!id) { $('.error', s).textContent = t('salAdded'); return; }
      if (saving) return;
      saving = true;
      const e = { id, to, month, date: f.date.value || today, ...a, method: last?.method || 'wise' };
      app.act(app.actions().addSalary(e));
      tellHer(to, month);
      sentSheet({ ...e, sen: P.salaryMoney(a) }, name);
    });
  }

  function sentSheet(e, name) {
    const ready = P.statementReady(cfg());
    const s = openSheet(t('salFor', { month: monthName(e.month) }), `<div class="stack"><p>✓ ${esc(t('salSent', { name }))}</p>
      ${ready ? `<button class="btn primary" type="button" id="sendpdf"><i class="em">📄</i>${t('salSharePDF')}</button>` : `<button class="btn primary" type="button" id="setup">${t('salDetails')}</button><p class="muted small">${t('salNeed')}</p>`}
      <button class="btn" type="button" id="done">${t('salDone')}</button></div>`);
    if (ready) $('#sendpdf', s).onclick = () => share(slip(e));
    else $('#setup', s).onclick = cfgSheet;
    $('#done', s).onclick = closeSheet;
  }

  function addSheet() {
    const to = who(), today = app.S.today, last = P.validSalaries(list())[0];
    let img = null, busy = null, saving = false;
    const money = (name, label, value = '') => `<label>${label}<input name="${name}" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${value}"></label>`;
    const s = openSheet(t('salAdd'), `<form class="stack" novalidate>
      <label>${t('salPaidOn')}<input name="date" type="date" value="${today}" max="${today}"></label>
      <label>${t('salMonth')}<input name="month" type="month" value="${today.slice(0, 7)}"></label>
      ${money('basic', t('salBasic'), last ? (last.basicSen / 100).toFixed(2) : '')}
      ${money('extra', t('salExtra'), last?.extraSen ? (last.extraSen / 100).toFixed(2) : '')}
      ${money('deduct', t('salDeduct'), last?.deductSen ? (last.deductSen / 100).toFixed(2) : '')}
      <p class="card" id="saltotal" aria-live="polite"></p>
      <p class="label">${t('salMethod')}</p>${choice('method', [['wise', 'Wise'], ['bank', t('salBank')], ['cash', t('salCash')]], 'wise')}
      <label>${t('salIDR')}<input name="idr" inputmode="numeric" autocomplete="off"></label>
      ${money('fee', t('salFee'))}
      <label>${t('salRef')}<input name="ref" maxlength="100" autocomplete="off"></label>
      <label>${t('note')}<input name="note" maxlength="200"></label>
      <label class="btn filebtn"><input type="file" accept="image/*" name="photo"><span><i class="em">📷</i>${t('receiptAdd')}</span></label><img class="preview" alt="${t('receipt')}" hidden>
      <p class="muted small">${t('salCheckReceipt')}</p>
      <p class="error" role="alert"></p>
      <button class="btn primary">${t('save')}</button></form>`);
    const f = $('form', s);
    const read = (input) => (input.value.trim() ? L.parseRM(input.value) : 0);
    const amounts = () => ({ basicSen: read(f.basic), extraSen: read(f.extra), deductSen: read(f.deduct) });
    const total = () => { const a = amounts(); $('#saltotal', s).textContent = t('salTotal') + ': ' + (Object.values(a).includes(null) ? '—' : L.fmtRM(P.salaryMoney(a))); };
    f.addEventListener('input', total);
    total();
    f.photo.addEventListener('change', (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      busy = app.shrink(file).then(({ img: data }) => {
        img = data;
        const pv = $('.preview', s); pv.src = data; pv.hidden = false;
        $('.filebtn span', s).textContent = '✓ ' + t('receiptReady');
      }).catch(() => { $('.error', s).textContent = t('receiptBad'); });
    });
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
      await busy;
      app.act(app.actions().addSalary({ id, to, date, month, ...a, feeSen, idr, rate: idr ? idr / (P.salaryMoney(a) / 100) : 0, method, ref, note: f.note.value.trim(), img }));
      tellHer(to, month);
      closeSheet();
      toast(t('saved'));
    });
  }

  function importSheet() {
    const to = who();
    const s = openSheet(t('salImport'), `<div class="stack">
      <p class="muted small">${t('salFileHelp')}</p>
      <label class="btn filebtn"><input type="file" accept=".csv,text/csv" id="csv"><span>${t('salFile')}</span></label>
      <p class="error" role="alert"></p><div id="picks" class="stack"></div></div>`);
    $('#csv', s).addEventListener('change', async (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      let found = null;
      try { found = file.size < 3000000 ? P.readWise(await file.text()) : null; } catch (err) { console.error(err); }
      $('.error', s).textContent = !found ? t('salFileBad') : found.length ? '' : t('salFileNone');
      $('#picks', s).innerHTML = '';
      if (found?.length) picks(s, to, found);
    });
  }

  function picks(s, to, found) {
    const have = P.validSalaries(app.S.salaries.filter((e) => e.to === to));
    const known = (x) => have.some((e) => e.ref === x.ref || P.sameByHand(e, x));
    const names = [...new Set(found.map((x) => x.recipient).filter(Boolean))];
    const box = $('#picks', s);
    box.innerHTML = `<p>${t('salPick')}</p>${found.some((x) => x.estimated) ? `<p class="card small">${t('salEstimate')}</p>` : ''}
      <div class="chips">${names.slice(0, 8).map((name, i) => `<button type="button" class="chip" data-all="${i}">${esc(t('salTickAll', { name }))}</button>`).join('')}</div>
      <p class="label">${t('salMonth')}</p>${choice('when', [['same', t('salSamePaid')], ['before', t('salBefore')]], 'same')}
      <form class="stack" novalidate><p class="label">${t('salUsual')}</p>
      ${[['basic', 'salBasic', 'basicSen'], ['extra', 'salExtra', 'extraSen'], ['deduct', 'salDeduct', 'deductSen']].map(([name, label, key]) => `<label>${t(label)}<input name="${name}" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${have[0]?.[key] ? (have[0][key] / 100).toFixed(2) : ''}"></label>`).join('')}
      ${found.map((x, i) => `<label class="pickrow"><input type="checkbox" data-pick="${i}" ${known(x) ? 'disabled' : ''}>
        <span class="main"><span class="title">${esc(longDate(x.date))}</span><span class="sub">${facts([x.recipient, P.fmtIDR(x.idr), known(x) ? t('salAdded') : ''])}</span></span>
        <input class="rm" data-rm="${i}" inputmode="decimal" aria-label="RM" value="${(x.sen / 100).toFixed(2)}" ${known(x) ? 'disabled' : ''}></label>`).join('')}
      <p class="error" role="alert" id="pickerr"></p>
      <button class="btn primary" id="addn" disabled></button></form>`;
    const ticked = () => [...box.querySelectorAll('[data-pick]:checked')].map((c) => Number(c.dataset.pick));
    const count = () => { const n = ticked().length; $('#addn', box).textContent = t('salAddN', { n }); $('#addn', box).disabled = !n; };
    const form = $('form', box);
    const read = (input) => (input.value.trim() ? L.parseRM(input.value) : 0);
    const usual = () => [read(form.basic), read(form.extra), read(form.deduct)];
    // filling in the usual pay puts the usual amount on every row, ready to be changed where it differed
    const fill = () => {
      const [b, e, d] = usual();
      if (!b || e === null || d === null || b + e - d <= 0) return;
      box.querySelectorAll('[data-rm]:not(:disabled)').forEach((i) => { i.value = ((b + e - d) / 100).toFixed(2); });
    };
    [form.basic, form.extra, form.deduct].forEach((i) => i.addEventListener('input', fill));
    fill();
    box.addEventListener('change', count);
    box.querySelectorAll('[data-all]').forEach((b) => {
      b.onclick = () => {
        box.querySelectorAll('[data-pick]:not(:disabled)').forEach((c) => { if (found[c.dataset.pick].recipient === names[b.dataset.all]) c.checked = true; });
        count();
      };
    });
    count();
    let saving = false;
    onSubmit(box, () => {
      const rows = ticked().map((i) => ({ ...found[i], paid: L.parseRM($(`[data-rm="${i}"]`, box).value) }));
      const [basic, extra, deduct] = usual();
      if (basic === null || extra === null || deduct === null || rows.some((x) => !x.paid)) { $('#pickerr', box).textContent = t('badAmount'); return; }
      if (saving) return;
      saving = true;
      const before = $('input[name=when]:checked', box).value === 'before';
      const taken = [...app.S.salaries.filter((e) => e.to === to)];
      for (const x of rows) {
        const id = P.freeId(taken, P.wiseBase(x.ref));
        if (!id) continue;
        taken.push({ id });
        app.act(app.actions().addSalary({ id, to, date: x.date, month: before ? P.monthBefore(x.date) : x.date.slice(0, 7),
          ...P.splitPay(x.paid, basic, extra), feeSen: x.feeSen, idr: x.idr, rate: x.rate, method: 'wise', ref: x.ref, source: 'wise' }));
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
      ${field('bank', t('salBankName'), 60)}
      ${field('last4', t('salLast4'), 4, 'inputmode="numeric"')}
      ${field('employer', t('salEmployer'), 80, 'autocapitalize="words"')}
      ${field('payer', t('salPayer'), 80, 'autocapitalize="words"')}
      <p class="error" role="alert"></p>
      <button class="btn primary">${t('save')}</button></form>`);
    onSubmit(s, (f) => {
      const v = { holder: f.holder.value.trim(), bank: f.bank.value.trim(), last4: P.last4(f.last4.value), employer: f.employer.value.trim(), payer: f.payer.value.trim() };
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
    const range = () => {
      const p = f.period.value;
      if (p === 'custom') return [f.from.value, f.to.value];
      if (p === 'all') return [valid.length ? valid[valid.length - 1].date : today, today];
      return [P.monthsBack(today, Number(p)), today];
    };
    const rows = () => P.inPeriod(valid, ...range());
    const update = () => {
      $('#dates', s).hidden = f.period.value !== 'custom';
      const n = rows().length;
      $('#howmany', s).textContent = t('salCount', { n });
      $('#make', s).disabled = !n;
    };
    f.addEventListener('change', update);
    update();
    onSubmit(s, () => {
      const [from, until] = range(), number = P.statementNo();
      const bytes = statementPDF({ cfg: c, rows: rows(), from, to: until, number, issued: today });
      share(new File([bytes], `salary-statement-${from}-to-${until}.pdf`, { type: 'application/pdf' }));
    });
  }

  // a second tap, so the phone lets the app open its share sheet
  function share(file) {
    const s = openSheet(t('salStatement'), `<p>${esc(file.name)}</p><button class="btn primary wide" id="savefile">${t('saveFile')}</button>`);
    $('#savefile', s).onclick = () => {
      if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file] }).catch(() => {});
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    };
  }

  return paint;
}
