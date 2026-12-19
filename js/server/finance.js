import {checkAccess,Problem,requireThat,UUID,pdfLimit} from './validation.js';
export {checkAccess,Problem,requireThat,UUID,pdfLimit};
import {occurrences,seriesToday,horizon} from '../core/series.js';
import {statement} from '../core/statements.js';
import {summarize} from '../core/budget.js';
import {mutate,listExpenses} from './expenses.js';
import { sha256Hex, writeCassette } from '../core/cassette.js';
import { overview, materialize, uploadRevision } from '../core/file-revision.js';
import { potBalance } from '../core/pots.js';
import { fileService } from './file-service.js';

const encode = value => new TextEncoder().encode(JSON.stringify(value));
const hash = value => sha256Hex(encode(value));
const string = (v, n) => typeof v === 'string' && v.trim() && v.length <= n && !/[\x00-\x1f]/.test(v);


export function checkPlan(input) {
  requireThat(input && typeof input === 'object' && !Array.isArray(input)
    && Object.keys(input).every(k => ['pot','month','what','amountMinor','currency','area','note'].includes(k)));
  requireThat(string(input.pot, 64) && string(input.what, 200)
    && typeof input.month === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(input.month)
    && Number.isSafeInteger(input.amountMinor) && input.amountMinor > 0 && input.currency === 'CHF'
    && (input.note === undefined || string(input.note, 1000))
    && (input.area === undefined || string(input.area, 100)));
}

// ctx is built only by the authenticated adapter, never from a request body.
export function finance(ctx, db, storage) {
  const { actor, project } = ctx;
  const call = (action, value = {}, body) => fileService({ actor, project, action, value, body }, db, storage);
  const files = {
    get: hash => call('get', { hash }),
    have: hashes => call('have', { hashes }),
    put: (hash, bytes) => call('put', { hash }, bytes),
    commit: value => call('commit', value),
  };
  async function read(permission, summary = false) {
    checkAccess(ctx, permission);
    const { revision, directory } = await call('head');
    requireThat(directory, 'household_not_initialized', 409);
    if (summary) return { revision, ...await overview(directory, files.get) };
    const { opened } = await materialize(directory, files.get);
    return { revision, ...opened };
  }
  return {
    async series() {
      const {revision,doc}=await read('series.read',true);
      const today=seriesToday(), through=horizon(today);
      return {revision,currency:doc.currency,today,through,series:doc.pots.flatMap(p=>
        (p.series??[]).map(r=>({...r,pot:p.id,archived:!!p.archived,
          pending:p.archived?[]:occurrences(r,through)})))};
    },
    async budget() {
      const {revision,doc}=await read('budget.read',true);
      const {budgetTotal,incomeTotal,unplanned}=summarize(doc);
      return {revision,currency:doc.currency,items:doc.items,income:doc.income,budgetTotal,incomeTotal,unplanned};
    },
    async statements() {
      const {revision,doc}=await read('statements.read',true);
      return {revision,currency:doc.currency,statements:doc.texts.filter(t=>t.funding).map(t=>statement(doc,t))};
    },
    async expenses() {
      const {revision,doc}=await read('expenses.read', true);
      return {revision,currency:doc.currency,expenses:listExpenses(doc,ctx.permissions)};
    },
    expense(input,options) { return mutate({ctx,files,call,read},input,options); },
    async pots() {
      const { revision, doc } = await read('pots.read', true);
      return { revision, currency: doc.currency, pots: doc.pots.map(({ id, name, archived }) =>
        ({ id, name,...(archived?{archived:true}:{}), balanceMinor: potBalance(doc, id) })) };
    },
    async plans() {
      const { revision, doc } = await read('plans.read', true);
      return { revision, currency: doc.currency, plans: doc.plan.filter(p => p.out > 0 && !p.deposit)
        .map(p => ({ id: p.id, pot: p.pot, month: p.month, what: p.what, amountMinor: p.out,
          open: p.open, receipts: p.attachments?.length ?? 0 })) };
    },
    async plan(input, { key, expected, receipt }) {
      checkAccess(ctx, 'plans.create');
      checkPlan(input);
      requireThat(typeof key === 'string' && UUID.test(key) && Number.isSafeInteger(expected) && expected > 0,
        'revision_and_key_required', 400);
      const refs = [];
      if (receipt) {
        checkAccess(ctx, 'receipts.add');
        const { bytes, name } = receipt;
        requireThat(bytes instanceof Uint8Array && bytes.length <= pdfLimit, 'receipt_too_large', 413);
        requireThat(string(name, 180) && !/[\/\\]/.test(name) && /\.pdf$/i.test(name)
          && new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-'
          && new TextDecoder().decode(bytes.slice(-1024)).includes('%%EOF'), 'invalid_pdf');
        refs.push({ sha256: await sha256Hex(bytes), name: name.normalize('NFC'), ext: 'pdf' });
      }
      const entry = { pot: input.pot, month: input.month, what: input.what.trim(), in: 0, out: input.amountMinor,
        area: input.area?.trim() ?? '', note: input.note?.trim() ?? '', deposit: false, open: true, attachments: refs };
      // Stable identity across retries, including a lost response after commit.
      const h = await hash(['plan/v1', project, actor, ctx.client, key]);
      const operation = [h.slice(0,8),h.slice(8,12),'4'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-');
      const id = 'plan-' + (await hash([operation, expected, entry])).slice(0, 40);
      const result = ({ status, revision }) => ({ status, revision, operation, id, receipts: refs.length });
      async function replay() {
        const previous = (await call('history')).find(o => o.operation === operation);
        if (!previous) return null;
        const snapshot = await call('revision', { operation });
        const { opened } = await materialize(snapshot.directory, files.get);
        requireThat(previous.expected === expected && opened.doc.plan.some(row => row.id === id), 'key_reused', 409);
        return result(snapshot);
      }
      const previous = await replay();
      if (previous) return previous;
      const { revision, doc, attachments } = await read('plans.create');
      if (revision !== expected) {
        const retry = await replay();
        if (retry) return retry;
        throw new Problem(409, 'revision_changed');
      }
      requireThat(doc.currency === input.currency && doc.pots.some(p => !p.archived && p.id === input.pot), 'invalid_pot_or_currency');
      if (receipt) attachments.set(refs[0].sha256, receipt.bytes);
      doc.plan.push({ id, ...entry });
      const bytes = await writeCassette(doc, attachments);
      try {
        return result(await uploadRevision({ bytes, revision, operation }, files));
      } catch (error) {
        const retry = await replay();
        if (retry) return retry;
        throw error;
      }
    },
  };
}
