import { bookDue, changeSeries, forecastDocument, horizon, occurrences, seriesToday } from './core/series.js?v=0.10.0';
import { documents, isInventory, isPotFileRow, setPotFiles, splitNote, bookingNote } from './core/documents.js?v=0.10.0';
import { annex } from './core/annex.js?v=0.10.0';
import { statement, period, family, owner, rootOf, copyAsPlan } from './core/statements.js?v=0.10.0';
import { verifiedBlob } from './core/file-revision.js?v=0.10.0';
import { canOpen, openAttachment } from './core/attachment.js?v=0.10.0';
import { ORIGIN, confirmMac } from './core/passkeys.js?v=0.10.0';
// The working surface. All arithmetic and the file format live in js/core/ (no DOM there).
// The local edition stores settings and optional drafts. The authenticated browser workspace persists verified project files.

import { RHYTHMS, RHYTHM_LABELS, groupNames, summarize } from './core/budget.js?v=0.10.0';
import { CassetteError, EXTENSION, LEGACY_EXTENSIONS, readCassette, sha256Hex, writeCassette } from './core/cassette.js?v=0.10.0';
import { budgetCsv, journalCsv } from './core/csv.js?v=0.10.0';
import { datesToText, parseDates } from './core/dates.js?v=0.10.0';
import { createDraftStore, idbBackend, makeDraft, openDraft } from './core/draft.js?v=0.10.0';
import { buildExample } from './core/example.js?v=0.10.0';
import { ATTACHMENT_TABLES, referencedAttachments, canonical, emptyDoc, newId } from './core/model.js?v=0.10.0';
import { formatAmount, parseAmount, toInput } from './core/money.js?v=0.10.0';
import {
  DEPOSIT_AREA, RECONCILE_AREA, areaOverview, balanceAt, forecastRows, formatDate, journalFromPlan, journalRows, lastReconciliation,
  monthLabel, potBalance, reconcile, yearOverview,
} from './core/pots.js?v=0.10.0';
import { TEXT_KINDS, esc, goalText, discussion, textBlock } from './core/report.js?v=0.10.0';
import { openHousehold, importHousehold } from './core/household.js?v=0.10.0';
import { nativeBackend, nativeExport } from './core/native-store.js?v=0.10.0';
import { checkedCassette, createCloud, createSyncStore, exchangeCassette, pendingCassette, remoteCassette } from './core/sync.js?v=0.10.0';
import { VERSION, VERSION_LABEL } from './core/version.js?v=0.10.0';

const PICKER_TYPES = [{ description: 'Budgetkassette', accept: { 'application/x-budget': [EXTENSION, ...LEGACY_EXTENSIONS] } }];
const SAVE_TYPES = [{ description: 'Budgetkassette', accept: { 'application/x-budget': [EXTENSION] } }];


const $ = (selector, root = document) => root.querySelector(selector);

const state = {
  doc: null,
  attachments: new Map(),
  fileName: null,
  handle: null,
  dirty: false,
  dirtySince: null,
  problems: [],
  drafts: [],
  draftSavedAt: null,
  draftError: null,
  view: 'budget',
  potId: null,
  areaFilter: null,
  report: { mode:'none', short:true, from:'', until:'', settings:{}, scope: 'all', pageBreak: true, date: today() },
};

function today(now = new Date()) {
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
function openForm({ title, fields, submitLabel = 'Übernehmen', onSubmit, onDelete, alternateSubmit, deleteLabel = 'Löschen', intro = '', extras = [] }) {
  const control = (field) => {
    const id = `f-${field.name}`;
    const required = field.required ? ' required' : '';
    const value = esc(field.value ?? '');
    switch (field.type) {
      case 'select':
        return `<select id="${id}" name="${field.name}">${field.options.map((option) => `<option value="${esc(option.value)}"${option.value === field.value ? ' selected' : ''}>${esc(option.label)}</option>`).join('')}</select>`;
      case 'textarea':
        return `<textarea id="${id}" name="${field.name}" rows="${field.rows ?? 2}">${value}</textarea>`;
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
    field.type === 'library'
      ? `<details class="library"><summary>Vorhandene Belege (${field.options.length})</summary>
        <input type="search" placeholder="Dateiname oder Herkunft" aria-label="Belege suchen"><div>
        ${field.options.map(({file,label}) => `<label class="field check"><input type="checkbox" name="library" value="${esc(file.sha256)}"><span>${esc(label)}</span></label>`).join('')}</div></details>`
      : field.type === 'checkbox'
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
        ${alternateSubmit ? `<button type="submit" value="pay">${esc(alternateSubmit)}</button>` : ''}
      </div>
    </form>`);

  const form = $('form', dialog);
  const openedDoc = state.doc;
  const search = form.querySelector('.library input[type=search]');
  search?.addEventListener('keydown', event => {
    if (event.key === 'Enter') event.preventDefault();
  });
  search?.addEventListener('input', ({target}) => {
    for (const label of target.parentElement.querySelectorAll('label')) {
      label.style.display = label.textContent.toLowerCase().includes(target.value.toLowerCase()) ? '' : 'none';
    }
  });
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
      if (field.type === 'library') {
        const selected = new Set(new FormData(form).getAll('library'));
        values.library = field.options.filter(o => selected.has(o.file.sha256)).map(o => o.file);
      } else if (field.type === 'checkbox') values[field.name] = element.checked;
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
        if (field.type === 'date' && (field.required || values[field.name]) && !/^\d{4}-\d{2}-\d{2}$/.test(values[field.name])) return fail(`«${field.label}»: Bitte ein Datum wählen.`, field.name);
      }
    }
    if (openedDoc !== state.doc) return fail('Daten aktualisiert. Bitte Eintrag erneut öffnen.');
    if (form.dataset.saving) return;
    form.dataset.saving = 'true';
    let message;
    try { message = await onSubmit(values, event.submitter?.value); }
    catch (error) { message = error.message || 'Speichern fehlgeschlagen.'; }
    finally { delete form.dataset.saving; }
    if (!form.isConnected) return;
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
  if (!state.dirty) state.dirtySince = new Date().toISOString();
  state.dirty = true;
  render();
  if (web || nativeBridge && (state.syncRecord || !nativeBridge.workingPath)) {
    void saveWorking();
  } else scheduleDraft();
}

function setDocument({ doc, attachments, fileName = null, handle = null, problems = [], dirty = false, dirtySince = null }) {
  archiveOpen=false;
  detailId=null;
  state.report.settings={};
  state.report.mode='none';
  const previous = state.doc;
  workingError = null;
  Object.assign(state, {
    doc, attachments, fileName, handle, problems, dirty, syncRecord: null, potId: doc.pots[0]?.id ?? null, areaFilter: null,
    dirtySince: dirty ? dirtySince ?? new Date().toISOString() : null, draftSavedAt: null, draftError: null,
  });
  state.report.scope = 'all';
  // What was open is given up (the user said so in mayDiscard), so its draft goes with it.
  if (previous && !(dirty && previous.id === doc.id)) removeDraft(previous.id);
  render();
}

async function mayDiscard() {
  if (!state.dirty) return true;
  return confirmDialog('Ungespeicherte Änderungen', 'Die Änderungen sind noch nicht gespeichert und gehen sonst verloren.', 'Verwerfen', { danger: true });
}

// "Speichern unter" proposes the current extension, also for a file opened with the old one.
function proposedFileName() {
  const name = state.fileName ?? defaultFileName();
  const legacy = LEGACY_EXTENSIONS.find((extension) => name.endsWith(extension));
  return legacy ? `${name.slice(0, -legacy.length)}${EXTENSION}` : name;
}

function defaultFileName() {
  const slug = state.doc.title
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'budget'}${EXTENSION}`;
}

// ---------------------------------------------------------------- draft

// Optional: while something is unsaved, the cassette is kept in IndexedDB (see core/draft.js). Off unless switched on.
const draftStore = createDraftStore(idbBackend());
const draftEnabled = () => !web && settings.get('draft') === 'on';
let draftTimer = null;
let draftQueue = Promise.resolve();
/** Drafts are written one after the other, so that a removal never overtakes a save. */
const queueDraft = (job) => (draftQueue = draftQueue.then(job).catch((error) => console.error(error)));

/** After a change: write the draft once the changes have paused for a moment. */
function scheduleDraft() {
  if (!draftEnabled()) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(flushDraft, 1500);
}

function flushDraft() {
  clearTimeout(draftTimer);
  if (!draftEnabled() || !state.doc || !state.dirty) return draftQueue;
  return queueDraft(async () => {
    const { doc, attachments, fileName, dirtySince } = state;
    if (!doc || !state.dirty) return;
    try {
      const record = await makeDraft(doc, attachments, { fileName, dirtySince });
      // Saved or replaced while the draft was being made: it is no longer needed.
      if (!state.dirty || state.doc?.id !== record.id) return;
      await draftStore.save(record);
      state.draftSavedAt = new Date().toISOString();
      state.draftError = null;
    } catch (error) {
      state.draftError = `Der Entwurf liess sich nicht sichern: ${error.message ?? error}`;
    }
    updateChip();
  });
}

function removeDraft(id) {
  clearTimeout(draftTimer);
  state.draftSavedAt = null;
  if (draftEnabled()) queueDraft(() => draftStore.remove(id));
}

async function loadDrafts() {
  try {
    state.drafts = draftEnabled() ? await draftStore.list() : [];
  } catch {
    state.drafts = [];
  }
}

// A hidden tab can be discarded, so the draft is written now and not after the pause.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushDraft();
});
window.addEventListener('pagehide', () => flushDraft());

async function draftsDialog() {
  await loadDrafts();
  const on = draftEnabled();
  openDialog(`<h2>Entwurf sichern</h2>
    <div class="dialog-text">
      <p>Ist der Entwurf an, hält die App die Kassette in diesem Browser bereit, solange etwas ungespeichert ist. Lädst du die Seite
         neu, stürzt der Browser ab oder verwirft er den Tab, kannst du die Arbeit beim nächsten Start wiederherstellen. Sobald du
         speicherst, ist der Entwurf gelöscht. Nichts wird gesendet.</p>
      <p>Grenzen:</p>
      <ul>
        <li>Der Entwurf ist nicht verschlüsselt. Er liegt unter «${esc(location.host)}», und jede andere Seite unter dieser Adresse könnte ihn lesen.</li>
        <li>Safari löscht den Speicher einer Seite nach meiner Kenntnis, wenn man sie sieben Tage nicht besucht. Der Entwurf ersetzt das Speichern nicht.</li>
        <li>Ausschalten löscht alle Entwürfe. Ein wiederhergestellter Entwurf ist nicht mit der Datei verbunden: «Speichern» fragt nach dem Ort.</li>
      </ul>
      ${state.drafts.length ? `<div class="drafts"><h3>Entwürfe in diesem Browser</h3>${draftList()}</div>` : on ? '<p class="muted">Im Moment liegt kein Entwurf vor.</p>' : ''}
    </div>
    <div class="dialog-buttons"><button type="button" data-action="close-dialog">Schliessen</button>
      <button type="button" id="draft-switch" data-action="draft-switch" class="${on ? 'danger' : 'primary'}">${on ? 'Ausschalten und Entwürfe löschen' : 'Einschalten'}</button></div>`, { wide: true });
}

// ---------------------------------------------------------------- open and save

function download(content, name, type) {
  if (globalThis.budgetNative) {
    new Blob([content], { type }).arrayBuffer().then(buffer => nativeExport(globalThis.budgetNative, new Uint8Array(buffer), name))
      .catch(error => showMessage('Nicht exportiert', [error.message]));
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function loadFile(file, handle = null) {
  if (web) {
    if (!syncStore) return;
    try { await importWeb(new Uint8Array(await file.arrayBuffer())); }
    catch (error) { showMessage('Import nicht möglich', [error.message]); }
    return;
  }
  try {
    const { doc, attachments, problems } = await readCassette(new Uint8Array(await file.arrayBuffer()));
    setDocument({ doc, attachments, fileName: file.name, handle, problems });
  } catch (error) {
    if (error instanceof CassetteError) showMessage('Nicht geöffnet', [`${file.name}: ${error.message}`], error.details.slice(0, 20));
    else throw error;
  }
}

async function openFile() {
  if (web && (!syncStore || state.dirty || state.syncRecord?.operation)) {
    return showMessage('Import noch nicht möglich', ['Bitte zuerst anmelden und ausstehende Änderungen abgleichen.']);
  }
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
  if (web && !saveAs) return saveWorking();
  if (nativeBridge && !saveAs) {
    if (!state.syncRecord && nativeBridge.workingPath) return save(true);
    return saveWorking();
  }

  const source = state.doc;
  let bytes;
  try {
    bytes = await writeCassette(canonical(source), await completeAttachments(source, new Map(state.attachments)));
    if (nativeBridge) {
      const result = await nativeExport(nativeBridge, bytes, proposedFileName());
      if (result.done && state.doc === source && !state.syncRecord) {
        state.dirty = false;
        state.dirtySince = null;
        workingError = null;
        render();
      }
      return;
    }
  } catch (error) {
    showMessage('Nicht gespeichert', [error.message], error.details?.slice(0, 20) ?? []);
    return;
  }
  if (state.syncRecord) {
    download(bytes, proposedFileName(), 'application/octet-stream');
    return;
  }
  const done = (name) => {
    state.fileName = name;
    state.dirty = false;
    state.dirtySince = null;
    state.problems = [];
    removeDraft(state.doc.id);
    render();
  };
  try {
    if (window.showSaveFilePicker) {
      if (saveAs || !state.handle) {
        state.handle = await window.showSaveFilePicker({ suggestedName: proposedFileName(), types: SAVE_TYPES });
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
        fields: [{ name: 'name', label: 'Dateiname', type: 'text', value: proposedFileName(), required: true }],
        onSubmit: ({ name }) => {
          const fileName = [EXTENSION, ...LEGACY_EXTENSIONS].some((extension) => name.endsWith(extension)) ? name : `${name}${EXTENSION}`;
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
  if (web) {
    if (syncStore && !dialog.open && !state.dirty && !state.syncRecord?.operation) {
      const file = event.dataTransfer.files[0];
      if (file && await confirmDialog('Haushalt importieren', 'Diese Datei wird nach der Prüfung im gemeinsamen Haushalt gespeichert.', 'Importieren')) await loadFile(file);
    }
    return;
  }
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
const datesLine = (entry) => (entry.dates?.length ? `<small>${esc(datesToText(entry.dates).split('\n').join(' · '))}</small>` : '');
const attachmentLinks = (table, entry) =>
  (entry.attachments ?? [])
    .map(({ name, ext, sha256 }) => {
      const attrs = `type="button" class="link" data-table="${table}" data-entry="${entry.id}" data-sha="${sha256}"`;
      const label = esc(name || 'Beleg');
      const title = nativeBridge ? 'Kopie mit der Standard-App öffnen' : 'In neuem Tab öffnen';
      return `<small><button ${attrs} data-action="view-attachment" title="${canOpen(ext) ? title : 'Herunterladen'}">Beleg: ${label}</button>${canOpen(ext)
        ? ` <button ${attrs} data-action="download-attachment" aria-label="${label} herunterladen" title="Herunterladen">↓</button>` : ''}</small>`;
    })
    .join('');
function notes(potId, group=null) {
  const entries = state.doc.texts.filter(t => t.pot === potId && !t.funding &&
    !isInventory(t) && !isPotFileRow(t) && (owner(state.doc,t) ?? null) === group);
  if (!entries.length && potId) return '';
  return `<details${potId && !group ? ' class="block"' : ''}><summary>Notizen (${entries.length})</summary>
    ${entries.map(t => `<details><summary>${esc(t.title || t.kind)}</summary>
      ${textBlock(t)}${attachmentLinks('texts',t)}
      <button data-action="edit-text" data-id="${t.id}">Notiz bearbeiten</button></details>`).join('')}
    <button data-action="add-text" data-pot="${potId}">+ Notiz</button></details>`;
}

function fileLink({table,row,file}) {
  return attachmentLinks(table,{id:row.id, attachments:[file]});
}

function archiveView() {
  const originals = documents(state.doc).filter(d => d.originals.length);
  if (!originals.length) return '';
  const section = (title, files) => `<details><summary>${title} (${files.length})</summary>
    ${files.map(d => d.originals.map(ref => `<p><small>${esc(ref.row.source)}</small>
      ${fileLink(ref)}</p>`).join('')).join('')}</details>`;
  return `<section class="block"><h2>Originalarchiv · gesamter Haushalt</h2>
    <p class="muted">Zum Zuordnen den gewünschten Eintrag bearbeiten und «Vorhandene Belege» öffnen.</p>
    ${section('Nicht zugeordnete Dokumente', originals.filter(d => !d.uses.length))}
    ${section('Zugeordnete Originale', originals.filter(d => d.uses.length))}</section>`;
}

function potReceipts(pot) {
  const refs = documents(state.doc).map(d => d.uses.filter(u => u.row.pot === pot)).filter(r => r.length);
  return refs.length ? `<details class="block"><summary>Belege im Topf (${refs.length})</summary>
    ${refs.map(uses => `<p>${fileLink(uses[0])}<small>${esc(uses.map(({row}) =>
      [row.date || row.month, row.what || row.title].filter(Boolean).join(' · ')).join(', '))}</small></p>`).join('')}
    </details>` : '';
}

const lead = (label, value) => {
  const isAmount = typeof value === 'number';
  return `<div class="lead"><span>${esc(label)}</span><i></i><b${isAmount && value < 0 ? ' class="neg"' : ''}>${isAmount ? formatAmount(value) : esc(value)}</b></div>`;
};
function startView() {
  if (web) {
    if (location.origin !== ORIGIN) return `<section class="start"><h1>Finanzwerkstatt</h1>
      <a href="${ORIGIN}/">Zur Anmeldung auf finanzen.kurmann.swiss</a></section>`;
    if (macRequest) return `<section class="start"><h1>Mac-App verbinden</h1>
      <p>Bestätige nur, wenn du die Anmeldung gerade selbst in der Finanzwerkstatt auf diesem Mac gestartet hast.</p>
      <button class="primary" data-action="mac-confirm">Mit Passkey bestätigen</button></section>`;
    if (opening) return '<div class="start" role="status">Haushalt wird geladen …</div>';
    if (!syncStore) return `<section class="start">
      <h1>Finanzwerkstatt</h1><p>Öffne den gemeinsamen Haushalt mit deinem persönlichen Passkey.</p>
      ${accessError ? `<p role="alert">${esc(accessError)}</p>` : ''}
      <div class="buttons"><button class="primary" data-action="sync-login">Mit Passkey anmelden</button>
      <button data-action="enroll">Ersten Passkey einrichten</button>
      ${cloud.signedIn() ? '<button data-action="web-retry">Erneut verbinden</button><button data-action="sync-logout">Abmelden</button>' : ''}</div></section>`;
    return `<section class="start"><h1>Gemeinsamen Haushalt einrichten</h1>
      <p>Ein neues Budget oder eine importierte Datei wird direkt für alle Mitglieder gespeichert.</p>
      <div class="buttons"><button class="primary" data-action="web-create">Haushalt anlegen</button>
      <button data-action="open">Kassette importieren …</button></div></section>`;
  }
  return `<div class="start">
    <h1>Budget</h1>
    <p>Ein Haushaltsbudget mit Einnahmen und Budgetposten, dazu Töpfe mit Journal, Vorausplanung und Wunschliste.</p>
    <p>${nativeBridge ? 'Die Mac-App speichert eine vollständige Haushaltskassette als lokalen BagIt-Ordner. Du kannst alle Einträge ohne KI erfassen und als ZIP weitergeben.'
      : cloud ? 'Die Arbeitsfassung bleibt in diesem Browser gespeichert. Nach der Anmeldung kannst du die ausdrücklich freigegebene Haushaltskassette abgleichen und vollständig exportieren.'
        : 'Öffne eine Budgetkassette, arbeite darin und speichere sie wieder. Optional hält dieser Browser einen Entwurf bereit.'}</p>
    <div class="buttons">
      <button type="button" class="primary" data-action="open">Kassette öffnen</button>
      <button type="button" data-action="new">Neues Budget</button>
      <button type="button" data-action="example">Beispiel laden</button>
    </div>
    <div class="drop">Oder eine Datei auf «${EXTENSION}» hierher ziehen.</div>
    ${state.drafts.length ? `<div class="drafts"><h2>Ungespeicherte Entwürfe</h2><p>Bei der letzten Sitzung war noch etwas ungespeichert. Der Entwurf liegt in diesem Browser.</p>${draftList()}</div>` : ''}
  </div>`;
}

/** Where the browser cannot write back into the file, say what "Speichern" does, as long as something is unsaved. */
function saveNotice() {
  if (web) return workingError ? `<p role="alert">${esc(workingError)} <button data-action="save">Erneut versuchen</button> <button data-action="save-as">Kopie exportieren</button></p>` : '';
  if (nativeBridge) {
    if (workingError) return `<p class="notice">${esc(workingError)} <button data-action="save">Erneut versuchen</button> <button data-action="save-as">Kassette exportieren…</button></p>`;
    if (state.syncRecord) return '';
    return nativeBridge.workingPath
      ? '<p class="notice">Separate Vorschau. Änderungen nur über das Menü als Kassette exportieren. <button data-action="sync-open">Zum Haushalt</button></p>'
      : '<p class="notice">Die erste Änderung übernimmt diese Kassette in den Arbeitsordner. <button data-action="save">Jetzt übernehmen</button></p>';
  }
  if (!state.dirty || window.showSaveFilePicker) return '';
  if (nativeBridge || state.syncRecord) return `<p class="notice no-print">Ungespeichert. «Speichern» sichert die Änderungen ${nativeBridge ? 'im lokalen BagIt-Arbeitsordner' : 'in diesem Browser'}.</p>`;
  return `<p class="notice no-print">Ungespeichert. Dieser Browser kann nicht in die Datei zurückschreiben: «Speichern» (Cmd-S) lädt eine
    neue Kopie herunter. Lege sie an den Platz der alten und ersetze sie.</p>`;
}

function draftList() {
  return state.drafts
    .map((draft) => `<div class="draft-row"><span>«${esc(draft.title)}»${draft.fileName ? ` (${esc(draft.fileName)})` : ''}, ungespeichert seit ${dayAndClock(draft.dirtySince)}</span>
      <span class="buttons"><button type="button" class="small primary" data-action="restore-draft" data-id="${esc(draft.id)}">Wiederherstellen</button>
      <button type="button" class="small danger" data-action="delete-draft" data-id="${esc(draft.id)}">Verwerfen</button></span></div>`)
    .join('');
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
    .map((entry) => `<tr tabindex="0" aria-haspopup="dialog" title="Details öffnen" data-action="edit-income" data-id="${entry.id}"><td class="what">${esc(entry.name)}${entered(entry)}</td>${amount(entry.values.month)}${amount(entry.values.year)}</tr>`)
    .join('');
  const itemRows = summary.groups
    .map(
      (group) =>
        `<tr class="group" tabindex="0" aria-haspopup="dialog" title="Details öffnen" data-action="rename-group" data-id="${esc(group.name)}"><td colspan="4" class="span">${esc(group.name)}</td></tr>` +
        group.items
          .map((entry) => `<tr tabindex="0" aria-haspopup="dialog" title="Details öffnen" data-action="edit-item" data-id="${entry.id}"><td class="what">${esc(entry.name)}${entered(entry)}</td>${week(entry.values.week)}${amount(entry.values.month)}${amount(entry.values.year)}</tr>`)
          .join('') +
        `<tr class="subtotal"><td>Zwischentotal ${esc(group.name)}</td>${week(group.total.week)}${amount(group.total.month)}${amount(group.total.year)}</tr>`,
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
      <p class="muted"><small>Das Budget ist eine Planung, keine Buchhaltung: Es führt nicht alle Ein- und Ausgaben nach. Nachgeführt werden nur die Töpfe.</small></p>
      ${notes('')}
    </section>
    <section class="block">
      <div class="block-head"><h2>Einnahmen</h2><div class="buttons"><button type="button" data-action="add-income">+ Einnahme</button></div></div>
      ${summary.income.length
        ? `<div class="table-wrap"><table><thead><tr><th>Einnahme</th><th class="num">Monat</th><th class="num">Jahr</th></tr></thead>
           <tbody>${incomeRows}<tr class="total"><td>Total Einnahmen</td>${amount(summary.incomeTotal.month)}${amount(summary.incomeTotal.year)}</tr></tbody></table></div>`
        : '<p class="empty">Noch keine Einnahmen. Etwa der Nettolohn pro Monat und der 13. Monatslohn pro Jahr.</p>'}
    </section>
    <section class="block">
      <div class="block-head"><h2>Budgetposten</h2><div class="buttons">
        <button type="button" data-action="add-item">+ Posten</button>
        <button type="button" data-action="csv-budget">CSV</button></div></div>
      ${summary.groups.length
        ? `<div class="table-wrap"><table><thead><tr><th>Posten</th><th class="num week">Woche</th><th class="num">Monat</th><th class="num">Jahr</th></tr></thead>
           <tbody>${itemRows}
           <tr class="total"><td>Total Budget</td>${week(summary.budgetTotal.week)}${amount(summary.budgetTotal.month)}${amount(summary.budgetTotal.year)}</tr>
           <tr class="subtotal"><td>Nicht verplant</td>${week(summary.unplanned.week)}${amount(summary.unplanned.month)}${amount(summary.unplanned.year)}</tr>
           </tbody></table></div>
           <p class="muted"><small>Umgerechnet wird über das Jahr: Woche mal 52, Monat mal 12; jede Zeile ist auf den Rappen gerundet. Zwischentotale und Totale sind die Summe der gerundeten Zeilen, nur die Jahresspalte ist genau.</small></p>`
        : '<p class="empty">Noch keine Budgetposten.</p>'}
    </section>`;
}

let detailId=null;
function groupChoices(pot,skip=new Set()){
  return state.doc.texts.filter(t=>t.funding && t.pot===pot && !skip.has(t.id))
    .map(t=>({value:t.id,label:t.title}));
}
function groupField(entry){
  return {name:'assignment',label:'Abrechnung',type:'select',
    value:entry.id?entry.statement:detailId,
    options:[{value:'',label:'Direkt im Topf'},...groupChoices(entry.pot)]};
}
function statementTile(g){
  return `<button class="case-row" data-action="open-case" data-id="${g.id}">
    <span>${esc(g.title)}<small>${g.closed?'Abgeschlossen':'In Arbeit'}${g.planned?' · Geplant CHF '+formatAmount(g.planned):''}</small></span>
    <span>CHF ${formatAmount(g.cost)} ›</span></button>`;
}
function caseDetail(pot,item,summaries){
  const doc=state.doc, g=statement(doc,item);
  const data=period(doc,'statement/'+item.id);
  const children=summaries.filter(s=>s.parent===g.id);
  const areas=new Map();
  for(const r of data.journal) areas.set(r.area||'Übriges',(areas.get(r.area||'Übriges')??0)+r.out-r.in);
  function rows(key,label){
    const direct=data[key].filter(r=>r.statement===item.id);
    return `<details class="block" ${direct.length<8?'open':''}><summary>${label} (${direct.length})</summary>
      ${direct.map(r=>`<button class="case-row" data-action="edit-${key}" data-id="${r.id}">
        <span>${esc(r.what)}<small>${key==='journal'?formatDate(r.date):monthLabel(r.month)} · ${esc(r.area||'')}</small>${noteLine(r.note)}</span>
        <span>${formatAmount(r.out-r.in)}</span></button>${attachmentLinks(key,r)}`).join('')}</details>`;
  }
  return `<section class="block">
    <div class="buttons"><button data-action="open-case">‹ ${esc(pot.name)}</button>
    ${item.statement?`<button data-action="open-case" data-id="${item.statement}">‹ ${esc(find('texts',item.statement).title)}</button>`:''}
    <button data-action="case-report" data-id="${g.id}">Drucken / PDF</button></div>
    <div class="block-head"><h2>${esc(g.title)} <small>${g.closed?'Abgeschlossen':'In Arbeit'}</small></h2>
    <button data-action="statement" data-id="${g.id}">Bearbeiten</button></div>
    <div class="leads">${[...areas].map(([name,total])=>lead(name,total)).join('')}
    ${lead('Gebucht netto inkl. Unterabrechnungen',g.cost)}${lead('Geplant netto',g.planned)}</div>
    <details open><summary>Finanzierung</summary><div class="leads">
    ${lead('Eigene Sparmittel',g.saved)}${lead('Vorschuss',g.advanced)}
    ${lead('Noch zurückzuführen',g.outstanding??'ungeklärt')}${g.target!==null?lead('Zielbetrag',g.target):''}</div></details>
    ${item.text?`<p>${esc(item.text)}</p>`:''}${attachmentLinks('texts',item)}
    <div class="buttons"><button data-action="add-journal">+ Buchung</button><button data-action="add-plan">+ Planung</button>
    <button data-action="sub-case" data-id="${item.id}">+ Unterabrechnung</button>
    <button data-action="copy-case" data-id="${item.id}">Als Planung kopieren</button></div>
    ${notes(pot.id,item.id)}
    ${children.map(statementTile).join('')}</section>
    ${rows('journal','Einzelbuchungen')}${rows('plan','Planungen')}
    <details class="block"><summary>Belege inkl. Unterabrechnungen (${data.files.length})</summary>
    ${data.files.map(f=>{
      for(const table of ['journal','plan','texts']){
        const row=data[table].find(r=>r.attachments?.some(a=>a.sha256===f.sha256));
        if(row) return attachmentLinks(table,{attachments:[f],id:row.id});
      }
    }).join('')}</details>`;
}

function copyForm(id){
  const doc=state.doc, data=period(doc,'statement/'+id);
  const items=['journal','plan'].flatMap(key=>data[key].filter(r=>!r.deposit && !r.in && r.out>0)
    .map(r=>({key:key+'/'+r.id,row:r})));
  if(!items.length) return showMessage('Keine Ausgaben',['Es gibt keine Ausgaben zum Kopieren.']);
  const areas=[...new Set(items.map(i=>i.row.area||'Übriges'))];
  openForm({title:'Als Planung kopieren',submitLabel:'Offene Planung anlegen',
    intro:'Wähle ganze Bereiche oder einzelne Ausgaben. Die Kopie übernimmt Unterabrechnungen. Zahlungen, Belege, Einnahmen und Finanzierung bleiben beim Original.',
    fields:[{name:'title',type:'text',label:'Neue Abrechnung',value:find('texts',id).title+' – Kopie',required:true},
      {name:'month',type:'month',label:'Planungsmonat',value:today().slice(0,7),required:true},
      {name:'chooseAll',type:'checkbox',label:'Alle Ausgaben auswählen',value:true},
      ...areas.flatMap((area,i)=>[{name:'area'+i,type:'checkbox',label:'Alle · '+area,value:true},
        ...items.filter(({row})=>(row.area||'Übriges')===area).map(({key,row})=>({name:key,type:'checkbox',value:true,
          label:(row.date||row.month)+' · '+row.what+' · '+formatAmount(row.out)}))])],
    onSubmit:v=>{
      if(doc!==state.doc) return 'Daten geändert. Bitte erneut öffnen.';
      const keys=items.map(i=>i.key).filter(k=>v[k]);
      if(!keys.length) return 'Mindestens eine Ausgabe auswählen.';
      change(d=>{detailId=copyAsPlan(d,id,v.title,v.month,keys,newId);});
    }});
  const all=document.querySelector('input[name="chooseAll"]');
  const amountLabel=document.createElement('strong');
  all.closest('label').after(amountLabel);
  function updateSelection(){
    const selected=items.filter(i=>all.form.elements[i.key].checked);
    all.checked=selected.length===items.length;
    all.indeterminate=!all.checked && selected.length>0;
    amountLabel.textContent=selected.length+' Ausgaben · CHF '+formatAmount(selected.reduce((n,i)=>n+i.row.out,0));
  }
  all.onchange=()=>{
    for(const box of all.form.querySelectorAll('input[type=checkbox]')){
      box.checked=all.checked;
      box.indeterminate=false;
    }
  };
  all.form.addEventListener('change',updateSelection);
  updateSelection();
  areas.forEach((area,i)=>{
    const el=document.querySelector('input[name="area'+i+'"]');
    const checks=items.filter(({row})=>(row.area||'Übriges')===area).map(({key})=>el.form.elements[key]);
    el.onchange=()=>checks.forEach(c=>{c.checked=el.checked;});
    for(const c of checks) c.onchange=()=>{
      el.checked=checks.every(x=>x.checked);
      el.indeterminate=!el.checked && checks.some(x=>x.checked);
    };
  });
}
function statementForm(id,pot,parent=null,seed=null) {
  const item = find('texts',id) ?? {pot,kind:'note',title:seed?.what??'',text:'',source:''};
  const f = item.funding ?? {};
  const original=state.doc;
  const candidates=[];
  for(const table of ['journal','plan','texts']) for(const row of original[table]){
    if(row.pot!==item.pot || row.funding || isInventory(row) || isPotFileRow(row) || row.deposit) continue;
    const link=table==='texts'?owner(original,row):row.statement;
    if(!link || link===id || (parent||item.statement) && link===(parent||item.statement))
      candidates.push({table,row,link,name:table+'_'+row.id});
  }
  openForm({
    title:'Abrechnung', fields:[
      {name:'parent',label:'Übergeordnete Abrechnung',type:'select',value:item.statement??parent,
        options:[{value:'',label:'Direkt im Topf'},...groupChoices(item.pot,id?family(original,id):new Set())]},
      {name:'title',label:'Vorhaben',type:'text',value:item.title,required:true},
      {name:'text',label:'Notiz',type:'textarea',value:item.text},
      ...[['target','Zielbetrag (leer für tatsächliche Kosten)'],['saved','Eigene Sparmittel'],['advanced','Vorschuss aus der Reserve'],['returned','Bestätigt zurückgeführt (leer falls ungeklärt)']]
        .map(([name,label])=>({name,label,type:'amount',value:f[name]??null,nullable:true})),
      {name:'closed',type:'checkbox',label:'Vorhaben abgeschlossen',value:f.closed},
      {name:'hidden',type:'checkbox',label:'Aus Übersicht ausblenden, im Journal behalten',value:f.hidden},
      ...attachmentFields(item),
      ...candidates.map(({row:r,name,link,table})=>({name,type:'checkbox',value:r===seed||!!id&&link===id,
        label:table==='texts'?'Dokument · '+r.title:(r.date?formatDate(r.date):monthLabel(r.month))+' · '+r.what+' · '+formatAmount(r.out-r.in)}))
    ],
    onSubmit:async values=>{
      const {title,text,target,closed,hidden,returned}=values;
      const advanced=values.advanced??0, saved=values.saved??0;
      if (returned>advanced) return 'Rückführung übersteigt Vorschuss.';
      const attachments=await collectAttachments(item,values);
      if(state.doc!==original) return 'Daten wurden aktualisiert. Bitte Abrechnung erneut öffnen.';
      const key=id||newId();
      change(doc=>{
        const record={...item,id:key,title,text,attachments,funding:{target,saved,advanced,returned,closed,hidden}};
        if(values.parent) record.statement=values.parent;
        else delete record.statement;
        if(id) doc.texts[doc.texts.findIndex(t=>t.id===id)]=record;
        else doc.texts.push(record);
        for(const {row,name,link,table} of candidates) {
          if(values[name]) row.statement=key;
          else if(link && link===key) {
            if(table==='texts') row.statement=null;
            else delete row.statement;
          }
        }
        detailId=key;
      });
    },
    deleteLabel:'Gruppierung aufheben',
    onDelete:id?()=>change(doc=>{
      const former=statement(doc,doc.texts.find(t=>t.id===id));
      for(const row of [...doc.journal,...doc.plan,...doc.texts]) if(row.statement===id) {
        if(former.parent) row.statement=former.parent;
        else delete row.statement;
      }
      detailId=former.parent;
      const t=doc.texts.find(t=>t.id===id);
      t.text += '\n'+fundingLine(former);
      delete t.funding;
    }):null,
  });
}
function fundingLine(f) {
  return (f.closed?'Abgeschlossen':'In Arbeit')+' · Gespart '+formatAmount(f.saved)+
    ' · Ziel '+formatAmount(f.target??f.cost)+' · Sparlücke '+formatAmount(f.gap)+' · Vorschuss '+formatAmount(f.advanced)+
    ' · Rückführung offen '+(f.outstanding===null?'ungeklärt':formatAmount(f.outstanding));
}
let archiveOpen=false;

const seriesMode = (value='review') => ({
  name:'mode',label:'Betriebsart',type:'select',value,options:[
    {value:'review',label:'Zur Bestätigung vorlegen'},
    {value:'auto',label:'Automatisch ins Journal buchen'}
  ],hint:'Automatisch bucht auch verpasste Termine beim nächsten Öffnen. Es wird kein Geld überwiesen.'
});
function seriesPanel(pot) {
  const today=seriesToday();
  const rows=(pot.series??[]).map(r=>{
    const next=occurrences(r,r.start>horizon(today)?r.start:horizon(today))[0];
    const rate={day:'Tag',week:'Woche',month:'Monat'};
    const rhythm=r.unit==='once'?'Einmalig':r.every===1?{day:'Täglich',week:'Wöchentlich',month:'Monatlich'}[r.unit]:
      'Alle '+r.every+' '+rate[r.unit]+(r.unit==='week'?'n':'e');
    const finished=!next && (r.until && r.until<today || r.unit==='once' && r.exceptions.some(e=>e.type!=='edit'));
    const due=next?formatDate(next.date)+' · '+(next.mode==='auto'?'automatisch':next.date<=today?'Bestätigung fällig':'zur Bestätigung'):(finished?'Beendet':'Kein offener Termin in der Vorschau');
    return `<div class="block-head"><div><b>${esc(r.what)}</b> · ${r.direction==='in'?'Einzahlung':'Ausgabe'}
      <small>${rhythm} ab ${formatDate(r.start)} ${r.until?'bis '+formatDate(r.until):'bis auf Weiteres'}</small>
      <small>${due}${next?' · CHF '+formatAmount(next.amountMinor):''}</small></div>
      <div class="buttons">${next?`<button data-action="occurrence" data-id="${r.id}" data-on="${next.on}">Termin bearbeiten</button>`:''}
      ${finished?'':`<button data-action="end-series" data-id="${r.id}">Beenden</button>`}</div></div>`;
  });
  if (!rows.length && !pot.monthlyDeposit) return '';
  return `<section class="block"><div class="block-head"><h2>Serienbuchungen</h2>
    <button data-action="new-series">+ Serie</button></div>
    ${pot.monthlyDeposit?`<p>Bisheriger Monatsvorschlag · CHF ${formatAmount(pot.monthlyDeposit)}
      <button data-action="new-series" data-legacy="yes">Übernahme prüfen</button></p>`:''}
    ${rows.join('')}<small>Offene Termine erscheinen in der Vorausplanung bis ${formatDate(horizon(today))}.</small></section>`;
}
function saveSeries(input) {
  const day=seriesToday();
  change(doc=>{
    changeSeries(doc,{...input,pot:state.potId},newId(),day);
    bookDue(doc,day);
  });
}
function seriesForm(legacy) {
  const pot=find('pots',state.potId);
  const start=seriesToday();
  openForm({
    title:legacy?'Monatsvorschlag übernehmen':'Neue Serienbuchung',
    intro:legacy?'Bestehende Einzahlungen und Pläne bleiben erhalten. Bereits belegte Monate werden ausgelassen.':'Der erste Termin legt den Wochentag oder Monatstag fest.',
    fields:[
      {name:'what',label:'Bezeichnung',type:'text',required:true,value:legacy?'Budget '+pot.name:''},
      ...legacy?[]:[
        {name:'direction',label:'Art',type:'select',value:'in',options:[{value:'in',label:'Einzahlung'},{value:'out',label:'Ausgabe'}]},
        {name:'amountMinor',label:'Betrag in CHF',type:'amount',required:true},
        {name:'rhythm',label:'Wiederholung',type:'select',value:'week-1',options:[
          ['once-1','Einmalig'],['week-1','Wöchentlich'],['week-2','Alle zwei Wochen'],['month-1','Monatlich'],
          ['month-3','Vierteljährlich'],['month-6','Halbjährlich'],['month-12','Jährlich'],['custom','Benutzerdefiniert']
        ].map(([value,label])=>({value,label}))},
        {name:'interval',label:'Alle',type:'number',max:365,value:1},
        {name:'unit',label:'Einheit',type:'select',options:[{value:'day',label:'Tage'},{value:'week',label:'Wochen'},{value:'month',label:'Monate'}]}],
      {name:'start',label:'Erster Termin',type:'date',value:start,required:true},
      {name:'until',label:'Letzter Tag (inklusive)',type:'date',hint:'Leer lassen für «bis auf Weiteres».'},
      seriesMode()
    ], submitLabel:'Serie anlegen',
    onSubmit:v=>saveSeries(input(v))
  });
  function input(v) {
    const [unit,every]=legacy?['month',1]:v.rhythm==='custom'?[v.unit,v.interval]:v.rhythm.split('-');
    return {action:'createSeries',what:v.what.trim(),unit,every:Number(every),direction:legacy?'in':v.direction,
      amountMinor:legacy?pot.monthlyDeposit:v.amountMinor,start:v.start,until:v.until,mode:v.mode,legacy};
  }
  const form=$('form',dialog);
  const preview=document.createElement('p');
  preview.className='notice';
  preview.setAttribute('aria-live','polite');
  form.querySelector('.dialog-buttons').before(preview);
  function update() {
    const v=Object.fromEntries(new FormData(form));
    if(!legacy) for(const k of ['unit','interval']) form.elements[k].closest('label').style.display=v.rhythm==='custom'?'':'none';
    try {
      const doc={...state.doc,pots:[{...pot,series:[...(pot.series??[])]}]};
      const spec=input({...v,what:v.what||'Vorschau',amountMinor:parseAmount(v.amountMinor||'')});
      const {omitted}=changeSeries(doc,{...spec,pot:pot.id},'preview',start);
      const r=doc.pots[0].series.at(-1);
      const dates=occurrences(r,horizon(spec.start>start?spec.start:start));
      const due=dates.filter(d=>d.date<=start).length;
      preview.textContent='CHF '+formatAmount(spec.amountMinor)+' · '+(dates.slice(0,3).map(d=>new Intl.DateTimeFormat('de-CH',{weekday:'short',timeZone:'UTC'}).format(new Date(d.date))+' '+formatDate(d.date)).join(', ')||'Kein Termin im Vorschauzeitraum')+
        (omitted?' · '+omitted+' Monate bereits belegt':'')+(due?' · '+due+(v.mode==='auto'?' sofort buchen':' zur Bestätigung'):'');
    } catch { preview.textContent='Für die Vorschau Betrag und Zeitraum prüfen.'; }
  }
  form.addEventListener('input',update);
  update();
}
function occurrenceForm(id,on) {
  const r=find('pots',state.potId).series.find(s=>s.id===id);
  const day=seriesToday();
  const o=occurrences(r,r.start>horizon(day)?r.start:horizon(day)).find(t=>t.on===on);
  if(!o) return;
  const options=[
    ['edit','Nur diesen Termin ändern'],['following','Diesen und alle folgenden ändern'],
    ['all','Alle offenen Termine ändern'],['skip','Diesen Termin auslassen']
  ];
  if(o.date<=day) options.unshift(['book','Ins Journal buchen']);
  openForm({title:r.what, intro:formatDate(o.date)+' · CHF '+formatAmount(o.amountMinor)+' · Gebuchte Beträge bleiben erhalten.',
    fields:[
      {name:'scope',label:'Aktion',type:'select',options:options.map(([value,label])=>({value,label}))},
      {name:'date',label:'Fällig am',type:'date',value:o.date},
      {name:'amountMinor',label:'Betrag in CHF',type:'amount',value:o.amountMinor}, seriesMode(o.mode)
    ],onSubmit:({scope,date,amountMinor,mode})=>{
      const action=scope==='book'?'bookSeries':scope==='skip'?'skipSeries':'updateSeries';
      saveSeries({action,id,on,...(action!=='updateSeries'?{}:scope==='edit'?{amountMinor,date}:{scope,amountMinor,mode})});
    }});
  const form=$('form',dialog);
  function update() {
    const scope=form.elements.scope.value;
    for(const [key,show] of Object.entries({mode:['all','following'].includes(scope),date:scope==='edit',amountMinor:!['book','skip'].includes(scope)})){
      const el=form.elements[key];
      el.closest('label').style.display=show?'':'none';
      if(!show) el.value=key==='date'?o.date:key==='mode'?o.mode:toInput(o.amountMinor);
    }
  }
  form.elements.scope.onchange=update;
  update();
}
function endSeries(id) {
  const r=find('pots',state.potId).series.find(s=>s.id===id);
  openForm({title:'Serie beenden',intro:r.what+' · Spätere offene Termine entfallen. Gebuchte Beträge bleiben bestehen.',
    fields:[{name:'until',type:'date',label:'Letzter Tag (inklusive)',required:true,value:r.until||seriesToday()}],
    submitLabel:'Serie beenden',onSubmit:({until})=>saveSeries({action:'endSeries',id,until})});
}


function potsView() {
  const doc = forecastDocument(state.doc,horizon(seriesToday()));
  const visible = doc.pots.filter(p=>archiveOpen || !p.archived);
  const pot = visible.find(p=>p.id===state.potId) ?? visible[0];
  if(pot) state.potId=pot.id;
  const list = `<div class="pot-list">${visible
    .map((candidate) => {
      const balance = potBalance(doc, candidate.id);
      return `<button type="button" class="pot" data-action="select-pot" data-id="${candidate.id}" aria-pressed="${candidate.id === pot?.id}">
        <span>${candidate.archived?"Archiv · ":""}${esc(candidate.name)}</span><span class="${balance < 0 ? 'neg' : 'muted'}">${formatAmount(balance)}</span></button>`;
    })
    .join('')}<button type="button" data-action="add-pot">+ Topf</button><button data-action="archives">${archiveOpen?'Nur aktive':'Archiv anzeigen'}</button></div>${archiveOpen ? archiveView() : ''}`;
  if (!pot) return `${list}<section class="block"><p class="empty">Noch kein Topf. Ein Topf ist Geld für einen Zweck, etwa «Anschaffungen»: mit monatlicher Einzahlung, Journal und Vorausplanung.</p></section>`;

  const groups=doc.texts.filter(t=>t.pot===pot.id && t.funding);
  const summaries=groups.map(t=>statement(doc,t));
  const selected=groups.find(t=>t.id===detailId);
  if(selected) return caseDetail(pot,selected,summaries);
  detailId=null;
  const areas = areaOverview(doc, pot.id);
  // A filter on an area that no longer exists is dropped.
  const filter = state.areaFilter !== null && areas.some((row) => row.area === state.areaFilter) ? state.areaFilter : null;
  const shown = (entry) => filter === null || (entry.area ?? '') === filter;
  const journal = journalRows(doc, pot.id).filter(shown);
  const forecast = forecastRows(doc, pot.id);
  const planRows = forecast.rows.filter(shown);
  const wishes = doc.wishes.filter((wish) => wish.pot === pot.id && shown(wish));
  const years = yearOverview(doc, pot.id);
  const balance = potBalance(doc, pot.id);
  const reconciled = lastReconciliation(doc, pot.id);
  const filterNote = filter === null ? '' : `<p class="filter-note">Nur Bereich «${esc(filter || 'ohne Bereich')}». <button type="button" class="link" data-action="filter-area" data-area="${esc(filter)}">Alle zeigen</button></p>`;

  const seen=new Set();
  const journalBody = journal.map(row=>{
      let head='';
      if(row.statement) {
        const group=summaries.find(g=>g.id===rootOf(doc,row.statement));
        if(!seen.has(group.id)) {
          seen.add(group.id);
          const total=journal.filter(r=>rootOf(doc,r.statement)===group.id).reduce((n,r)=>n+r.out-r.in,0);
          head=`<tr><td colspan="6"><button data-action="open-case" data-id="${group.id}">${esc(group.title)} · ${filter===null?'Netto':'Teilbetrag'} CHF ${formatAmount(total)} ›</button></td></tr>`;
        }
        return head;
      }
      return head+`<tr tabindex="0" aria-haspopup="dialog" title="Details öffnen" data-action="edit-journal" data-id="${row.id}"><td class="nowrap"><span class="wide">${formatDate(row.date)}</span><span class="narrow">${formatDate(row.date).replace(/\d\d(\d\d)$/, '$1')}</span></td><td class="what">${esc(row.what)}${noteLine([row.area, row.note].filter(Boolean).join(' · '))}${datesLine(row)}${row.origin ? `<small>Herkunft: ${esc(row.origin)}</small>` : ''}
      ${attachmentLinks('journal', row)}</td>
      ${inOut(row)}${amount(row.balance)}</tr>`;})
    .join('');
  // Combine only consecutive rows of one month so every displayed running balance stays true.
  const compact=[];
  for (const row of planRows) {
    const key=rootOf(doc,row.statement);
    const last=compact.at(-1);
    if (key && key===last?.key && row.month===last.month) {
      last.in+=row.in;
      last.out+=row.out;
      last.balance=row.balance;
      last.count++;
    } else compact.push({...row,key,count:1});
  }
  const planBody = compact
    .map((row) => row.key?`<tr><td>${monthLabel(row.month)}</td><td class="what"><button class="link" data-action="open-case" data-id="${row.key}">${esc(find('texts',row.key).title)} · ${row.count} Pos. ›</button></td>${inOut(row)}${amount(row.balance)}</tr>`:`<tr tabindex="0" aria-haspopup="dialog" title="Details öffnen" data-action="${row.seriesId?'occurrence':'edit-plan'}" data-id="${row.seriesId||row.id}" data-on="${row.on||''}"><td class="nowrap">${row.seriesId?formatDate(row.date):monthLabel(row.month)}</td><td class="what">${esc(row.what)}${row.open && !row.seriesId ? ' <span class="open">(offen, Annahme)</span>' : ''}${noteLine([row.area, row.note].filter(Boolean).join(' · '))}${row.seriesId?'':datesLine(row)}${attachmentLinks('plan', row)}</td>
      ${inOut(row)}${amount(row.balance)}</tr>`)
    .join('');
  const areaBody = areas
    .map((row) => `<tr tabindex="0" title="Nur diesen Bereich zeigen" data-action="filter-area" data-area="${esc(row.area)}"${filter === row.area ? ' class="active"' : ''}><td class="what">${row.area ? esc(row.area) : '<span class="muted">ohne Bereich</span>'}</td><td class="num">${row.count || ''}</td>${amount(row.in, { blank: true })}${amount(row.out, { blank: true })}${amount(row.balance, { blank: true })}${amount(row.planned, { blank: true })}</tr>`)
    .join('');

  return `${list}
    ${pot.archived?'<p class="notice">Archivierter Topf. Zum Weiterführen reaktivieren.</p>':''}
    <section class="block">
    <div class="block-head"><h2>Abrechnungen</h2><div class="buttons">
      <button data-action="statement" data-pot="${pot.id}">+ Abrechnung</button>
      <button data-action="archive" data-id="${pot.id}">${pot.archived?'Reaktivieren':'Archivieren'}</button></div></div>
    ${summaries.filter(g=>!g.parent&&!g.hidden).map(statementTile).join('')}
    ${summaries.some(g=>!g.parent&&g.hidden)?`<details open><summary>Archivierte Abrechnungen</summary>${summaries.filter(g=>!g.parent&&g.hidden).map(statementTile).join('')}</details>`:''}
    </section>
    <section class="block clickable" tabindex="0" aria-haspopup="dialog" title="Details öffnen" data-action="edit-pot" data-id="${pot.id}">
      <div class="block-head"><h2>${esc(pot.name)} <small>${esc(pot.note)}</small></h2>
        <div class="buttons"><button type="button" data-action="edit-pot" data-id="${pot.id}" title="Name, Einzahlung und Saldoziel ändern, den Topf verschieben oder löschen">Topf bearbeiten</button></div></div>
      ${doc.texts.filter(t => t.pot === pot.id && isPotFileRow(t)).map(t => attachmentLinks('texts',t)).join('')}
      <div class="leads">
        ${pot.goal !== null ? lead('Saldoziel', pot.goal) : ''}
        ${lead('Saldo laut Journal', balance)}
        ${pot.goal===null?'':lead('Saldoziel erreicht', goalText(doc, pot, today().slice(0, 7)))}
        ${lead('Letzter Abgleich', reconciled ? `${formatDate(reconciled.date)}, Saldo ${formatAmount(reconciled.balance)}` : 'noch nie abgeglichen')}
      </div>
    </section>
    ${notes(pot.id)}
    ${pot.archived?'':seriesPanel(pot)}
    ${areas.length > 1
      ? `<section class="block">
      <div class="block-head"><h2>Bereiche <small>Ausgaben des Topfs nach Bereich; ein Klick zeigt nur diesen Bereich</small></h2></div>
      <div class="table-wrap"><table><thead><tr><th>Bereich</th><th class="num">Buchungen</th><th class="num">Ein</th><th class="num">Aus</th><th class="num">Saldo</th><th class="num">Geplant</th></tr></thead><tbody>${areaBody}</tbody></table></div>
      ${filterNote}
    </section>`
      : ''}
    <section class="block">
      <div class="block-head"><h2>Journal</h2><div class="buttons">
        <button type="button" data-action="add-journal">+ Buchung</button>
        <button data-action="new-series">+ Serie</button>
        <button type="button" data-action="reconcile" title="Den tatsächlichen Stand eintragen; die Differenz wird gebucht">Abgleichen</button>
        <button type="button" data-action="csv-journal" data-id="${pot.id}">CSV</button></div></div>
      ${journal.length
        ? `<div class="table-wrap"><table><thead><tr><th>Datum</th><th>Was</th><th class="num col-wide">Ein</th><th class="num col-wide">Aus</th><th class="num col-narrow">Betrag</th><th class="num">Saldo</th></tr></thead><tbody>${journalBody}</tbody></table></div>`
        : `<p class="empty">${filter === null ? 'Noch keine Buchungen.' : 'Keine Buchungen in diesem Bereich.'}</p>`}
    </section>
    <section class="block">
      <div class="block-head"><h2>Vorausplanung</h2><div class="buttons">
        <button type="button" data-action="add-plan">+ Geplanter Eintrag</button>
        <button type="button" data-action="new-series">+ Serie</button></div></div>
      ${planRows.length
        ? `<div class="table-wrap"><table><thead><tr><th>Termin</th><th>Was</th><th class="num col-wide">Ein</th><th class="num col-wide">Aus</th><th class="num col-narrow">Betrag</th><th class="num">Prognose</th></tr></thead>
           <tbody><tr class="start-row"><td>Ausgangslage</td><td>Saldo laut Journal</td><td class="col-wide"></td><td class="col-wide"></td><td class="col-narrow"></td>${amount(forecast.start)}</tr>${planBody}</tbody></table></div>`
        : `<p class="empty">${filter === null ? 'Nichts geplant. Mit «+ Serie» erfasst du wiederkehrende Einzahlungen oder Ausgaben.' : 'Nichts geplant in diesem Bereich.'}</p>`}
    </section>
    <section class="block">
      <div class="block-head"><h2>Wunschliste <small>noch ohne Termin</small></h2><div class="buttons"><button type="button" data-action="add-wish">+ Wunsch</button></div></div>
      ${wishes.length
        ? `<div class="table-wrap"><table><thead><tr><th>Was</th><th class="num">Schätzung</th><th>Stand</th></tr></thead><tbody>${wishes
            .map((wish) => `<tr tabindex="0" aria-haspopup="dialog" title="Details öffnen" data-action="edit-wish" data-id="${wish.id}"><td class="what">${esc(wish.what)}${noteLine([wish.area, wish.note].filter(Boolean).join(' · '))}${datesLine(wish)}${attachmentLinks('wishes', wish)}</td><td class="num">${wish.estimate === null ? 'offen' : formatAmount(wish.estimate)}</td><td>${esc(wish.status)}</td></tr>`)
            .join('')}</tbody></table></div>`
        : `<p class="empty">${filter === null ? 'Keine Wünsche.' : 'Keine Wünsche in diesem Bereich.'}</p>`}
    </section>
    <section class="block">
      <div class="block-head"><h2>Jahresübersicht</h2></div>
      ${years.length
        ? `<div class="table-wrap"><table><thead><tr><th>Jahr</th><th class="num">Eingezahlt</th><th class="num">Ausgegeben</th><th class="num">Saldo Ende Jahr</th></tr></thead><tbody>${years
            .map((year) => `<tr><td>${year.year}</td>${amount(year.in)}${amount(year.out)}${amount(year.balance)}</tr>`)
            .join('')}</tbody></table></div>`
        : '<p class="empty">Noch keine Buchungen.</p>'}
    </section>
    ${potReceipts(pot.id)}`;
}

function reportView() {
  state.report.date=today();
  const { scope, pageBreak } = state.report;
  const until=state.report.until || horizon(seriesToday());
  if(!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(until) || until.slice(0,4)>Number(seriesToday().slice(0,4))+100) {
    state.report.until='';
    return '<section class="block">Für den Bericht bitte ein Enddatum innerhalb der nächsten 100 Jahre wählen. <button data-action="report-reset">Zurück</button></section>';
  }
  const options = [
    { value: 'all', label: 'Alles: Budget und alle Töpfe' },
    { value: 'budget', label: 'Nur das Budget' },
    ...state.doc.texts.filter(t=>t.funding).map(t=>({value:'statement/'+t.id,label:'Abrechnung · '+t.title})),
    ...state.doc.pots.map((pot) => ({ value: pot.id, label: `Nur Topf ${pot.name}` })),
  ];
  return `<section class="block no-print">
      <div class="block-head"><h2>Bericht <small>zum Drucken oder als PDF zum Weiterschicken</small></h2></div>
      <div class="report-controls">
        <label class="field"><span>Umfang</span><select id="report-scope">${options.map((option) => `<option value="${esc(option.value)}"${option.value === scope ? ' selected' : ''}>${esc(option.label)}</option>`).join('')}</select></label>
        <label class="field"><span>Journal von</span><input type="date" id="report-from" value="${state.report.from}"></label>
        <label class="field"><span>Bis</span><input type="date" id="report-until" value="${state.report.until}"></label>
        <label class="field check"><input type="checkbox" id="report-short" ${state.report.short?'checked':''}>Kurzfassung</label>
        <label class="field"><span>Beilagen</span><select id="report-mode">${[['none','Ohne'],['index','Verzeichnis'],['files','Mit Auswahl']].map(([v,t])=>`<option value="${v}" ${state.report.mode===v?'selected':''}>${t}</option>`).join('')}</select></label>
        ${state.report.mode==='files'?period(state.doc,scope,state.report.from,state.report.until).files.map(f=>!['pdf','png','jpg','jpeg','webp'].includes(f.ext)?`<small>${esc(f.name)} · nur im Verzeichnis druckbar</small>`:`<label class="field"><span>B${f.number} · ${esc(f.name)}</span><select data-layout="${f.sha256}">${[['auto','Automatisch'],['single','Einzelblatt'],['pair','Gruppieren'],['rotate','90° drehen'],['skip','Weglassen']].map(([v,t])=>`<option value="${v}" ${state.report.settings[f.sha256]===v?'selected':''}>${t}</option>`).join('')}</select></label>`).join(''):''}
        <label class="field check"><input type="checkbox" id="report-break"${pageBreak ? ' checked' : ''}><span>Budget und jeder Topf auf neuer Seite</span></label>
      </div>
      <div class="buttons-row">
        ${state.report.mode==='files'?'<button data-action="preview">Beilagenvorschau</button>':''}
        <button type="button" class="primary" data-action="print">Drucken / Als PDF sichern</button>
        <button type="button" data-action="csv-budget">Budgetposten als CSV</button>
        ${state.doc.pots.map((pot) => `<button type="button" data-action="csv-journal" data-id="${pot.id}">Journal ${esc(pot.name)} als CSV</button>`).join('')}
      </div>
      <p class="muted"><small>Das PDF entsteht im Druckdialog des Browsers («Als PDF sichern»). Format A4 hoch; Hintergrundgrafiken braucht es nicht.
        Serientermine sind taggenau, ohne Enddatum zwölf Monate voraus. Andere Planungen zählen monatsweise. Belege zu Wünschen und Texten gelten unabhängig vom Zeitraum.</small></p>
    </section>
    ${discussion(forecastDocument(state.doc,state.report.until||horizon(seriesToday())), state.report)}`;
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

/** The state of saving next to the title; it also says since when something is unsaved and whether a draft is kept. */
function updateChip() {
  const chip = $('#save-state');
  chip.hidden = !state.doc;
  if (!state.doc) return;
  let text = state.fileName ? `gespeichert: ${state.fileName}` : 'noch nicht gespeichert';
  if (state.syncRecord) text = state.syncRecord.operation
    ? (nativeBridge ? 'BagIt lokal gesichert · Abgleich ausstehend' : 'im Browser gesichert · Abgleich ausstehend')
    : `gesichert ${nativeBridge ? 'im BagIt-Ordner' : 'im Browser'} · Cloud-Revision ${state.syncRecord.revision}`;
  if (state.syncRecord && nativeBridge && !cloud) text = 'BagIt lokal gesichert · Cloud nicht eingerichtet';
  if (state.dirty) {
    text = `ungespeichert seit ${clock(state.dirtySince)}`;
    if (draftEnabled()) text += state.draftError ? ' · Entwurf nicht gesichert' : state.draftSavedAt ? ` · Entwurf gesichert ${clock(state.draftSavedAt)}` : '';
  }
  if (nativeBridge) {
    if (!state.syncRecord && !state.dirty) text = 'Vorschau';
    if (state.syncRecord && !cloud) text = 'Lokal gesichert';
    if (state.dirty && workingSaving && !workingError) text = 'Wird gesichert …';
    if (workingError) text = 'Nicht gesichert';
  }
  if (web) {
    text = state.dirty ? (workingError ? 'Nicht gesichert' : 'Wird gesichert …')
      : state.syncRecord?.operation ? (conflict ? 'Konflikt · Fassungen prüfen' : 'Im Browser gesichert · Abgleich ausstehend')
      : 'Synchronisiert';
    chip.title = state.syncRecord?.operation ? syncStatus : '';
  }
  chip.textContent = text;
  if (!web) chip.title = state.draftError ?? '';
  chip.className = `chip${state.dirty ? ' dirty' : ''}`;
}

/** "14:32" from an ISO time or a Date, in local time. */
function clock(time) {
  const date = new Date(time);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** "04.12.2026 14:32" */
const dayAndClock = (time) => `${formatDate(today(new Date(time)))} ${clock(time)}`;

function render() {
  const has = Boolean(state.doc);
  if (web) {
    $('#sync-button').hidden = !syncStore;
    $('.app-name').textContent = has ? 'Finanzwerkstatt' : '';
  }
  $('#tabs').hidden = !has;
  $('#save-button').disabled = !has;
  $('#save-as-button').disabled = !has;
  const title = $('#doc-title');
  title.hidden = !has;
  if (has) {
    title.textContent = state.doc.title;
    title.title = 'Titel ändern';
  }
  updateChip();
  $('#draft-button').textContent = `Entwurf: ${draftEnabled() ? 'an' : 'aus'}`;
  document.title = web && !has ? 'Finanzwerkstatt' : has ? `${state.dirty ? '• ' : ''}${state.doc.title} – Budget` : 'Budget';
  for (const tab of document.querySelectorAll('#tabs button')) {
    if (tab.dataset.view === state.view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  const scroll = window.scrollY;
  $('#main').innerHTML = !has
    ? startView()
    : problemsBanner() + saveNotice() + (state.view === 'pots' ? potsView() : state.view === 'report' ? reportView() : budgetView());
  window.scrollTo(0, scroll);
  updatePageStyle();
  if (has) queueMicrotask(postAutomatic);
}

function postAutomatic() {
  if (!state.doc || state.problems.length || workingSaving || workingError || dialog.open ||
      state.syncRecord?.operation || document.hidden || !state.doc.pots.some(p=>p.series?.length)) return;
  const day=seriesToday();
  const doc=state.doc;
  if (doc.pots.some(p=>!p.archived && p.series?.some(r=>occurrences(r,day).some(o=>o.mode==='auto'))))
    change(d=>bookDue(d,day));
}
setInterval(postAutomatic,30000);
window.addEventListener('focus',postAutomatic);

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
  const files = state.doc.texts.find(t => t.pot === id && isPotFileRow(t)) ?? {};
  const entry = find('pots', id) ?? { name: '', monthlyDeposit: null, goal: null, note: '' };
  const used = id ? ['journal', 'plan', 'wishes', 'texts'].reduce((sum, table) => sum + state.doc[table].filter((item) => item.pot === id).length, 0) : 0;
  openForm({
    title: id ? 'Topf ändern' : 'Neuer Topf',
    fields: [
      { name: 'name', label: 'Name', type: 'text', value: entry.name, required: true },
      { name: 'goal', label: 'Saldoziel', type: 'amount', value: entry.goal, nullable: true, hint: 'Leer lassen, wenn der Topf kein Ziel hat.' },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note },
      ...attachmentFields(files),
    ],
    onSubmit: async values => {
      const attachments = await collectAttachments(files, values);
      const {name, goal, note} = values;
      const pot = id || newId();
      state.potId = pot;
      change(doc => {
        const data = {name, monthlyDeposit:entry.monthlyDeposit??0, goal, note};
        if (id) Object.assign(entry,data);
        else doc.pots.push({id:pot, ...data});
        setPotFiles(doc,pot,attachments,newId);
      });
    },
    extras: id ? moveExtras((dir) => moveWithin('pots', id, dir)) : [],
    deleteLabel: 'Topf löschen',
    onDelete: id && !entry.series?.length && !used
      ? async () => {
          change((doc) => {
            doc.pots = doc.pots.filter((pot) => pot.id !== id);
          });
          state.potId = state.doc.pots[0]?.id ?? null;
          state.areaFilter = null;
          if (state.report.scope === id) state.report.scope = 'all';
          render();
        }
      : null,
  });
}

async function addFiles(files) {
  const original = state.doc;
  const refs = [];
  for (const file of files) {
    const content = new Uint8Array(await file.arrayBuffer());
    const sha256 = await sha256Hex(content);
    if (original !== state.doc) throw Error('Daten aktualisiert. Bitte Eintrag erneut öffnen.');
    state.attachments.set(sha256, content);
    const ext = (/\.([A-Za-z0-9]{1,8})$/.exec(file.name)?.[1] ?? 'bin').toLowerCase();
    refs.push({ sha256, ext, name: file.name.normalize('NFC') });
  }
  return refs;
}

/** Areas already used in a pot (journal, plan, wishes), as suggestions for the field "Bereich". */
function areaList(potId, ...more) {
  const used = ['journal', 'plan', 'wishes'].flatMap((table) => state.doc[table].filter((entry) => entry.pot === potId).map((entry) => entry.area));
  return [...new Set([...more, ...used].filter(Boolean))];
}

/** Fields shared by journal, plan and wishes: further dates and receipts (removing old ones, adding new ones). */
const datesField = (entry) => ({
  name: 'dates', label: 'Weitere Daten', type: 'textarea', value: datesToText(entry.dates),
  hint: 'Eines pro Zeile, etwa «Bestellt: 03.05.2026» oder «Garantie bis: 2028-10-17».',
});
function attachmentFields(entry) {
  const options = documents(state.doc)
    .filter(d => !entry.attachments?.some(a => a.sha256 === d.file.sha256))
    .map(({file, originals, uses}) => {
      const ref = originals[0] || uses[0];
      const label = [file.name, ref.row.what || ref.row.source || ref.row.title,
        uses.length ? '' : 'nicht zugeordnet'].filter(Boolean).join(' · ');
      return {file,label};
    });
  return [
    ...(options.length ? [{type:'library', name:'library', options}] : []),
    ...(entry.attachments ?? []).map((attachment, index) => ({ name: `drop${index}`, label: `Beleg «${attachment.name}» entfernen`, type: 'checkbox', value: false })),
    { name: 'files', label: 'Neue Belege anhängen', type: 'files', hint: 'Optional. Du kannst mehrere Dateien auswählen.' },
  ];
}
/** The attachments an entry has after the form: the kept ones plus the new files. */
async function collectAttachments(entry, { files, library = [], ...values }) {
  const original = state.doc;
  const kept = (entry.attachments ?? []).filter((_, index) => !values[`drop${index}`]);
  const added = (await addFiles(files)).filter((ref) => !kept.some((attachment) => attachment.sha256 === ref.sha256));
  if (original !== state.doc) throw Error('Daten aktualisiert. Bitte Eintrag erneut öffnen.');
  return [...new Map([...kept, ...added, ...library].map(ref => [ref.sha256, ref])).values()];
}

const potField = entry => ({ name: 'pot', label: 'Topf', type: 'select', value: entry.pot,
  options: state.doc.pots.filter(p=>!p.archived || p.id===entry.pot).map(pot => ({ value: pot.id, label: pot.name })) });
async function deleteEntry(table, entry) {
  const booked = table === 'journal';
  const count = entry.attachments?.length ?? 0;
  const detail = booked ? 'Der Saldo wird neu berechnet.' : 'Der gebuchte Saldo bleibt unverändert.';
  if (await confirmDialog(booked ? 'Buchung löschen?' : 'Planung löschen?',
    '«' + entry.what + '» entfernen? ' + detail + (count ? ' Verknüpfte Belege werden hier entfernt (' + count + ').' : ''),
    'Löschen', { danger: true })) remove(table, entry.id);
}
function journalForm(id) {
  const entry = find('journal', id) ?? { pot: state.potId, date: today(), what: '', area: '', in: null, out: null, note: '', attachments: [] };
  openForm({
    title: id ? 'Buchung ändern' : 'Neue Buchung',
    fields: [
      potField(entry), groupField(entry),
      { name: 'date', label: 'Datum', type: 'date', value: entry.date, required: true },
      { name: 'what', label: 'Was', type: 'text', value: entry.what, required: true },
      { name: 'area', label: 'Bereich', type: 'text', value: entry.area, list: areaList(entry.pot, DEPOSIT_AREA), hint: 'Gruppiert die Buchungen im Topf, etwa «Möbel» oder «Geräte».' },
      { name: 'in', label: 'Ein', type: 'amount', value: entry.in || null },
      { name: 'out', label: 'Aus', type: 'amount', value: entry.out || null },
      { name: 'estimated', label: 'Betrag geschätzt', type: 'checkbox', value: splitNote(entry.note).estimated },
      { name: 'note', label: 'Notiz', type: 'textarea', value: splitNote(entry.note).note },
      datesField(entry),
      ...attachmentFields(entry),
    ],
    extras:id&&!entry.statement&&!entry.deposit?[{label:'In Abrechnung umwandeln',close:true,
      run:()=>statementForm(null,entry.pot,null,entry)}]:[],
    onSubmit: async (values) => {
      // An "Abgleich"  without a difference has no amount; it only records that the balance was checked.
      if (!values.in && !values.out && values.area !== RECONCILE_AREA) return 'Bitte einen Betrag unter «Ein» oder «Aus» eingeben.';
      if(values.assignment && (find('texts',values.assignment)?.pot!==values.pot || values.deposit))
        return 'Abrechnung und Topf prüfen. Budgeteinzahlungen bleiben direkt im Topf.';
      const parsed = parseDates(values.dates);
      if (parsed.error) return parsed.error;
      const attachments = await collectAttachments(entry, values);
      const { date, what, area } = values;
      state.potId = values.pot;
      state.areaFilter = null;
      upsert('journal', id, { statement:values.assignment, pot: values.pot, date, what, area, in: values.in, out: values.out, note: bookingNote(values), attachments, dates: parsed.dates });
      return null;
    },
    onDelete: id ? () => deleteEntry('journal', entry) : null,
  });
}

function planForm(id) {
  const entry = find('plan', id) ?? { pot: state.potId, month: today().slice(0, 7), what: '', in: null, out: null, open: true, deposit: false, note: '' };
  openForm({
    title: id ? 'Geplanten Eintrag ändern' : 'Neuer geplanter Eintrag',
    fields: [
      potField(entry), groupField(entry),
      { name: 'month', label: 'Monat', type: 'month', value: entry.month, required: true },
      { name: 'what', label: 'Was', type: 'text', value: entry.what, required: true },
      { name: 'area', label: 'Bereich', type: 'text', value: entry.area ?? '', list: areaList(entry.pot) },
      { name: 'in', label: 'Ein', type: 'amount', value: entry.in || null },
      { name: 'out', label: 'Aus', type: 'amount', value: entry.out || null },
      { name: 'open', label: 'Noch offen oder eine Annahme', type: 'checkbox', value: entry.open },
      { name: 'deposit', label: 'Ist die Einzahlung aus dem Budget', type: 'checkbox', value: entry.deposit },
      { name: 'estimated', label: 'Betrag geschätzt', type: 'checkbox', value: splitNote(entry.note).estimated },
      { name: 'note', label: 'Notiz', type: 'textarea', value: splitNote(entry.note).note },
      datesField(entry),
      ...attachmentFields(entry),
      ...(id ? [{ name: 'paidOn', label: 'Buchungsdatum', type: 'date', value: today(),
        hint: 'Nur für «Ins Journal buchen». Dabei werden Änderungen und Belege übernommen und die Planung entfernt.' }] : []),
    ],
    alternateSubmit: id ? 'Ins Journal buchen' : null,
    extras:id&&!entry.statement&&!entry.deposit?[{label:'In Abrechnung umwandeln',close:true,
      run:()=>statementForm(null,entry.pot,null,entry)}]:[],
    onSubmit: async (values, action) => {
      if (action === 'pay' && (!values.paidOn || (!values.in && !values.out))) return 'Datum und Betrag für die Buchung eingeben.';
      if(values.assignment && (find('texts',values.assignment)?.pot!==values.pot || values.deposit))
        return 'Abrechnung und Topf prüfen. Budgeteinzahlungen bleiben direkt im Topf.';
      const parsed = parseDates(values.dates);
      if (parsed.error) return parsed.error;
      const attachments = await collectAttachments(entry, values);
      const { month, what, area, open, deposit } = values;
      const updated = { statement:values.assignment, pot: values.pot, month, what, area, in: values.in, out: values.out, open, deposit, note: bookingNote(values), attachments, dates: parsed.dates };
      state.potId = values.pot;
      state.areaFilter = null;
      if (action === 'pay') {
        if (!find('plan', id)) return 'Diese Planung ist nicht mehr vorhanden.';
        change(doc => {
          doc.journal.push({ id: newId(), ...journalFromPlan(updated, values.paidOn) });
          doc.plan = doc.plan.filter(item => item.id !== id);
        });
      } else upsert('plan', id, updated);
      return null;
    },
    onDelete: id ? () => deleteEntry('plan', entry) : null,
  });
}

function wishForm(id) {
  const entry = find('wishes', id) ?? { pot: state.potId, what: '', estimate: null, status: 'Idee', note: '' };
  openForm({
    title: id ? 'Wunsch ändern' : 'Neuer Wunsch',
    fields: [
      { name: 'what', label: 'Was', type: 'text', value: entry.what, required: true },
      { name: 'estimate', label: 'Schätzung', type: 'amount', value: entry.estimate, nullable: true, hint: 'Leer lassen, wenn der Preis offen ist.' },
      { name: 'area', label: 'Bereich', type: 'text', value: entry.area ?? '', list: areaList(entry.pot) },
      { name: 'status', label: 'Stand', type: 'text', value: entry.status, list: ['Idee', 'abklären', 'entschieden'] },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note },
      datesField(entry),
      ...attachmentFields(entry),
    ],
    extras: id ? moveExtras((dir) => moveWithin('wishes', id, dir, samePot)) : [],
    onSubmit: async (values) => {
      const parsed = parseDates(values.dates);
      if (parsed.error) return parsed.error;
      const attachments = await collectAttachments(entry, values);
      const { what, estimate, area, status, note } = values;
      upsert('wishes', id, { pot: entry.pot, what, estimate, area, status, note, attachments, dates: parsed.dates });
      return null;
    },
    onDelete: id ? () => remove('wishes', id) : null,
  });
}

/** A free text of the whole budget (pot "") or of a pot. */
function textForm(id, potId) {
  const entry = find('texts', id) ?? { pot: potId, kind: 'note', title: '', text: '', source: '' };
  openForm({
    title: id ? 'Notiz ändern' : 'Neue Notiz',
    fields: [
      ...(entry.pot?[groupField({...entry,statement:owner(state.doc,entry)})]:[]),
      { name: 'kind', label: 'Art', type: 'select', value: entry.kind, options: Object.entries(TEXT_KINDS).map(([value, label]) => ({ value, label })) },
      { name: 'title', label: 'Überschrift', type: 'text', value: entry.title },
      { name: 'text', label: 'Text', type: 'textarea', rows: 8, value: entry.text, hint: 'Absätze trennt eine Leerzeile.' },
      { name: 'source', label: 'Quelle', type: 'text', value: entry.source, hint: 'Vor allem bei einem Zitat: von wem, woher.' },
      ...attachmentFields(entry),
    ],
    extras: id ? moveExtras((dir) => moveWithin('texts', id, dir, samePot)) : [],
    onSubmit: async values => {
      const {title,text,kind,source} = values;
      const attachments = await collectAttachments(entry,values);
      if (!text && !attachments.length) return 'Text oder Dokument ergänzen.';
      upsert('texts',id,{...(values.assignment||owner(state.doc,entry)?{statement:values.assignment||null}:{}),pot:entry.pot,title:title || attachments[0]?.name || '',text,kind,source,attachments});
    },
    onDelete: id ? () => remove('texts', id) : null,
  });
}

/**
 * Reconciliation, as in YNAB: "Right now there are 220.35 in the pot." Step one asks for the real balance,
 * step two shows the difference to the journal as a booking that can still be described.
 */
function reconcileForm() {
  const pot = find('pots', state.potId);
  const day = today();
  openForm({
    title: `Abgleich: ${pot.name}`,
    intro: 'Wie viel ist jetzt wirklich im Topf, etwa in der Kasse oder auf dem Konto? Die App rechnet die Differenz zum Journal aus und schlägt dafür eine Buchung vor.',
    submitLabel: 'Weiter',
    fields: [
      { name: 'counted', label: 'Tatsächlicher Stand', type: 'amount', required: true, hint: `Saldo laut Journal am ${formatDate(day)}: ${formatAmount(balanceAt(state.doc, pot.id, day))}` },
      { name: 'date', label: 'Stand am', type: 'date', value: day, required: true },
    ],
    onSubmit: ({ counted, date }) => {
      // The next form opens once this one is closed.
      setTimeout(() => reconcileBooking(pot.id, counted, date), 0);
      return null;
    },
  });
}

function reconcileBooking(potId, counted, date) {
  const { expected, difference, entry } = reconcile(state.doc, potId, counted, date);
  const sentence = difference === 0
    ? `Der Stand ${formatAmount(counted)} stimmt mit dem Journal überein. Es wird nur vermerkt, dass der Topf am ${formatDate(date)} abgeglichen wurde.`
    : `Das Journal steht am ${formatDate(date)} auf ${formatAmount(expected)}, tatsächlich sind es ${formatAmount(counted)}. ` +
      `Die Differenz von ${formatAmount(Math.abs(difference))} wird als ${difference > 0 ? 'Eingang' : 'Ausgang'} gebucht; danach stimmt der Saldo.`;
  openForm({
    title: 'Abgleich buchen',
    intro: sentence,
    submitLabel: 'Buchen',
    fields: [
      { name: 'what', label: 'Was', type: 'text', value: entry.what, required: true },
      { name: 'note', label: 'Notiz', type: 'textarea', value: entry.note, hint: 'Woher die Differenz kommt, wenn du es weisst. Lässt sich später in der Buchung ergänzen.' },
    ],
    onSubmit: ({ what, note }) => {
      change((doc) => { doc.journal.push({ id: newId(), ...entry, what, note }); });
      return null;
    },
  });
}

async function completeAttachments(doc, attachments) {
  if (web) for (const hash of referencedAttachments(doc).keys()) {
    if (!attachments.has(hash)) attachments.set(hash, await verifiedBlob(hash, cloud.get));
  }
  return attachments;
}

async function viewAttachment(table, entryId, sha256, save = false) {
  if (!ATTACHMENT_TABLES.includes(table)) return;
  const attachment = find(table, entryId)?.attachments?.find((candidate) => candidate.sha256 === sha256);
  let content = state.attachments.get(sha256);
  if (web && attachment && !content) {
    const cache = state.attachments;
    const tab = !save && canOpen(attachment.ext) ? window.open('about:blank', '_blank') : null;
    if (tab) tab.opener = null;
    try {
      content = await verifiedBlob(sha256, cloud.get);
      if (cache !== state.attachments) { tab?.close(); return; }
      cache.set(sha256, content);
      if (tab) return openAttachment(attachment, content, null, download, {
        URL, setTimeout: window.setTimeout.bind(window), open: url => tab.location.replace(url),
      });
      if (!save && canOpen(attachment.ext)) return showMessage('Beleg geladen', ['Bitte erneut öffnen oder Pop-ups erlauben.']);
    } catch (error) { tab?.close(); return showMessage('Beleg nicht verfügbar', [error.message]); }
  }
  if (!attachment || !content) {
    showMessage('Beleg fehlt', ['Dieser Beleg liegt nicht im Haushalt.']);
    return;
  }
  if (save) return download(content, attachment.name || `${sha256}.${attachment.ext}`, 'application/octet-stream');
  return openAttachment(attachment, content, nativeBridge, download);
}

// ---------------------------------------------------------------- cassette sync

const nativeBridge = globalThis.budgetNative;
const syncUrl = $('meta[name="budget-sync-url"]')?.content;
const cloud = syncUrl
  ? createCloud({ storage: nativeBridge ? localStorage : sessionStorage, url: syncUrl, key: $('meta[name="budget-sync-key"]').content, project: $('meta[name="budget-sync-project"]').content })
  : null;
const web = Boolean(cloud && !nativeBridge);
const macRequest = web && location.origin === ORIGIN && location.hash.startsWith('#mac?')
  ? new URLSearchParams(location.hash.slice(5)) : null;
if (macRequest) history.replaceState(null, '', '/');
const projectKey = $('meta[name="budget-sync-project"]')?.content ?? 'local';
let syncStore = nativeBridge ? createSyncStore(nativeBackend(nativeBridge)) : null;
let opening = false;
let accessError = '';
let conflict = false;

const webDatabase = user => idbBackend(indexedDB, `budget-household:${syncUrl}:${projectKey}:${user}`);

async function enterWeb() {
  if (opening || syncStore) return;
  opening = true;
  render();
  try {
    const workspace = await syncLock(() => openHousehold(cloud, webDatabase, true));
    syncStore = workspace.store;
    if (workspace.record) showSyncedCassette(workspace.record, workspace.opened);
    void retrySync();
  } catch (error) {
    accessError = 'Haushalt nicht verfügbar. Prüfe die Verbindung und deine Freigabe. ' + error.message;
  } finally {
    opening = false;
    render();
  }
}

async function importWeb(bytes) {
  if (!syncStore || state.dirty || state.syncRecord?.operation) throw new Error('Bitte zuerst abgleichen.');
  const original = state.doc;
  if (original && !await confirmDialog('Haushalt ersetzen?', 'Die geprüften Daten ersetzen den gemeinsamen Stand. Die bisherige Revision bleibt erhalten.', 'Ersetzen', { danger: true })) return;
  await syncLock(async () => {
    if (original !== state.doc) throw new Error('Der Haushalt hat sich verändert.');
    document.body.inert = true;
    try {
      const result = await importHousehold(bytes, state.syncRecord, syncStore, cloud);
      showSyncedCassette(result.record, result.opened);
    } finally { document.body.inert = false; }
  });
  await retrySync();
}

function webMenu() {
  openDialog(`<h2>Gemeinsamer Haushalt</h2>
    <p>${esc(syncStatus || 'Bestätigte Änderungen werden automatisch gespeichert.')}</p>
    <div class="buttons-row">
      ${state.doc ? '<button data-action="save-as">Kopie exportieren</button><button data-action="web-import">Kassette importieren …</button>' : ''}
      <button data-action="add-key">Weiteren Passkey hinzufügen</button>
      <button data-action="web-sync">Jetzt abgleichen</button>
      <a href="/connect" target="_blank" rel="noopener noreferrer">Chat-Zugriffe widerrufen</a>
      ${state.syncRecord?.operation ? '<button data-action="sync-versions">Fassungen vergleichen</button>' : ''}
    </div>
    <p>Lokale Daten bleiben in diesem Browserprofil. Verwende am Arbeitsplatz ein persönliches Profil.</p>
    <div class="dialog-buttons"><button data-action="sync-logout">Abmelden</button><button data-action="close-dialog">Schliessen</button></div>`);
}
let syncBackups = [];
let syncStatus = '';

function syncLock(job) {
  if (nativeBridge) return nativeBridge.lock(job);
  if (!navigator.locks) throw new Error('Dieser Browser unterstützt den sicheren Kassettenabgleich nicht.');
  return navigator.locks.request(`budget-abgleich:${syncUrl}`, job);
}

function sameRevision(left, right) {
  return Boolean(left && right && left.revision === right.revision && left.operation === right.operation);
}

function showSyncedCassette(record, opened) {
  setDocument(opened);
  state.syncRecord = record;
  render();
}

// Keep the confirmed edit immutable while the bridge writes the preceding generation.
let workingSaving = 0;
let workingError = null;
async function saveWorking() {
  if (!state.doc || (state.syncRecord && !state.dirty)) return;
  const source = state.doc;
  const snapshot = canonical(source);
  const attachments = new Map(state.attachments);
  workingSaving++;
  workingError = null;
  updateChip();
  try {
    await syncLock(async () => {
      if (state.doc !== source || (state.syncRecord && !state.dirty)) return;
      const working = await syncStore.read();
      if (state.syncRecord ? !sameRevision(working, state.syncRecord) : working) {
        if (web) throw new Error('Der Haushalt wurde in einem anderen Tab geändert. Exportiere deine Kopie vor dem Neuladen.');
        throw new Error('Der Arbeitsordner enthält eine andere Fassung. Sichere deine Änderungen über «Kassette exportieren».');
      }
      if (state.problems.length) throw new Error('Bitte zuerst die gemeldeten Kassettenfehler prüfen.');
      const record = pendingCassette(await writeCassette(snapshot, await completeAttachments(snapshot, attachments)), working?.revision ?? 0);
      if (state.doc !== source) return;
      await syncStore.save(record);
      if (state.doc?.id !== source.id) return;
      state.syncRecord = record;
      if (state.doc === source) {
        state.dirty = false;
        state.dirtySince = null;
        removeDraft(source.id);
        render();
      }
    });
    if (!state.dirty) void retrySync();
  } catch (error) {
    if (state.doc !== source) return;
    workingError = error.message;
    render();
    if (!dialog.open) showMessage('Nicht lokal gesichert', [workingError]);
  } finally {
    workingSaving--;
    updateChip();
  }
}

async function syncDialog(message = syncStatus) {
  if (web) return webMenu();
  const working = await syncStore.read();
  syncBackups = await syncStore.backups();
  const signedIn = cloud?.signedIn();
  openDialog(`<h2>Arbeitsfassung und Abgleich</h2>
    <p>${nativeBridge ? 'Lokaler BagIt-Arbeitsordner auf diesem Mac.' : 'Arbeitsfassung im Browser-Speicher (IndexedDB), kein BagIt-Ordner.'}</p>
    ${nativeBridge?.workingPath ? `<p>${esc(nativeBridge.workingPath)}</p>` : ''}
    ${!cloud ? '<p>Cloud-Abgleich noch nicht eingerichtet.</p>' : ''}
    <p class="dialog-text">${esc(message || (cloud && working?.operation
      ? 'Die Kassette ist lokal gesichert. Der Abgleich steht noch aus.'
      : 'Eine gemeinsame Haushaltskassette mit mehreren Töpfen.'))}</p>
    <div class="dialog-buttons">
      ${working ? '<button type="button" data-action="sync-open">Lokale Fassung öffnen</button>' : ''}
      ${signedIn ? `<button type="button" class="primary" data-action="sync-now">Jetzt abgleichen</button>
        <button type="button" data-action="sync-logout">Abmelden</button>
        ${!working && state.doc ? '<button type="button" data-action="sync-start">Diese Kassette synchronisieren</button>' : ''}`
        : cloud ? '<button type="button" class="primary" data-action="sync-login">Mit Passkey anmelden</button>' : !working && state.doc ? '<button type="button" class="primary" data-action="sync-start">Im lokalen BagIt-Ordner speichern</button>' : ''}
    </div>
    ${working?.operation && signedIn ? '<p><button type="button" data-action="sync-versions">Bei Konflikt Fassungen vergleichen</button></p>' : ''}
    ${syncBackups.length ? `<h3>Lokale Sicherungen</h3><ul>${syncBackups.map((backup) =>
      `<li><button type="button" data-action="sync-export-backup" data-id="${esc(backup.id)}">${esc(dayAndClock(backup.savedAt))} herunterladen</button></li>`).join('')}</ul>` : ''}
    <div class="dialog-buttons"><button type="button" data-action="close-dialog">Schliessen</button></div>`, { wide: true });
}

let loggingIn = false;
async function syncLogin() {
  if (loggingIn) return;
  loggingIn = true;
  try {
    await cloud.passkeyLogin(nativeBridge);
    closeDialog();
    if (web) return enterWeb();
    await retrySync();
    await syncDialog('Angemeldet. Du kannst jetzt abgleichen.');
  } finally { loggingIn = false; }
}

function enroll() {
  if (!web || location.origin !== ORIGIN || macRequest) return;
  openDialog(`<h2>Ersten Passkey einrichten</h2>
    <form id="enrollment" autocomplete="off">
      <p>Nur auf deinem eigenen Gerät. Das Startpasswort erhältst du bei der Freischaltung. Es wird nach der Einrichtung ersetzt.</p>
      <label class="field">E-Mail<input type="email" name="email" required></label>
      <label class="field">Startpasswort<input name="password" type="password" autocomplete="off" required></label>
      <p role="alert"></p>
      <div class="dialog-buttons"><button type="button" data-action="close-dialog">Abbrechen</button>
      <button type="submit" class="primary">Weiter</button></div>
    </form>`, { onClose: () => cloud.cancelEnrollment() });
  const form = $('#enrollment');
  const button = form.querySelector('[type=submit]');
  let ready = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    const notice = form.querySelector('[role=alert]');
    try {
      if (!ready) {
        const email = form.elements.email;
        const password = form.elements.password;
        const pending = cloud.beginEnrollment(email.value.trim(), password.value);
        password.value = '';
        await pending;
        if (!form.isConnected) return cloud.cancelEnrollment();
        email.readOnly = true;
        password.disabled = true;
        password.parentElement.hidden = true;
        ready = true;
        notice.textContent = 'Konto geprüft. Bestätige den Passkey auf deinem Gerät.';
        button.textContent = 'Passkey erstellen';
      } else {
        await cloud.finishEnrollment();
        closeDialog();
        openDialog(`<h2>Passkey eingerichtet</h2><p>Das Startpasswort wurde ersetzt. Prüfe jetzt die Anmeldung.</p>
          <button class="primary" data-action="sync-login">Mit Passkey anmelden</button>`);
      }
    } catch (error) { notice.textContent = error.message; }
    finally { button.disabled = false; }
  });
}

async function openLocalSync() {
  if (!(await mayDiscard())) return;
  const record = await syncStore.read();
  if (!record) return;
  const opened = await checkedCassette(record.bytes);
  closeDialog();
  showSyncedCassette(record, opened);
}

async function startSync() {
  const source = state.doc;
  if (!source) return;
  const attachments = new Map(state.attachments);
  await syncLock(async () => {
    if (await syncStore.read()) throw new Error('In diesem Browser ist schon eine Kassette für den Abgleich geöffnet.');
    const remote = cloud ? await cloud.read() : { revision: 0 };
    if (remote.revision !== 0) throw new Error('In der Cloud liegt bereits eine Kassette. Öffne diese über «Jetzt abgleichen».');
    if (state.problems.length) throw new Error('Speichere und prüfe die Kassette vor dem ersten Abgleich.');
    const bytes = await writeCassette(source, attachments);
    const opened = await checkedCassette(bytes);
    if (state.doc !== source) throw new Error('Die geöffnete Kassette wurde inzwischen geändert.');
    const record = pendingCassette(bytes, 0);
    await syncStore.save(record);
    showSyncedCassette(record, opened);
  });
  await retrySync();
  await syncDialog();
}

async function syncNow() {
  if (state.dirty || state.doc && !state.syncRecord) {
    if (!(await confirmDialog('Kassette abgleichen', 'Die lokale Arbeitsfassung wird geöffnet. Möchtest du die aktuelle Ansicht verlassen? Exportiere ungespeicherte Änderungen vorher.', 'Abgleichen'))) return;
  }
  const original = state.doc;
  await syncLock(async () => {
    const working = await syncStore.read();
    const outcome = await exchangeCassette(working, cloud);
    if (outcome.record && (outcome.status === 'sent' || state.doc === original)) await syncStore.save(outcome.record);
    if (state.doc !== original) return;
    const record = outcome.record ?? working;
    if (record) showSyncedCassette(record, outcome.opened ?? await checkedCassette(record.bytes));
    syncStatus = outcome.status === 'conflict' ? 'Versionskonflikt. Beide Fassungen sind erhalten.'
      : record ? 'Abgleich abgeschlossen.' : 'In der Cloud ist noch keine Kassette. Öffne oder erstelle zuerst eine Kassette.';
  });
  await syncDialog();
}

async function retrySync() {
  if (!syncStore || !cloud?.signedIn() || !navigator.onLine) return;
  try {
    await syncLock(async () => {
      const working = await syncStore.read();
      if (!working?.operation) return;
      const outcome = await exchangeCassette(working, cloud, { pull: false });
      if (outcome.status === 'conflict') {
        conflict = true;
        updateChip();
        syncStatus = 'Versionskonflikt. Beide Fassungen sind erhalten.';
      } else {
        conflict = false;
        await syncStore.save(outcome.record);
        if (sameRevision(working, state.syncRecord)) {
          state.syncRecord = outcome.record;
          updateChip();
        }
        syncStatus = 'Abgleich abgeschlossen.';
      }
    });
  } catch (error) {
    syncStatus = `Änderungen lokal gesichert. ${error.message}`;
  }
  $('#sync-button').title = syncStatus;
}

// A confirmed local MCP operation replaces the immutable generation. Leave
// edits and dialogs alone, even if they were started while reading the bag.
async function refreshLocalHousehold() {
  const source = state.doc;
  const idle = () => source && state.doc === source && state.syncRecord && !state.dirty &&
    !workingSaving && !workingError && !dialog.open;
  if (!idle()) return;
  try {
    await syncLock(async () => {
      if (!idle()) return;
      const latest = await syncStore.read();
      if (!latest || sameRevision(latest, state.syncRecord)) return;
      const opened = await checkedCassette(latest.bytes);
      if (!idle() || opened.doc.id !== source.id) return;
      const selected = state.potId;
      showSyncedCassette(latest, opened);
      if (opened.doc.pots.some(p=>p.id===selected)) {
        state.potId = selected;
        render();
      }
    });
  } catch {
    $('#sync-button').title = 'Lokale Fassung konnte nicht neu geladen werden. Arbeitsordner prüfen.';
  }
}

async function backgroundSync() {
  if (nativeBridge && !cloud) return refreshLocalHousehold();
  await retrySync();
  if (!syncStore || !cloud?.signedIn() || !navigator.onLine || state.dirty || dialog.open) return;
  if (!state.syncRecord) {
    if (web && !state.doc) await syncLock(async () => {
      const workspace = await openHousehold(cloud, webDatabase, true);
      if (workspace.record && !state.doc && !dialog.open) {
        syncStore = workspace.store;
        showSyncedCassette(workspace.record, workspace.opened);
      }
    }).catch(error => { syncStatus = error.message; });
    return;
  }
  const original = state.doc;
  try {
    await syncLock(async () => {
      const working = await syncStore.read();
      if (working?.operation || !sameRevision(working, state.syncRecord)) return;
      if (web) {
        const head = await cloud.read();
        if (head.revision === working.revision) return;
        const workspace = await openHousehold(cloud, webDatabase, true);
        if (workspace.record && state.doc === original && !state.dirty && !dialog.open) {
          syncStore = workspace.store;
          showSyncedCassette(workspace.record, workspace.opened);
        }
        return;
      }
      const outcome = await exchangeCassette(working, cloud);
      if (outcome.status !== 'received' || state.doc !== original || state.dirty || dialog.open) return;
      await syncStore.save(outcome.record);
      if (state.doc !== original || state.dirty || dialog.open) return;
      showSyncedCassette(outcome.record, outcome.opened);
      syncStatus = 'Cloud-Stand vollständig geprüft und übernommen.';
    });
  } catch (error) { syncStatus = `Lokaler Stand bleibt erhalten. ${error.message}`; }
}

async function syncVersions() {
  const working = await syncStore.read();
  if (!working?.operation) return syncDialog();
  const remote = await syncLock(() => remoteCassette(cloud));
  if (remote.revision === working.revision) return syncDialog('Kein Versionskonflikt. Wähle «Jetzt abgleichen».');
  openDialog(`<h2>Zwei Fassungen des Haushalts</h2>
    <p>Lokale Fassung auf Basis von Revision ${working.revision}. In der Cloud liegt Revision ${remote.revision}.</p>
    <p>Vor dem Wechsel sichern wir die lokale Fassung zusätzlich in diesem Browser. Bei einem Upload bleibt die bisherige Cloud-Fassung im Cloud-Verlauf.</p>
    <div class="dialog-buttons">
      <button type="button" id="export-local-version">Lokale Fassung herunterladen</button>
      <button type="button" id="export-cloud-version">Cloud-Fassung herunterladen</button>
    </div>
    <div class="dialog-buttons">
      <button type="button" data-action="close-dialog">Abbrechen</button>
      <button type="button" data-action="sync-use-cloud">Cloud-Fassung übernehmen</button>
      <button type="button" data-action="sync-use-local">Lokale Fassung hochladen</button>
    </div>`, { wide: true });
  $('#export-local-version').onclick = () => download(working.bytes, 'budget-lokal.budget', 'application/octet-stream');
  $('#export-cloud-version').onclick = () => download(remote.bytes, 'budget-cloud.budget', 'application/octet-stream');
  for (const button of dialog.querySelectorAll('[data-action^="sync-use-"]')) {
    button.dataset.revision = remote.revision;
    button.dataset.operation = working.operation;
  }
}

async function resolveSync(choice, { revision, operation }) {
  if (!(await mayDiscard())) return;
  const original = state.doc;
  await syncLock(async () => {
    const working = await syncStore.read();
    const remote = await remoteCassette(cloud);
    if (working?.operation !== operation || remote.revision !== Number(revision) || state.doc !== original) {
      throw new Error('Eine Fassung hat sich geändert. Öffne den Vergleich erneut.');
    }
    await syncStore.backup(working);
    const record = choice === 'cloud'
      ? { bytes: remote.bytes, revision: remote.revision, operation: null }
      : pendingCassette(working.bytes, remote.revision);
    await syncStore.save(record);
    if (state.doc === original) showSyncedCassette(record, choice === 'cloud' ? remote.opened : await checkedCassette(record.bytes));
    conflict = false;
    syncStatus = choice === 'cloud' ? 'Cloud-Fassung übernommen.' : 'Lokale Fassung für den Abgleich vorgemerkt.';
  });
  if (choice === 'local') await retrySync();
  await syncDialog();
}

// ---------------------------------------------------------------- actions

const actions = {
  'web-retry': enterWeb,
  'web-sync': async () => { closeDialog(); await backgroundSync(); },
  'web-import': () => { closeDialog(); return openFile(); },
  'web-create': async () => importWeb(await writeCassette(emptyDoc('Haushalt'))),
  sync: () => syncDialog(),
  'sync-login': syncLogin,
  'mac-confirm': () => confirmMac(macRequest),
  'enroll': enroll,
  'add-key': async () => { await cloud.addPasskey(); showMessage('Passkey hinzugefügt', []); },
  'sync-logout': async () => {
    if (web && (state.dirty || workingSaving)) return showMessage('Bitte zuerst sichern', ['Die Änderung ist noch nicht gesichert.']);
    await syncLock(async () => {
      try { await cloud.signOut(); } catch { /* The local session has already been removed. */ }
    });
    if (web) {
      document.body.replaceChildren();
      location.reload();
      return;
    }
    await syncDialog('Abgemeldet. Die lokale Kassette bleibt auf diesem Gerät.');
  },
  'sync-open': openLocalSync,
  'sync-start': () => {
    if (!nativeBridge) return startSync();
    closeDialog();
    return saveWorking();
  },
  'sync-now': syncNow,
  'sync-versions': syncVersions,
  'sync-use-cloud': (data) => resolveSync('cloud', data),
  'sync-use-local': (data) => resolveSync('local', data),
  'sync-export-backup': ({ id }) => {
    const backup = syncBackups.find((version) => version.id === id);
    if (backup) download(backup.bytes, 'budget-sicherung.budget', 'application/octet-stream');
  },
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
  drafts: draftsDialog,
  async 'draft-switch'() {
    if (draftEnabled()) {
      clearTimeout(draftTimer);
      await draftStore.clear().catch((error) => console.error(error));
      settings.set('draft', 'off');
      Object.assign(state, { drafts: [], draftSavedAt: null, draftError: null });
    } else {
      try {
        await draftStore.list();
      } catch (error) {
        showMessage('Entwurf nicht möglich', ['Dieser Browser lässt den Speicher für Entwürfe nicht zu (etwa im privaten Fenster).', String(error.message ?? error)]);
        return;
      }
      settings.set('draft', 'on');
      if (!draftEnabled()) {
        showMessage('Entwurf nicht möglich', ['Die Einstellung liess sich nicht merken; der Browser erlaubt keinen Speicher für diese Seite.']);
        return;
      }
      flushDraft();
    }
    render();
    await draftsDialog();
  },
  async 'restore-draft'({ id }) {
    const record = state.drafts.find((draft) => draft.id === id);
    if (!record || !(await mayDiscard())) return;
    try {
      const { doc, attachments, problems, fileName, dirtySince } = await openDraft(record);
      closeDialog();
      setDocument({ doc, attachments, fileName, problems, dirty: true, dirtySince });
      flushDraft();
      await loadDrafts();
    } catch (error) {
      showMessage('Entwurf nicht geöffnet', [error.message ?? String(error)], error.details?.slice(0, 20) ?? []);
    }
  },
  async 'delete-draft'({ id }) {
    const record = state.drafts.find((draft) => draft.id === id);
    if (!record || !(await confirmDialog('Entwurf verwerfen', `Der Entwurf «${record.title}» wird gelöscht. Die ungespeicherten Änderungen darin sind dann weg.`, 'Verwerfen', { danger: true }))) return;
    await draftStore.remove(id);
    await loadDrafts();
    render();
    if (!state.doc) return;
    await draftsDialog();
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
  'add-item': () => itemForm(null),
  'edit-item': ({ id }) => itemForm(id),
  'rename-group': ({ id }) =>
    openForm({
      title: 'Gruppe',
      extras: moveExtras((dir) => moveGroup(id, dir)),
      fields: [{ name: 'name', label: 'Name der Gruppe', type: 'text', value: id, required: true }],
      onSubmit: ({ name }) => change((doc) => { for (const item of doc.items) if (item.group === id) item.group = name; }),
    }),
  'open-case':({id})=>{detailId=id||null; render(); window.scrollTo(0,0);},
  'case-report':({id})=>{
    Object.assign(state.report,{scope:'statement/'+id,short:false,from:'',until:'',mode:'none',settings:{}});
    state.view='report'; render(); window.scrollTo(0,0);
  },
  'sub-case':({id})=>statementForm(null,state.potId,id),
  'copy-case':({id})=>copyForm(id),
  'select-pot': ({ id }) => {
    detailId=null;
    state.potId = id;
    state.areaFilter = null;
    render();
  },
  'add-pot': () => potForm(null),
  archives:()=>{archiveOpen=!archiveOpen; render();},
  statement:({id,pot})=>statementForm(id,pot),
  archive:async ({id})=>{
    const p=find('pots',id);
    if(!p.archived && !await confirmDialog('Topf archivieren?',p.name+' · Saldo CHF '+formatAmount(potBalance(state.doc,id))+' · Planungen '+state.doc.plan.filter(r=>r.pot===id).length+'. Alle Daten bleiben erhalten.','Archivieren')) return;
    archiveOpen=false;
    state.areaFilter=null;
    change(doc=>{doc.pots.find(row=>row.id===id).archived=!p.archived;});
  },
  'edit-pot': ({ id }) => potForm(id),
  'add-journal': () => journalForm(null),
  'edit-journal': ({ id }) => journalForm(id),
  'add-plan': () => planForm(null),
  'edit-plan': ({ id }) => planForm(id),
  'report-reset': ()=>render(),
  'new-series': ({legacy})=>seriesForm(legacy==='yes'),
  occurrence: ({id,on})=>occurrenceForm(id,on),
  'end-series': ({id})=>endSeries(id),
  'add-text': ({ pot }) => textForm(null, pot),
  'edit-text': ({ id }) => textForm(id, find('texts', id).pot),
  reconcile: reconcileForm,
  'filter-area': ({ area }) => {
    state.areaFilter = state.areaFilter === area ? null : area;
    render();
  },
  'add-wish': () => wishForm(null),
  'edit-wish': ({ id }) => wishForm(id),
  'download-attachment': ({ table, entry, sha }) => viewAttachment(table, entry, sha, true),
  'view-attachment': ({ table, entry, sha }) => viewAttachment(table, entry, sha),
  'csv-budget': () => download(budgetCsv(state.doc), `${defaultFileName().replace(EXTENSION, '')}-budgetposten.csv`, 'text/csv;charset=utf-8'),
  'csv-journal': ({ id }) => {
    const pot = find('pots', id);
    const slug = pot.name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    download(journalCsv(state.doc, id), `journal-${slug || 'topf'}.csv`, 'text/csv;charset=utf-8');
  },
  async preview() {
    const {scope,from,until,settings,mode}=state.report;
    if(from && until && from>until) throw Error('Zeitraum prüfen.');
    if(mode!=='files') return;
    const article=document.querySelector('article.report');
    const cache=state.attachments;
    const fragment=await annex(period(state.doc,scope,from,until).files.filter(f=>['pdf','png','jpg','jpeg','webp'].includes(f.ext)),async hash=>{
      if(!cache.has(hash) && web) cache.set(hash,await verifiedBlob(hash,cloud.get));
      return cache.get(hash);
    },settings);
    if(!article.isConnected) throw Error('Bericht geändert. Bitte erneut öffnen.');
    article.querySelectorAll('.annex').forEach(node=>node.remove());
    article.append(fragment);
  },
  async print() {
    await actions.preview();
    updatePageStyle();
    if(nativeBridge) await nativeBridge.request('print',{});
    else window.print();
  },
};

document.addEventListener('click', (event) => {
  const element = event.target.closest('[data-action]');
  if (!element || element.disabled) return;
  const {action}=element.dataset;
  const locked=['sub-case','copy-case','add-text','edit-text','add-journal','edit-journal','add-plan','edit-plan','reconcile','new-series','end-series','occurrence','add-wish','edit-wish','statement','edit-pot'];
  if(locked.includes(action) && find('pots',state.potId)?.archived) {
    showMessage('Archiv',['Zum Bearbeiten bitte den Topf reaktivieren.']);
    return;
  }
  Promise.resolve(actions[element.dataset.action]?.(element.dataset)).catch((error) => {
    console.error(error);
    showMessage('Fehler', [String(error.message ?? error)]);
  });
});

// Cmd-S (Ctrl-S) saves; with Shift it is "Speichern unter". Without a cassette the browser keeps its own meaning.
document.addEventListener('keydown', (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 's' || !state.doc) return;
  event.preventDefault();
  if (!dialog.open) void save(event.shiftKey);
});

// Rows open their detail view with Enter or Space as well.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const element = event.target;
  if (!(element instanceof HTMLElement) || !element.matches('tr[data-action], section[data-action], .text[data-action]')) return;
  event.preventDefault();
  element.click();
});

// Controls of the report.
document.addEventListener('change', (event) => {
  const { id } = event.target;
  if(event.target.dataset.layout) state.report.settings[event.target.dataset.layout]=event.target.value;
  else if(['report-from','report-until','report-mode'].includes(id)) state.report[id.slice(7)]=event.target.value;
  else if(id==='report-short') state.report.short=event.target.checked;
  else if (id === 'report-scope') state.report.scope = event.target.value;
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
$('#app-version').textContent = VERSION_LABEL;
if (web) {
  document.body.classList.add('web');
  for (const button of document.querySelectorAll('.bar-actions button:not(#sync-button)')) button.hidden = true;
  const version=$('#app-version');
  version.textContent='v'+VERSION;
  version.title='Aktuell geladene Webversion';
  $('.bar-actions').prepend(version);
  $('#sync-button').textContent = 'Haushalt und Konto';
  $('#save-state').setAttribute('role', 'status');
  $('#sync-footer').textContent = 'Finanzwerkstatt · Privater Haushalt';
}
if (syncUrl) {
  $('header.bar').hidden = false;
  $('footer.foot').hidden = false;
}
if (syncStore || web) {
  $('#sync-button').hidden = false;
  $('#sync-footer').hidden = false;
  $('#local-footer').hidden = true;
  if (nativeBridge) {
    document.body.classList.add('mac');
    $('#save-state').setAttribute('role', 'status');
    globalThis.budgetAction = action => {
      if (dialog.open) return;
      if (['auto', 'dark', 'light'].includes(action)) return applyTheme(action);
      if (action === 'save-as' && !state.doc) return showMessage('Keine Kassette geöffnet', ['Öffne zuerst ein Budget.']);
      document.querySelector(`header [data-action="${action}"]`)?.click();
    };
    $('#sync-footer').textContent = 'Gespeichert wird im lokalen BagIt-Arbeitsordner. Cloud-Abgleich erfolgt nur bei eingerichteter Verbindung.';
  }
  window.addEventListener('online', backgroundSync);
  window.addEventListener('focus', backgroundSync);
  if (cloud) setInterval(backgroundSync, 30_000);
}

// "#beispiel" opens the invented example right away, "#beispiel-bericht" its report (for showing and for print tests).
if (web) {
  // A hidden tab must never restore the financial view from the back-forward cache after logout.
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  if (!macRequest && location.origin === ORIGIN && cloud.signedIn()) void enterWeb();
  else render();
} else if (location.hash.startsWith('#beispiel')) {
  if (location.hash === '#beispiel-bericht') state.view = 'report';
  else if (location.hash === '#beispiel-toepfe') state.view = 'pots';
  buildExample(sha256Hex).then((example) => {
    setDocument({ ...example });
    document.documentElement.dataset.ready = 'true';
  });
} else {
  render();
  document.documentElement.dataset.ready = 'true';
  if (draftEnabled()) loadDrafts().then(() => { if (!state.doc) render(); });
  if (syncStore) syncStore.read().then(async (record) => {
    if (!record) return;
    const opened = await checkedCassette(record.bytes);
    if (state.doc || dialog.open) return;
    showSyncedCassette(record, opened);
    await retrySync();
  }).catch((error) => {
    $('#sync-button').title = error.message;
  });
}

// Native close protection uses the same unsaved flag as the browser warning.
globalThis.budgetCanClose = () => !state.dirty && !workingSaving;

if ($('meta[name="budget-offline-shell"]') && 'serviceWorker' in navigator && ['https:', 'http:'].includes(location.protocol)) {
  const workers=navigator.serviceWorker;
  if(web){
    const ask=()=>workers.controller?.postMessage('shell-version');
    const button=document.createElement('button');
    button.type='button';
    button.hidden=true;
    $('#app-version').after(button);
    button.onclick=()=>{
      if(dialog.open) return;
      if(state.dirty || workingSaving || workingError || state.syncRecord?.operation)
        return showMessage('Bitte zuerst abgleichen',['Sobald die Änderungen synchronisiert sind, kannst du die neue Version laden.']);
      location.reload();
    };
    workers.addEventListener('message',event=>{
      const next=event.data?.shellVersion;
      if(event.source!==workers.controller || typeof next!=='string' || !/^\d+\.\d+\.\d+$/.test(next)) return;
      button.textContent='v'+next+' laden';
      button.hidden=next===VERSION;
    });
    workers.addEventListener('controllerchange',ask);
    workers.ready.then(registration=>{
      ask();
      let checked=Date.now();
      function check(){
        if(document.hidden || !navigator.onLine || Date.now()-checked<60000) return;
        checked=Date.now();
        registration.update().catch(()=>{});
      }
      document.addEventListener('visibilitychange',check);
      window.addEventListener('focus',check);
      setInterval(check,300000);
    });
  }
  workers.register('./sw.js', { updateViaCache: 'none' }).catch(error => console.error('Offline-Oberfläche nicht eingerichtet:', error));
}
