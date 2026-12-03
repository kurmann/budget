// The working surface. All arithmetic and the file format live in js/core/ (no DOM there).
// Nothing is kept in the browser except two settings without content: the view and the theme.

import { RHYTHMS, RHYTHM_LABELS, groupNames, summarize } from './core/budget.js';
import { CassetteError, EXTENSION, readCassette, sha256Hex, writeCassette } from './core/cassette.js';
import { budgetCsv, journalCsv } from './core/csv.js';
import { buildExample } from './core/example.js';
import { canonical, emptyDoc, newId } from './core/model.js';
import { formatAmount, parseAmount, toInput } from './core/money.js';
import {
  DEPOSIT_AREA, forecastRows, formatDate, journalFromPlan, journalRows, monthLabel, potBalance, suggestDeposits, yearOverview,
} from './core/pots.js';
import { esc, goalText, reportHtml } from './core/report.js';

const VERSION = '0.1.0';
const PICKER_TYPES = [{ description: 'Budgetkassette', accept: { 'application/x-budgetkassette': [EXTENSION] } }];
const INLINE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' };

const $ = (selector, root = document) => root.querySelector(selector);

const state = {
  doc: null,
  attachments: new Map(),
  fileName: null,
  handle: null,
  dirty: false,
  problems: [],
  view: 'budget',
  potId: null,
  report: { scope: 'all', pageBreak: true, date: today() },
};

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Settings without content. Storage may be unavailable; then they simply do not persist. */
const settings = {
  get(key) {
    try { return localStorage.getItem(`budget.${key}`); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(`budget.${key}`, value); } catch { /* not persisted */ }
  },
};

// ---------------------------------------------------------------- dialogs

const dialog = $('#dialog');
let dialogCleanup = null;

function openDialog(html, { wide = false, onClose } = {}) {
  dialog.className = wide ? 'wide' : '';
  dialog.innerHTML = html;
  dialogCleanup = onClose ?? null;
  if (!dialog.open) dialog.showModal();
}

function finishDialog() {
  const cleanup = dialogCleanup;
  dialogCleanup = null;
  dialog.innerHTML = '';
  cleanup?.();
}

/** Closes the dialog at once, so that the next one can open in the same step. */
let closedByApp = false;
function closeDialog() {
  if (!dialog.open) return;
  finishDialog();
  closedByApp = true;
  dialog.close();
}

// The close event arrives later; it only has work to do when the browser closed the dialog (Escape).
dialog.addEventListener('close', () => {
  if (closedByApp) closedByApp = false;
  else finishDialog();
});

function showMessage(title, lines, details = []) {
  openDialog(`<h2>${esc(title)}</h2><div class="dialog-text">${[].concat(lines).map((line) => `<p>${esc(line)}</p>`).join('')}
    ${details.length ? `<ul>${details.map((detail) => `<li>${esc(detail)}</li>`).join('')}</ul>` : ''}</div>
    <div class="dialog-buttons"><button type="button" class="primary" data-action="close-dialog">Schliessen</button></div>`);
}

function confirmDialog(title, text, okLabel, { danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    openDialog(
      `<h2>${esc(title)}</h2><p class="dialog-text">${esc(text)}</p>
       <div class="dialog-buttons"><button type="button" data-action="close-dialog">Abbrechen</button>
       <button type="button" class="${danger ? 'danger' : 'primary'}" id="confirm-ok">${esc(okLabel)}</button></div>`,
      { onClose: () => resolve(result) },
    );
    $('#confirm-ok').addEventListener('click', () => {
      result = true;
      closeDialog();
    });
  });
}

/**
 * A form in the dialog. fields: [{ name, label, type, value, required, options, list, hint, nullable }]
 * type: text | amount | select | date | month | number | checkbox | textarea | files
 * onSubmit receives the values (amounts in Rappen); it may return a message to keep the form open.
 */
function openForm({ title, fields, submitLabel = 'Übernehmen', onSubmit, onDelete, deleteLabel = 'Löschen', intro = '', extras = [] }) {
  const control = (field) => {
    const id = `f-${field.name}`;
    const required = field.required ? ' required' : '';
    const value = esc(field.value ?? '');
    switch (field.type) {
      case 'select':
        return `<select id="${id}" name="${field.name}">${field.options.map((option) => `<option value="${esc(option.value)}"${option.value === field.value ? ' selected' : ''}>${esc(option.label)}</option>`).join('')}</select>`;
      case 'textarea':
        return `<textarea id="${id}" name="${field.name}" rows="2">${value}</textarea>`;
      case 'amount':
        return `<input id="${id}" name="${field.name}" type="text" inputmode="decimal" autocomplete="off" value="${field.value === null || field.value === undefined ? '' : toInput(field.value)}" placeholder="0.00"${required}>`;
      case 'month':
        return `<input id="${id}" name="${field.name}" type="month" value="${value}" placeholder="JJJJ-MM" pattern="\\d{4}-\\d{2}"${required}>`;
      case 'files':
        return `<input id="${id}" name="${field.name}" type="file" multiple>`;
      case 'number':
        return `<input id="${id}" name="${field.name}" type="number" min="1" max="${field.max ?? 120}" step="1" value="${value}"${required}>`;
      default: {
        const list = field.list?.length ? ` list="${id}-list"` : '';
        const options = field.list?.length ? `<datalist id="${id}-list">${field.list.map((item) => `<option value="${esc(item)}"></option>`).join('')}</datalist>` : '';
        return `<input id="${id}" name="${field.name}" type="${field.type === 'date' ? 'date' : 'text'}" autocomplete="off" value="${value}"${required}${list}>${options}`;
      }
    }
  };
  const row = (field) =>
    field.type === 'checkbox'
      ? `<label class="field check"><input type="checkbox" name="${field.name}"${field.value ? ' checked' : ''}><span>${esc(field.label)}</span></label>`
      : `<label class="field"><span>${esc(field.label)}</span>${control(field)}${field.hint ? `<span class="hint">${esc(field.hint)}</span>` : ''}</label>`;

  openDialog(`<h2>${esc(title)}</h2>${intro ? `<p class="dialog-text">${esc(intro)}</p>` : ''}
    <form novalidate>${fields.map(row).join('')}
      <p class="neg" id="form-error" role="alert" hidden></p>
      ${extras.length ? `<div class="dialog-extras">${extras.map((extra, index) => `<button type="button" class="small" data-extra="${index}">${esc(extra.label)}</button>`).join('')}</div>` : ''}
      <div class="dialog-buttons">
        ${onDelete ? `<button type="button" class="danger" id="form-delete">${esc(deleteLabel)}</button><span class="spacer"></span>` : ''}
        <button type="button" data-action="close-dialog">Abbrechen</button>
        <button type="submit" class="primary">${esc(submitLabel)}</button>
      </div>
    </form>`);

  const form = $('form', dialog);
  const fail = (message, name) => {
    $('#form-error').textContent = message;
    $('#form-error').hidden = false;
    if (name) form.elements[name]?.focus();
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = {};
    for (const field of fields) {
      const element = form.elements[field.name];
      if (field.type === 'checkbox') values[field.name] = element.checked;
      else if (field.type === 'files') values[field.name] = [...element.files];
      else if (field.type === 'amount') {
        const raw = element.value.trim();
        if (!raw) {
          if (field.required) return fail(`«${field.label}» fehlt.`, field.name);
          values[field.name] = field.nullable ? null : 0;
        } else {
          const rappen = parseAmount(raw);
          if (rappen === null || rappen < 0) return fail(`«${field.label}»: Bitte einen Betrag wie 1'700.00 eingeben, ohne Vorzeichen.`, field.name);
          values[field.name] = rappen;
        }
      } else {
        values[field.name] = element.value.trim();
        if (field.required && !values[field.name]) return fail(`«${field.label}» fehlt.`, field.name);
        if (field.type === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(values[field.name])) return fail(`«${field.label}»: Bitte als JJJJ-MM eingeben, etwa 2027-03.`, field.name);
        if (field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(values[field.name])) return fail(`«${field.label}»: Bitte ein Datum wählen.`, field.name);
      }
    }
    const message = await onSubmit(values);
    if (message) fail(message);
    else closeDialog();
  });
  for (const button of form.querySelectorAll('[data-extra]')) {
    button.addEventListener('click', () => {
      const extra = extras[Number(button.dataset.extra)];
      if (extra.close) closeDialog();
      extra.run();
    });
  }
  $('#form-delete')?.addEventListener('click', async () => {
    await onDelete();
    closeDialog();
  });
  form.querySelector('input:not([type="checkbox"]), select, textarea')?.focus();
}

// ---------------------------------------------------------------- state changes

/** Applies a change to the document, keeps it in canonical form and marks it as unsaved. */
function change(mutate) {
  mutate(state.doc);
  state.doc = canonical(state.doc);
  state.dirty = true;
  render();
}

function setDocument({ doc, attachments, fileName = null, handle = null, problems = [], dirty = false }) {
  Object.assign(state, { doc, attachments, fileName, handle, problems, dirty, potId: doc.pots[0]?.id ?? null });
  state.report.scope = 'all';
  render();
}

async function mayDiscard() {
  if (!state.dirty) return true;
  return confirmDialog('Ungespeicherte Änderungen', 'Die Änderungen sind noch nicht gespeichert und gehen sonst verloren.', 'Verwerfen', { danger: true });
}

function defaultFileName() {
  const slug = state.doc.title
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'budget'}${EXTENSION}`;
}

// ---------------------------------------------------------------- open and save

function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function loadFile(file, handle = null) {
  try {
    const { doc, attachments, problems } = await readCassette(new Uint8Array(await file.arrayBuffer()));
    setDocument({ doc, attachments, fileName: file.name, handle, problems });
  } catch (error) {
    if (error instanceof CassetteError) showMessage('Nicht geöffnet', [`${file.name}: ${error.message}`], error.details.slice(0, 20));
    else throw error;
  }
}

async function openFile() {
  if (!(await mayDiscard())) return;
  if (window.showOpenFilePicker) {
    let handle;
    try {
      [handle] = await window.showOpenFilePicker({ types: PICKER_TYPES });
    } catch (error) {
      if (error.name === 'AbortError') return;
      // Some systems refuse the unknown extension in the filter: ask again without one.
      try {
        [handle] = await window.showOpenFilePicker();
      } catch {
        return;
      }
    }
    await loadFile(await handle.getFile(), handle);
  } else {
    $('#file-input').value = '';
    $('#file-input').click();
  }
}

$('#file-input').addEventListener('change', (event) => {
  const [file] = event.target.files;
  if (file) loadFile(file);
});

async function save(saveAs) {
  if (!state.doc) return;
  let bytes;
  try {
    bytes = await writeCassette(state.doc, state.attachments);
  } catch (error) {
    showMessage('Nicht gespeichert', [error.message], error.details?.slice(0, 20) ?? []);
    return;
  }
  const done = (name) => {
    state.fileName = name;
    state.dirty = false;
    state.problems = [];
    render();
  };
  try {
    if (window.showSaveFilePicker) {
      if (saveAs || !state.handle) {
        state.handle = await window.showSaveFilePicker({ suggestedName: state.fileName ?? defaultFileName(), types: PICKER_TYPES });
      }
      const writable = await state.handle.createWritable();
      await writable.write(bytes);
      await writable.close();
      done(state.handle.name);
    } else if (saveAs || !state.fileName) {
      openForm({
        title: 'Speichern unter',
        intro: 'Dieser Browser kann nicht in dieselbe Datei zurückschreiben. Die Kassette wird heruntergeladen; lege sie danach an ihren Ort.',
        submitLabel: 'Herunterladen',
        fields: [{ name: 'name', label: 'Dateiname', type: 'text', value: state.fileName ?? defaultFileName(), required: true }],
        onSubmit: ({ name }) => {
          const fileName = name.endsWith(EXTENSION) ? name : `${name}${EXTENSION}`;
          download(bytes, fileName, 'application/octet-stream');
          done(fileName);
        },
      });
    } else {
      download(bytes, state.fileName, 'application/octet-stream');
      done(state.fileName);
    }
  } catch (error) {
    if (error.name !== 'AbortError') showMessage('Nicht gespeichert', [`Die Datei liess sich nicht schreiben: ${error.message}`]);
  }
}

window.addEventListener('beforeunload', (event) => {
  if (state.dirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});

// Drag a cassette into the window.
let dragDepth = 0;
window.addEventListener('dragenter', (event) => {
  if (![...(event.dataTransfer?.types ?? [])].includes('Files')) return;
  dragDepth += 1;
  document.body.classList.add('dragging');
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) document.body.classList.remove('dragging');
});
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', async (event) => {
  event.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  const item = [...(event.dataTransfer?.items ?? [])].find((candidate) => candidate.kind === 'file');
  if (!item) return;
  const file = item.getAsFile();
  // Where the browser can, keep the handle so that saving writes back into the same file.
  const handlePromise = item.getAsFileSystemHandle?.();
  if (!(await mayDiscard())) return;
  let handle = null;
  try {
    handle = (await handlePromise) ?? null;
    if (handle && handle.kind !== 'file') handle = null;
  } catch { /* no handle: saving will ask for a place */ }
  if (file) await loadFile(file, handle);
});

// ---------------------------------------------------------------- views

const amount = (rappen, { blank = false, flag = false } = {}) =>
  `<td class="num${rappen < 0 ? ' neg' : ''}">${blank && rappen === 0 ? '' : formatAmount(rappen)}${flag && rappen < 0 ? ' !' : ''}</td>`;
const noteLine = (text) => (text ? `<small>${esc(text)}</small>` : '');
/** In and out as two columns; on a phone as one signed column. */
const inOut = (row) =>
  `${amount(row.in, { blank: true }).replace('class="num', 'class="num col-wide')}${amount(row.out, { blank: true }).replace('class="num', 'class="num col-wide')}` +
  `<td class="num col-narrow">${row.in - row.out > 0 ? '+' : ''}${formatAmount(row.in - row.out)}</td>`;
const week = (rappen) => amount(rappen).replace('class="num', 'class="num week');
const entered = (entry) => `<small>${formatAmount(entry.amount)} ${RHYTHM_LABELS[entry.rhythm]}${entry.note ? ` · ${esc(entry.note)}` : ''}</small>`;
const lead = (label, value) => {
  const isAmount = typeof value === 'number';
  return `<div class="lead"><span>${esc(label)}</span><i></i><b${isAmount && value < 0 ? ' class="neg"' : ''}>${isAmount ? formatAmount(value) : esc(value)}</b></div>`;
};
const iconButton = (action, data, label, glyph) =>
  `<button type="button" class="icon" data-action="${action}" ${Object.entries(data).map(([key, value]) => `data-${key}="${esc(value)}"`).join(' ')} title="${label}" aria-label="${label}">${glyph}</button>`;
const moveButtons = (action, id) => iconButton(action, { id, dir: -1 }, 'nach oben', '↑') + iconButton(action, { id, dir: 1 }, 'nach unten', '↓');
const editButton = (action, id, label = 'ändern') =>
  `<button type="button" class="small edit" data-action="${action}" data-id="${esc(id)}" aria-label="${label}"><span class="wide">${label}</span><span class="narrow" aria-hidden="true">✎</span></button>`;

function startView() {
  return `<div class="start">
    <h1>Budget</h1>
    <p>Ein Haushaltsbudget mit Einnahmen und Budgetposten, dazu Töpfe mit Journal, Vorausplanung und Wunschliste.</p>
    <p>Die App läuft ganz im Browser. Die Daten sind eine Datei auf deinem Gerät, die Budgetkassette: Du öffnest sie hier,
       arbeitest und speicherst sie wieder. Im Browser bleibt nichts zurück, und nichts wird irgendwohin geschickt.</p>
    <div class="buttons">
      <button type="button" class="primary" data-action="open">Kassette öffnen</button>
      <button type="button" data-action="new">Neues Budget</button>
      <button type="button" data-action="example">Beispiel laden</button>
    </div>
    <div class="drop">Oder eine Datei auf «${EXTENSION}» hierher ziehen.</div>
  </div>`;
}

function problemsBanner() {
  if (!state.problems.length) return '';
  return `<div class="banner no-print" role="alert"><b>Die Datei weicht von ihrem Manifest ab.</b>
    Sie wurde ausserhalb der App verändert oder ist beschädigt. Bitte die Daten prüfen.
    <ul>${state.problems.map((problem) => `<li>${esc(problem)}</li>`).join('')}</ul>
    Beim Speichern werden Manifest und Prüfsummen neu gerechnet; die Meldung verschwindet dann.</div>`;
}

function budgetView() {
  const summary = summarize(state.doc);
  const incomeRows = summary.income
    .map((entry) => `<tr data-action="edit-income" data-id="${entry.id}"><td class="what">${esc(entry.name)}${entered(entry)}</td>${amount(entry.values.month)}${amount(entry.values.year)}
      <td class="actions">${moveButtons('move-income', entry.id)} ${editButton('edit-income', entry.id)}</td></tr>`)
    .join('');
  const itemRows = summary.groups
    .map(
      (group) =>
        `<tr class="group" data-action="rename-group" data-id="${esc(group.name)}"><td colspan="4" class="span">${esc(group.name)}</td><td class="actions">${moveButtons('move-group', group.name)} ${editButton('rename-group', group.name, 'umbenennen')}</td></tr>` +
        group.items
          .map((entry) => `<tr data-action="edit-item" data-id="${entry.id}"><td class="what">${esc(entry.name)}${entered(entry)}</td>${week(entry.values.week)}${amount(entry.values.month)}${amount(entry.values.year)}
            <td class="actions">${moveButtons('move-item', entry.id)} ${editButton('edit-item', entry.id)}</td></tr>`)
          .join('') +
        `<tr class="subtotal"><td>Zwischentotal ${esc(group.name)}</td>${week(group.total.week)}${amount(group.total.month)}${amount(group.total.year)}<td class="actions"></td></tr>`,
    )
    .join('');

  return `<section class="block">
      <div class="block-head"><h2>Übersicht</h2></div>
      <div class="leads">
        ${lead('Einnahmen pro Monat', summary.incomeTotal.month)}
        ${lead('Budget pro Monat', summary.budgetTotal.month)}
        ${lead('Nicht verplant pro Monat', summary.unplanned.month)}
        ${lead('Einnahmen pro Jahr', summary.incomeTotal.year)}
        ${lead('Budget pro Jahr', summary.budgetTotal.year)}
        ${lead('Nicht verplant pro Jahr', summary.unplanned.year)}
      </div>
    </section>
    <section class="block">
      <div class="block-head"><h2>Einnahmen</h2><div class="buttons"><button type="button" data-action="add-income">+ Einnahme</button></div></div>
      ${summary.income.length
        ? `<div class="table-wrap"><table><thead><tr><th>Einnahme</th><th class="num">Monat</th><th class="num">Jahr</th><th class="actions"><span class="sr">Aktionen</span></th></tr></thead>
           <tbody>${incomeRows}<tr class="total"><td>Total Einnahmen</td>${amount(summary.incomeTotal.month)}${amount(summary.incomeTotal.year)}<td class="actions"></td></tr></tbody></table></div>`
        : '<p class="empty">Noch keine Einnahmen. Etwa der Nettolohn pro Monat und der 13. Monatslohn pro Jahr.</p>'}
    </section>
    <section class="block">
      <div class="block-head"><h2>Budgetposten</h2><div class="buttons">
        <button type="button" data-action="add-item">+ Posten</button>
        <button type="button" data-action="csv-budget">CSV</button></div></div>
      ${summary.groups.length
        ? `<div class="table-wrap"><table><thead><tr><th>Posten</th><th class="num week">Woche</th><th class="num">Monat</th><th class="num">Jahr</th><th class="actions"><span class="sr">Aktionen</span></th></tr></thead>
           <tbody>${itemRows}
           <tr class="total"><td>Total Budget</td>${week(summary.budgetTotal.week)}${amount(summary.budgetTotal.month)}${amount(summary.budgetTotal.year)}<td class="actions"></td></tr>
           <tr class="subtotal"><td>Nicht verplant</td>${week(summary.unplanned.week)}${amount(summary.unplanned.month)}${amount(summary.unplanned.year)}<td class="actions"></td></tr>
           </tbody></table></div>
           <p class="muted"><small>Umgerechnet wird über das Jahr: Woche mal 52, Monat mal 12. Totale sind aus den genauen Jahresbeträgen gerechnet und erst dann gerundet.</small></p>`
        : '<p class="empty">Noch keine Budgetposten.</p>'}
    </section>`;
}

function potsView() {
  const doc = state.doc;
  const pot = doc.pots.find((candidate) => candidate.id === state.potId) ?? doc.pots[0];
  const list = `<div class="pot-list">${doc.pots
    .map((candidate) => {
      const balance = potBalance(doc, candidate.id);
      return `<button type="button" class="pot" data-action="select-pot" data-id="${candidate.id}" aria-pressed="${candidate.id === pot?.id}">
        <span>${esc(candidate.name)}</span><span class="${balance < 0 ? 'neg' : 'muted'}">${formatAmount(balance)}</span></button>`;
    })
    .join('')}<button type="button" data-action="add-pot">+ Topf</button></div>`;
  if (!pot) return `${list}<section class="block"><p class="empty">Noch kein Topf. Ein Topf ist Geld für einen Zweck, etwa «Anschaffungen»: mit monatlicher Einzahlung, Journal und Vorausplanung.</p></section>`;

  const journal = journalRows(doc, pot.id);
  const forecast = forecastRows(doc, pot.id);
  const wishes = doc.wishes.filter((wish) => wish.pot === pot.id);
  const years = yearOverview(doc, pot.id);
  const balance = potBalance(doc, pot.id);

  const journalBody = journal
    .map((row) => `<tr data-action="edit-journal" data-id="${row.id}"><td class="nowrap"><span class="wide">${formatDate(row.date)}</span><span class="narrow">${formatDate(row.date).replace(/\d\d(\d\d)$/, '$1')}</span></td><td class="what">${esc(row.what)}${noteLine([row.area, row.note].filter(Boolean).join(' · '))}${row.origin ? `<small>Herkunft: ${esc(row.origin)}</small>` : ''}
      ${row.attachments.map((attachment) => `<small><button type="button" class="link" data-action="view-attachment" data-sha="${attachment.sha256}" data-entry="${row.id}">Beleg: ${esc(attachment.name || 'ansehen')}</button></small>`).join('')}</td>
      ${inOut(row)}${amount(row.balance)}
      <td class="actions">${editButton('edit-journal', row.id)}</td></tr>`)
    .join('');
  const planBody = forecast.rows
    .map((row) => `<tr data-action="edit-plan" data-id="${row.id}"><td class="nowrap"><span class="wide">${monthLabel(row.month)}</span><span class="narrow">${row.month.slice(5)}.${row.month.slice(0, 4)}</span></td><td class="what">${esc(row.what)}${row.open ? ' <span class="open">(offen, Annahme)</span>' : ''}${noteLine(row.note)}</td>
      ${inOut(row)}${amount(row.balance)}
      <td class="actions"><button type="button" class="small" data-action="pay-plan" data-id="${row.id}" title="ins Journal übernehmen">bezahlt</button> ${editButton('edit-plan', row.id)}</td></tr>`)
    .join('');

  return `${list}
    <section class="block">
      <div class="block-head"><h2>${esc(pot.name)} <small>${esc(pot.note)}</small></h2><div class="buttons">
        ${moveButtons('move-pot', pot.id)} <button type="button" data-action="edit-pot" data-id="${pot.id}">Topf ändern</button></div></div>
      <div class="leads">
        ${lead('Einzahlung pro Monat', pot.monthlyDeposit)}
        ${pot.goal !== null ? lead('Saldoziel', pot.goal) : ''}
        ${lead('Saldo laut Journal', balance)}
        ${lead('Saldoziel erreicht', goalText(doc, pot, today().slice(0, 7)))}
      </div>
    </section>
    <section class="block">
      <div class="block-head"><h2>Journal</h2><div class="buttons">
        <button type="button" data-action="add-journal">+ Buchung</button>
        <button type="button" data-action="csv-journal" data-id="${pot.id}">CSV</button></div></div>
      ${journal.length
        ? `<div class="table-wrap"><table><thead><tr><th>Datum</th><th>Was</th><th class="num col-wide">Ein</th><th class="num col-wide">Aus</th><th class="num col-narrow">Betrag</th><th class="num">Saldo</th><th class="actions"><span class="sr">Aktionen</span></th></tr></thead><tbody>${journalBody}</tbody></table></div>`
        : '<p class="empty">Noch keine Buchungen.</p>'}
    </section>
    <section class="block">
      <div class="block-head"><h2>Vorausplanung</h2><div class="buttons">
        <button type="button" data-action="add-plan">+ Geplanter Eintrag</button>
        <button type="button" data-action="suggest-deposits">Einzahlungen vorschlagen</button></div></div>
      ${forecast.rows.length
        ? `<div class="table-wrap"><table><thead><tr><th>Monat</th><th>Was</th><th class="num col-wide">Ein</th><th class="num col-wide">Aus</th><th class="num col-narrow">Betrag</th><th class="num">Prognose</th><th class="actions"><span class="sr">Aktionen</span></th></tr></thead>
           <tbody><tr class="start-row"><td>Ausgangslage</td><td>Saldo laut Journal</td><td class="col-wide"></td><td class="col-wide"></td><td class="col-narrow"></td>${amount(forecast.start)}<td class="actions"></td></tr>${planBody}</tbody></table></div>`
        : '<p class="empty">Nichts geplant. «Einzahlungen vorschlagen» trägt die monatliche Einzahlung für die nächsten Monate ein.</p>'}
    </section>
    <section class="block">
      <div class="block-head"><h2>Wunschliste <small>noch ohne Termin</small></h2><div class="buttons"><button type="button" data-action="add-wish">+ Wunsch</button></div></div>
      ${wishes.length
        ? `<div class="table-wrap"><table><thead><tr><th>Was</th><th class="num">Schätzung</th><th>Stand</th><th class="actions"><span class="sr">Aktionen</span></th></tr></thead><tbody>${wishes
            .map((wish) => `<tr data-action="edit-wish" data-id="${wish.id}"><td class="what">${esc(wish.what)}${noteLine(wish.note)}</td><td class="num">${wish.estimate === null ? 'offen' : formatAmount(wish.estimate)}</td><td>${esc(wish.status)}</td>
              <td class="actions">${moveButtons('move-wish', wish.id)} ${editButton('edit-wish', wish.id)}</td></tr>`)
            .join('')}</tbody></table></div>`
        : '<p class="empty">Keine Wünsche.</p>'}
    </section>
    <section class="block">
      <div class="block-head"><h2>Jahresübersicht</h2></div>
      ${years.length
        ? `<div class="table-wrap"><table><thead><tr><th>Jahr</th><th class="num">Eingezahlt</th><th class="num">Ausgegeben</th><th class="num">Saldo Ende Jahr</th></tr></thead><tbody>${years
            .map((year) => `<tr><td>${year.year}</td>${amount(year.in)}${amount(year.out)}${amount(year.balance)}</tr>`)
            .join('')}</tbody></table></div>`
        : '<p class="empty">Noch keine Buchungen.</p>'}
    </section>`;
}

function reportView() {
  const { scope, pageBreak, date } = state.report;
  const options = [
    { value: 'all', label: 'Alles: Budget und alle Töpfe' },
    { value: 'budget', label: 'Nur das Budget' },
    ...state.doc.pots.map((pot) => ({ value: pot.id, label: `Nur Topf ${pot.name}` })),
  ];
  return `<section class="block no-print">
      <div class="block-head"><h2>Bericht <small>zum Drucken oder als PDF zum Weiterschicken</small></h2></div>
      <div class="report-controls">
        <label class="field"><span>Umfang</span><select id="report-scope">${options.map((option) => `<option value="${esc(option.value)}"${option.value === scope ? ' selected' : ''}>${esc(option.label)}</option>`).join('')}</select></label>
        <label class="field"><span>Stand (Stichtag)</span><input type="date" id="report-date" value="${date}"></label>
        <label class="field check"><input type="checkbox" id="report-break"${pageBreak ? ' checked' : ''}><span>Budget und jeder Topf auf neuer Seite</span></label>
      </div>
      <div class="buttons-row">
        <button type="button" class="primary" data-action="print">Drucken / Als PDF sichern</button>
        <button type="button" data-action="csv-budget">Budgetposten als CSV</button>
        ${state.doc.pots.map((pot) => `<button type="button" data-action="csv-journal" data-id="${pot.id}">Journal ${esc(pot.name)} als CSV</button>`).join('')}
      </div>
      <p class="muted"><small>Das PDF entsteht im Druckdialog des Browsers («Als PDF sichern»). Format A4 hoch; Hintergrundgrafiken braucht es nicht.
        Der Stand steht nur im Bericht, nicht in der Kassette.</small></p>
    </section>
    ${reportHtml(state.doc, state.report)}`;
}

// The page box carries title and date, so it is built here instead of in the stylesheet.
const pageStyle = new CSSStyleSheet();
document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageStyle];

function updatePageStyle() {
  const quote = (text) => `"${String(text).replace(/[\\"]/g, '\\$&').replace(/\s+/g, ' ')}"`;
  const font = 'font: 10px "Courier Prime", "Courier New", Courier, monospace; color: #68655d;';
  const left = state.doc ? `${state.doc.title} · Stand ${formatDate(state.report.date)}` : 'Budget';
  pageStyle.replaceSync(`@page {
    size: A4 portrait;
    margin: 14mm 14mm 18mm 14mm;
    @bottom-left { content: ${quote(left)}; ${font} }
    @bottom-right { content: "Seite " counter(page) " von " counter(pages); ${font} }
  }`);
}

function render() {
  const has = Boolean(state.doc);
  $('#tabs').hidden = !has;
  $('#save-button').disabled = !has;
  $('#save-as-button').disabled = !has;
  const title = $('#doc-title');
  title.hidden = !has;
  const chip = $('#save-state');
  chip.hidden = !has;
  if (has) {
    title.textContent = state.doc.title;
    title.title = 'Titel ändern';
    chip.textContent = state.dirty ? 'ungespeichert' : state.fileName ? `gespeichert: ${state.fileName}` : 'noch nicht gespeichert';
    chip.className = `chip${state.dirty ? ' dirty' : ''}`;
  }
  document.title = has ? `${state.dirty ? '• ' : ''}${state.doc.title} – Budget` : 'Budget';
  for (const tab of document.querySelectorAll('#tabs button')) {
    if (tab.dataset.view === state.view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  const scroll = window.scrollY;
  $('#main').innerHTML = !has
    ? startView()
    : problemsBanner() + (state.view === 'pots' ? potsView() : state.view === 'report' ? reportView() : budgetView());
  window.scrollTo(0, scroll);
  updatePageStyle();
}

// ---------------------------------------------------------------- forms for the entries

const rhythmOptions = RHYTHMS.map((rhythm) => ({ value: rhythm, label: RHYTHM_LABELS[rhythm] }));
const find = (table, id) => state.doc[table].find((entry) => entry.id === id);
const remove = (table, id) => change((doc) => { doc[table] = doc[table].filter((entry) => entry.id !== id); });

function upsert(table, id, values) {
  change((doc) => {
    const existing = doc[table].find((entry) => entry.id === id);
    if (existing) Object.assign(existing, values);
    else doc[table].push({ id: newId(), ...values });
  });
}

/** Moves an entry among those for which `same` holds (its group, its pot). */
function moveWithin(table, id, direction, same = () => true) {
  change((doc) => {
    const entries = doc[table];
    const index = entries.findIndex((entry) => entry.id === id);
    let other = index + direction;
    while (other >= 0 && other < entries.length && !same(entries[other], entries[index])) other += direction;
    if (index < 0 || other < 0 || other >= entries.length) return;
    [entries[index], entries[other]] = [entries[other], entries[index]];
  });
}

/** "Move up / down" inside a form; on a phone the rows show no buttons, a tap on the row opens the form. */
const moveExtras = (run) => [
  { label: '↑ nach oben', run: () => run(-1) },
  { label: '↓ nach unten', run: () => run(1) },
];
const sameGroup = (a, b) => a.group === b.group;
const samePot = (a, b) => a.pot === b.pot;

function moveGroup(name, direction) {
  change((doc) => {
    const groups = groupNames(doc.items);
    const index = groups.indexOf(name);
    const other = index + direction;
    if (other < 0 || other >= groups.length) return;
    [groups[index], groups[other]] = [groups[other], groups[index]];
    doc.items = groups.flatMap((group) => doc.items.filter((item) => item.group === group));
  });
}

function incomeForm(id) {
  const entry = find('income', id) ?? { name: '', amount: null, rhythm: 'month', note: '' };
  openForm({
    title: id ? 'Einnahme ändern' : 'Neue Einnahme',
    fields: [
      { name: 'name', label: 'Bezeichnung', type: 'text', value: entry.name, required: true },
      { name: 'amount', label: 'Betrag', type: 'amount', value: entry.amount, required: true },
      { name: 'rhythm', label: 'Rhythmus', type: 'select', value: entry.rhythm, options: rhythmOptions },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note },
    ],
    extras: id ? moveExtras((dir) => moveWithin('income', id, dir)) : [],
    onSubmit: (values) => upsert('income', id, values),
    onDelete: id ? () => remove('income', id) : null,
  });
}

function itemForm(id) {
  const entry = find('items', id) ?? { group: '', name: '', amount: null, rhythm: 'month', note: '' };
  openForm({
    title: id ? 'Budgetposten ändern' : 'Neuer Budgetposten',
    fields: [
      { name: 'group', label: 'Gruppe', type: 'text', value: entry.group, required: true, list: groupNames(state.doc.items), hint: 'Eine bestehende Gruppe wählen oder eine neue tippen.' },
      { name: 'name', label: 'Posten', type: 'text', value: entry.name, required: true },
      { name: 'amount', label: 'Betrag', type: 'amount', value: entry.amount, required: true },
      { name: 'rhythm', label: 'Rhythmus', type: 'select', value: entry.rhythm, options: rhythmOptions },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note },
    ],
    extras: id ? moveExtras((dir) => moveWithin('items', id, dir, sameGroup)) : [],
    onSubmit: (values) => upsert('items', id, values),
    onDelete: id ? () => remove('items', id) : null,
  });
}

function potForm(id) {
  const entry = find('pots', id) ?? { name: '', monthlyDeposit: null, goal: null, note: '' };
  const used = id ? ['journal', 'plan', 'wishes'].reduce((sum, table) => sum + state.doc[table].filter((item) => item.pot === id).length, 0) : 0;
  openForm({
    title: id ? 'Topf ändern' : 'Neuer Topf',
    fields: [
      { name: 'name', label: 'Name', type: 'text', value: entry.name, required: true },
      { name: 'monthlyDeposit', label: 'Einzahlung pro Monat', type: 'amount', value: entry.monthlyDeposit },
      { name: 'goal', label: 'Saldoziel', type: 'amount', value: entry.goal, nullable: true, hint: 'Leer lassen, wenn der Topf kein Ziel hat.' },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note },
    ],
    onSubmit: (values) => {
      upsert('pots', id, values);
      if (!id) {
        state.potId = state.doc.pots[state.doc.pots.length - 1].id;
        render();
      }
    },
    deleteLabel: 'Topf löschen',
    onDelete: id
      ? async () => {
          if (used && !(await confirmDialog('Topf löschen', `Der Topf «${entry.name}» hat ${used} Einträge in Journal, Planung und Wunschliste. Sie werden mitgelöscht.`, 'Alles löschen', { danger: true }))) return;
          change((doc) => {
            for (const table of ['journal', 'plan', 'wishes']) doc[table] = doc[table].filter((item) => item.pot !== id);
            doc.pots = doc.pots.filter((pot) => pot.id !== id);
          });
          state.potId = state.doc.pots[0]?.id ?? null;
          render();
        }
      : null,
  });
}

async function addFiles(files) {
  const refs = [];
  for (const file of files) {
    const content = new Uint8Array(await file.arrayBuffer());
    const sha256 = await sha256Hex(content);
    state.attachments.set(sha256, content);
    const ext = (/\.([A-Za-z0-9]{1,8})$/.exec(file.name)?.[1] ?? 'bin').toLowerCase();
    refs.push({ sha256, ext, name: file.name.normalize('NFC') });
  }
  return refs;
}

function journalForm(id) {
  const entry = find('journal', id) ?? { pot: state.potId, date: today(), what: '', area: '', in: null, out: null, note: '', attachments: [] };
  const areas = [...new Set([DEPOSIT_AREA, ...state.doc.journal.map((item) => item.area).filter(Boolean)])];
  openForm({
    title: id ? 'Buchung ändern' : 'Neue Buchung',
    fields: [
      { name: 'date', label: 'Datum', type: 'date', value: entry.date, required: true },
      { name: 'what', label: 'Was', type: 'text', value: entry.what, required: true },
      { name: 'area', label: 'Bereich', type: 'text', value: entry.area, list: areas },
      { name: 'in', label: 'Ein', type: 'amount', value: entry.in || null },
      { name: 'out', label: 'Aus', type: 'amount', value: entry.out || null },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note },
      ...entry.attachments.map((attachment, index) => ({ name: `drop${index}`, label: `Beleg «${attachment.name}» entfernen`, type: 'checkbox', value: false })),
      { name: 'files', label: 'Beleg anhängen', type: 'files', hint: 'Bild oder PDF. Die Datei wandert in die Kassette.' },
    ],
    onSubmit: async ({ files, ...values }) => {
      if (!values.in && !values.out) return 'Bitte einen Betrag unter «Ein» oder «Aus» eingeben.';
      const kept = entry.attachments.filter((_, index) => !values[`drop${index}`]);
      const added = (await addFiles(files)).filter((ref) => !kept.some((attachment) => attachment.sha256 === ref.sha256));
      const { date, what, area, note } = values;
      upsert('journal', id, { pot: entry.pot, date, what, area, in: values.in, out: values.out, note, attachments: [...kept, ...added] });
      return null;
    },
    onDelete: id ? () => remove('journal', id) : null,
  });
}

function planForm(id) {
  const entry = find('plan', id) ?? { pot: state.potId, month: today().slice(0, 7), what: '', in: null, out: null, open: false, deposit: false, note: '' };
  openForm({
    title: id ? 'Geplanten Eintrag ändern' : 'Neuer geplanter Eintrag',
    fields: [
      { name: 'month', label: 'Monat', type: 'month', value: entry.month, required: true },
      { name: 'what', label: 'Was', type: 'text', value: entry.what, required: true },
      { name: 'in', label: 'Ein', type: 'amount', value: entry.in || null },
      { name: 'out', label: 'Aus', type: 'amount', value: entry.out || null },
      { name: 'open', label: 'Noch offen oder eine Annahme', type: 'checkbox', value: entry.open },
      { name: 'deposit', label: 'Ist die Einzahlung aus dem Budget', type: 'checkbox', value: entry.deposit },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note },
    ],
    extras: id ? [{ label: 'bezahlt: ins Journal übernehmen', close: true, run: () => payPlanForm(id) }] : [],
    onSubmit: (values) => upsert('plan', id, { pot: entry.pot, ...values }),
    onDelete: id ? () => remove('plan', id) : null,
  });
}

function payPlanForm(id) {
  const entry = find('plan', id);
  if (!entry) return;
  const day = today();
  openForm({
    title: 'Ins Journal übernehmen',
    intro: `«${entry.what}» ist bezahlt oder eingegangen: Der Eintrag wandert aus der Vorausplanung ins Journal.`,
    submitLabel: 'Übernehmen',
    fields: [
      { name: 'date', label: 'Datum', type: 'date', value: day.startsWith(entry.month) ? day : `${entry.month}-01`, required: true },
      { name: 'in', label: 'Ein', type: 'amount', value: entry.in || null },
      { name: 'out', label: 'Aus', type: 'amount', value: entry.out || null },
      { name: 'area', label: 'Bereich', type: 'text', value: entry.deposit ? DEPOSIT_AREA : '', list: [...new Set([DEPOSIT_AREA, ...state.doc.journal.map((item) => item.area).filter(Boolean)])] },
    ],
    onSubmit: (values) => {
      if (!values.in && !values.out) return 'Bitte einen Betrag unter «Ein» oder «Aus» eingeben.';
      change((doc) => {
        doc.journal.push({ id: newId(), ...journalFromPlan(entry, values.date), in: values.in, out: values.out, area: values.area });
        doc.plan = doc.plan.filter((item) => item.id !== id);
      });
      return null;
    },
  });
}

function wishForm(id) {
  const entry = find('wishes', id) ?? { pot: state.potId, what: '', estimate: null, status: 'Idee', note: '' };
  openForm({
    title: id ? 'Wunsch ändern' : 'Neuer Wunsch',
    fields: [
      { name: 'what', label: 'Was', type: 'text', value: entry.what, required: true },
      { name: 'estimate', label: 'Schätzung', type: 'amount', value: entry.estimate, nullable: true, hint: 'Leer lassen, wenn der Preis offen ist.' },
      { name: 'status', label: 'Stand', type: 'text', value: entry.status, list: ['Idee', 'abklären', 'entschieden'] },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note },
    ],
    extras: id ? moveExtras((dir) => moveWithin('wishes', id, dir, samePot)) : [],
    onSubmit: (values) => upsert('wishes', id, { pot: entry.pot, ...values }),
    onDelete: id ? () => remove('wishes', id) : null,
  });
}

function viewAttachment(entryId, sha256) {
  const attachment = find('journal', entryId)?.attachments.find((candidate) => candidate.sha256 === sha256);
  const content = state.attachments.get(sha256);
  if (!attachment || !content) {
    showMessage('Beleg fehlt', ['Dieser Beleg liegt nicht in der Kassette.']);
    return;
  }
  // Only known image types and PDF are shown in the page; everything else is offered as a download.
  const type = INLINE_TYPES[attachment.ext];
  const url = URL.createObjectURL(new Blob([content], { type: type ?? 'application/octet-stream' }));
  const preview = !type
    ? '<p class="muted">Für diese Art von Datei gibt es keine Vorschau.</p>'
    : type === 'application/pdf'
      ? `<iframe class="preview" src="${url}" title="${esc(attachment.name)}"></iframe>`
      : `<img class="preview" src="${url}" alt="${esc(attachment.name)}">`;
  openDialog(
    `<h2>${esc(attachment.name || 'Beleg')}</h2>${preview}
     <p class="muted"><small>SHA-256 ${sha256}</small></p>
     <div class="dialog-buttons">
       ${type ? `<a href="${url}" target="_blank" rel="noopener">In neuem Tab öffnen</a><span class="spacer"></span>` : ''}
       <button type="button" id="attachment-download">Herunterladen</button>
       <button type="button" class="primary" data-action="close-dialog">Schliessen</button></div>`,
    { wide: true, onClose: () => setTimeout(() => URL.revokeObjectURL(url), 60_000) },
  );
  $('#attachment-download').addEventListener('click', () => download(content, attachment.name || `${sha256}.${attachment.ext}`, 'application/octet-stream'));
}

// ---------------------------------------------------------------- actions

const actions = {
  'close-dialog': () => closeDialog(),
  async new() {
    if (!(await mayDiscard())) return;
    setDocument({ doc: emptyDoc(), attachments: new Map() });
  },
  open: openFile,
  save: () => save(false),
  'save-as': () => save(true),
  async example() {
    if (!(await mayDiscard())) return;
    setDocument({ ...(await buildExample(sha256Hex)), dirty: false });
  },
  theme() {
    const order = ['auto', 'light', 'dark'];
    applyTheme(order[(order.indexOf(settings.get('theme') ?? 'auto') + 1) % order.length]);
  },
  view({ view }) {
    state.view = view;
    settings.set('view', view);
    render();
    window.scrollTo(0, 0);
  },
  rename() {
    openForm({
      title: 'Titel ändern',
      fields: [{ name: 'title', label: 'Titel des Budgets', type: 'text', value: state.doc.title, required: true }],
      onSubmit: ({ title }) => change((doc) => { doc.title = title; }),
    });
  },
  'add-income': () => incomeForm(null),
  'edit-income': ({ id }) => incomeForm(id),
  'move-income': ({ id, dir }) => moveWithin('income', id, Number(dir)),
  'add-item': () => itemForm(null),
  'edit-item': ({ id }) => itemForm(id),
  'move-item': ({ id, dir }) => moveWithin('items', id, Number(dir), sameGroup),
  'move-group': ({ id, dir }) => moveGroup(id, Number(dir)),
  'rename-group': ({ id }) =>
    openForm({
      title: 'Gruppe umbenennen',
      extras: moveExtras((dir) => moveGroup(id, dir)),
      fields: [{ name: 'name', label: 'Name der Gruppe', type: 'text', value: id, required: true }],
      onSubmit: ({ name }) => change((doc) => { for (const item of doc.items) if (item.group === id) item.group = name; }),
    }),
  'select-pot': ({ id }) => {
    state.potId = id;
    render();
  },
  'add-pot': () => potForm(null),
  'edit-pot': ({ id }) => potForm(id),
  'move-pot': ({ id, dir }) => moveWithin('pots', id, Number(dir)),
  'add-journal': () => journalForm(null),
  'edit-journal': ({ id }) => journalForm(id),
  'add-plan': () => planForm(null),
  'edit-plan': ({ id }) => planForm(id),
  'pay-plan': ({ id }) => payPlanForm(id),
  'suggest-deposits': () => {
    const pot = find('pots', state.potId);
    if (!pot.monthlyDeposit) {
      showMessage('Keine Einzahlung', ['Dieser Topf hat keine monatliche Einzahlung. Trage sie unter «Topf ändern» ein.']);
      return;
    }
    openForm({
      title: 'Einzahlungen vorschlagen',
      intro: `Trägt ab dem laufenden Monat je Monat ${formatAmount(pot.monthlyDeposit)} in die Vorausplanung ein. Monate, in denen die Einzahlung schon geplant oder gebucht ist, bleiben unberührt.`,
      submitLabel: 'Eintragen',
      fields: [{ name: 'count', label: 'Wie viele Monate voraus', type: 'number', value: 12, required: true }],
      onSubmit: ({ count }) => {
        const months = Math.min(120, Math.max(1, Number.parseInt(count, 10) || 0));
        const proposals = suggestDeposits(state.doc, pot.id, today().slice(0, 7), months);
        if (!proposals.length) return 'In diesen Monaten ist die Einzahlung überall schon geplant oder gebucht.';
        change((doc) => { for (const proposal of proposals) doc.plan.push({ id: newId(), ...proposal }); });
        return null;
      },
    });
  },
  'add-wish': () => wishForm(null),
  'edit-wish': ({ id }) => wishForm(id),
  'move-wish': ({ id, dir }) => moveWithin('wishes', id, Number(dir), samePot),
  'view-attachment': ({ entry, sha }) => viewAttachment(entry, sha),
  'csv-budget': () => download(budgetCsv(state.doc), `${defaultFileName().replace(EXTENSION, '')}-budgetposten.csv`, 'text/csv;charset=utf-8'),
  'csv-journal': ({ id }) => {
    const pot = find('pots', id);
    const slug = pot.name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    download(journalCsv(state.doc, id), `journal-${slug || 'topf'}.csv`, 'text/csv;charset=utf-8');
  },
  print() {
    updatePageStyle();
    window.print();
  },
};

document.addEventListener('click', (event) => {
  const element = event.target.closest('[data-action]');
  if (!element || element.disabled) return;
  Promise.resolve(actions[element.dataset.action]?.(element.dataset)).catch((error) => {
    console.error(error);
    showMessage('Fehler', [String(error.message ?? error)]);
  });
});

// Controls of the report.
document.addEventListener('change', (event) => {
  const { id } = event.target;
  if (id === 'report-scope') state.report.scope = event.target.value;
  else if (id === 'report-break') state.report.pageBreak = event.target.checked;
  else if (id === 'report-date' && /^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) state.report.date = event.target.value;
  else return;
  render();
});

function applyTheme(theme) {
  settings.set('theme', theme);
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  $('#theme-button').textContent = { auto: 'Darstellung: automatisch', light: 'Darstellung: hell', dark: 'Darstellung: dunkel' }[theme];
}

// ---------------------------------------------------------------- start

applyTheme(['light', 'dark'].includes(settings.get('theme')) ? settings.get('theme') : 'auto');
if (['budget', 'pots', 'report'].includes(settings.get('view'))) state.view = settings.get('view');
$('#version').textContent = `Version ${VERSION}.`;

// "#beispiel" opens the invented example right away, "#beispiel-bericht" its report (for showing and for print tests).
if (location.hash.startsWith('#beispiel')) {
  if (location.hash === '#beispiel-bericht') state.view = 'report';
  else if (location.hash === '#beispiel-toepfe') state.view = 'pots';
  buildExample(sha256Hex).then((example) => {
    setDocument({ ...example });
    document.documentElement.dataset.ready = 'true';
  });
} else {
  render();
  document.documentElement.dataset.ready = 'true';
}
