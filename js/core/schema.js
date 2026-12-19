// The form "budget/1": JSON Schema (2020-12) for everything under data/, and a small validator
// for exactly the subset of JSON Schema used here. The schema is written into every cassette
// as data/budget.schema.json; it is the one complete description of the data.

export const FORM = 'budget/1';

const id = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{1,63}$' };
const amount = { type: 'integer', minimum: 0 };
const text = { type: 'string' };

// Pieces that several tables share.
const attachmentsProperty = (description) => ({
  type: 'array',
  description,
  items: record('Verweis auf einen Anhang über seine Prüfsumme.', {
    sha256: { type: 'string', pattern: '^[0-9a-f]{64}$', description: 'SHA-256 des Dateiinhalts, zugleich der Dateiname.' },
    ext: { type: 'string', pattern: '^[a-z0-9]{1,8}$', description: 'Dateiendung ohne Punkt, klein geschrieben.' },
    name: { ...text, description: 'Ursprünglicher Dateiname, nur zur Anzeige und zum Herunterladen.' },
  }),
});

const datesProperty = (description) => ({
  type: 'array',
  description,
  items: record('Ein Datum mit Bezeichnung, etwa «Bestellt» oder «Geliefert».', {
    label: { ...text, description: 'Bezeichnung des Datums.' },
    date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Das Datum, JJJJ-MM-TT.' },
  }),
});

function record(description, properties, optional = []) {
  return {
    type: 'object',
    description,
    properties,
    required: Object.keys(properties).filter((key) => !optional.includes(key)),
    additionalProperties: false,
  };
}

export const SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'budget/1',
  title: 'Budgetkassette, Form budget/1',
  description:
    'Beschreibt data/budget.json (dieses Objekt) und je eine Zeile der Dateien data/income.jsonl, ' +
    'data/items.jsonl, data/pots.jsonl, data/journal.jsonl, data/plan.jsonl, data/wishes.jsonl und data/texts.jsonl ' +
    '(siehe $defs, gleicher Name wie die Datei). Alle Beträge sind ganze Zahlen in Rappen ' +
    '(1 Franken = 100 Rappen), nie negativ; ob Geld kommt oder geht, sagt der Schlüssel (in, out). ' +
    'Die Reihenfolge der Zeilen ist die Reihenfolge in der App.',
  type: 'object',
  properties: {
    form: { const: FORM, description: 'Form und Version der Daten. Eine neue Version gibt es nur bei Unverträglichem.' },
    id: {
      type: 'string',
      pattern: '^[0-9A-Za-z][0-9A-Za-z-]{7,63}$',
      description: 'Feste Kennung dieser Kassette (ULID); steht auch als Process-Identifier in bag-info.txt.',
    },
    title: { type: 'string', description: 'Titel des Budgets, frei gewählt.' },
    currency: { type: 'string', pattern: '^[A-Z]{3}$', description: 'Währung aller Beträge, etwa CHF.' },
  },
  required: ['form', 'id', 'title', 'currency'],
  additionalProperties: false,
  $defs: {
    income: record('Eine Einnahme, eine Zeile in data/income.jsonl.', {
      id: { ...id, description: 'Feste Kennung der Einnahme.' },
      name: { ...text, description: 'Bezeichnung, etwa Nettolohn.' },
      amount: { ...amount, description: 'Betrag in Rappen im angegebenen Rhythmus.' },
      rhythm: { enum: ['week', 'month', 'year'], description: 'Rhythmus des Betrags: pro Woche, Monat oder Jahr.' },
      note: { ...text, description: 'Notiz, darf leer sein.' },
    }),
    items: record('Ein Budgetposten, eine Zeile in data/items.jsonl. Posten derselben Gruppe stehen beisammen.', {
      id: { ...id, description: 'Feste Kennung des Postens.' },
      group: { ...text, description: 'Name der Gruppe; die Gruppen erscheinen in der Reihenfolge ihres ersten Postens.' },
      name: { ...text, description: 'Bezeichnung des Postens.' },
      amount: { ...amount, description: 'Betrag in Rappen im angegebenen Rhythmus.' },
      rhythm: {
        enum: ['week', 'month', 'year'],
        description: 'Rhythmus des Betrags. Umgerechnet wird über das Jahr: Woche mal 52, Monat mal 12.',
      },
      note: { ...text, description: 'Notiz, darf leer sein.' },
    }),
    pots: record('Ein Topf, eine Zeile in data/pots.jsonl.', {
      id: { ...id, description: 'Feste Kennung des Topfs; Journal, Planung und Wunschliste verweisen darauf.' },
      name: { ...text, description: 'Name des Topfs.' },
      monthlyDeposit: { ...amount, description: 'Einzahlung pro Monat in Rappen; 0, wenn keine vorgesehen ist.' },
      goal: {
        type: ['integer', 'null'],
        minimum: 0,
        description: 'Saldoziel in Rappen; null, wenn der Topf kein Ziel hat.',
      },
      note: { ...text, description: 'Notiz, darf leer sein.' },
      archived: {type:'boolean'},
      series: {type:'array',items:record('Terminserie im Topf',{
        id,what:text,start:text,until:text,direction:{enum:['in','out']},
        amountMinor:amount,mode:{enum:['review','auto']},unit:{enum:['once','day','week','month']},
        every:{type:'integer',minimum:1},
        changes:{type:'array',items:record('Änderung ab Termin',{on:text,mode:text,amountMinor:amount})},
        exceptions:{type:'array',items:record('Originaltermin und Ausnahme',{
          on:text,type:{enum:['skip','edit','book']},amountMinor:amount,date:text
        },['amountMinor','date'])}
      })},
    }, ['archived','series']),
    journal: record(
      'Eine Buchung, eine Zeile in data/journal.jsonl. Sortiert nach Topf, dann Datum; am selben Tag gilt die Reihenfolge der Zeilen. Der Saldo steht nicht in den Daten, er wird gerechnet.',
      {
        id: { ...id, description: 'Feste Kennung der Buchung.' },
        pot: { ...id, description: 'Kennung des Topfs.' },
        date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Datum der Buchung, JJJJ-MM-TT.' },
        what: { ...text, description: 'Was gebucht wurde.' },
        area: { ...text, description: 'Bereich, frei gewählt; «Einzahlung» kennzeichnet die Einzahlung aus dem Budget.' },
        in: { ...amount, description: 'Eingang in Rappen, 0 wenn keiner.' },
        out: { ...amount, description: 'Ausgang in Rappen, 0 wenn keiner.' },
        note: { ...text, description: 'Notiz, darf leer sein.' },
        attachments: attachmentsProperty('Belege zur Buchung. Die Datei liegt unter data/attachments/<sha256>.<ext>.'),
        statement: id,
        origin: {
          ...text,
          description: 'Feste Kennung der Herkunft, wenn eine andere App die Buchung eingetragen hat; fehlt sonst.',
        },
        dates: datesProperty(
          'Weitere Daten zur Buchung (etwa Rechnung, Lieferung, Garantie bis); das Datum der Buchung steht in date. Fehlt, wenn es keine gibt.',
        ),
      },
      ['origin', 'dates', 'statement'],
    ),
    plan: record(
      'Ein geplanter Eintrag, eine Zeile in data/plan.jsonl. Sortiert nach Topf, dann Monat; im selben Monat gilt die Reihenfolge der Zeilen.',
      {
        id: { ...id, description: 'Feste Kennung des Eintrags.' },
        pot: { ...id, description: 'Kennung des Topfs.' },
        statement: id,
        month: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'Geplanter Monat, JJJJ-MM.' },
        what: { ...text, description: 'Was geplant ist.' },
        in: { ...amount, description: 'Erwarteter Eingang in Rappen, 0 wenn keiner.' },
        out: { ...amount, description: 'Erwarteter Ausgang in Rappen, 0 wenn keiner.' },
        open: { type: 'boolean', description: 'true, wenn der Eintrag noch offen oder eine Annahme ist.' },
        deposit: { type: 'boolean', description: 'true für die geplante Einzahlung aus dem Budget.' },
        note: { ...text, description: 'Notiz, darf leer sein.' },
        area: { ...text, description: 'Bereich innerhalb des Topfs, wie bei der Buchung; fehlt, wenn leer. Geht mit «bezahlt» ins Journal.' },
        dates: datesProperty('Weitere Daten zum Eintrag (etwa Angebot gültig bis); fehlt, wenn es keine gibt.'),
        attachments: attachmentsProperty('Belege zum Eintrag (etwa Offerte); fehlt, wenn es keine gibt. Die Datei liegt unter data/attachments/<sha256>.<ext>.'),
      },
      ['area', 'dates', 'attachments','statement'],
    ),
    wishes: record('Ein Wunsch ohne Termin, eine Zeile in data/wishes.jsonl.', {
      id: { ...id, description: 'Feste Kennung des Wunschs.' },
      pot: { ...id, description: 'Kennung des Topfs.' },
      what: { ...text, description: 'Was gewünscht ist.' },
      estimate: { type: ['integer', 'null'], minimum: 0, description: 'Geschätzter Betrag in Rappen; null, wenn offen.' },
      status: { ...text, description: 'Stand, frei gewählt, etwa Idee.' },
      note: { ...text, description: 'Notiz, darf leer sein.' },
      area: { ...text, description: 'Bereich innerhalb des Topfs, wie bei der Buchung; fehlt, wenn leer.' },
      dates: datesProperty('Weitere Daten zum Wunsch (etwa Angebot gültig bis); fehlt, wenn es keine gibt.'),
      attachments: attachmentsProperty('Belege zum Wunsch (etwa Offerte, Screenshot); fehlt, wenn es keine gibt. Die Datei liegt unter data/attachments/<sha256>.<ext>.'),
    }, ['area', 'dates', 'attachments']),
    texts: record('Ein freier Text, eine Zeile in data/texts.jsonl: Grundsatz, Zitat, Erklärung oder Hinweis zum ganzen Budget oder zu einem Topf.', {
      id: { ...id, description: 'Feste Kennung des Texts.' },
      pot: {
        type: 'string',
        pattern: '^([a-z0-9][a-z0-9-]{1,63})?$',
        description: 'Kennung des Topfs, zu dem der Text gehört; leer für das ganze Budget.',
      },
      kind: { enum: ['principle', 'quote', 'explanation', 'note'], description: 'Art: Grundsatz, Zitat, Erklärung oder Hinweis.' },
      title: { ...text, description: 'Überschrift, darf leer sein.' },
      text: { ...text, description: 'Der Text. Absätze sind durch eine Leerzeile getrennt.' },
      attachments: attachmentsProperty('Dokumente und Belege zum Text oder zur Abrechnung.'),
      statement: {...id,type:['string','null']},
      funding: record('Abrechnung in Rappen, unabhängig vom Journal.', {
        target: {type:['integer','null'],minimum:0}, saved:amount, advanced:amount,
        returned:{type:['integer','null'],minimum:0}, closed:{type:'boolean'}, hidden:{type:'boolean'}
      }),
      source: { ...text, description: 'Quelle oder Urheber, vor allem bei einem Zitat; darf leer sein.' },
    }, ['attachments','funding','statement']),
  },
};

/** The line types and their files, in the fixed order in which they are written. */
export const TABLES = ['income', 'items', 'pots', 'journal', 'plan', 'wishes', 'texts'];

/** Tables that older cassettes of this form do not have; a missing file means empty, without a complaint. */
export const OPTIONAL_TABLES = ['texts'];

/** Keys that are left out of a line while they are empty, so that data without them keeps its bytes. */
export const OMIT_WHEN_EMPTY = {
  journal: ['origin', 'dates', 'statement'],
  plan: ['area', 'dates', 'attachments','statement'],
  wishes: ['area', 'dates', 'attachments'],
};

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

/**
 * Validates a value against a schema. Supports: type, const, enum, pattern, minimum,
 * properties, required, additionalProperties: false, items. Returns a list of messages.
 */
export function validate(schema, value, path = '') {
  const errors = [];
  const where = path || 'Wert';
  if ('const' in schema && value !== schema.const) errors.push(`${where}: erwartet ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${where}: erlaubt sind ${schema.enum.join(', ')}`);
  if (schema.type) {
    const allowed = [].concat(schema.type);
    if (!allowed.includes(typeOf(value))) {
      errors.push(`${where}: erwartet ${allowed.join(' oder ')}, gefunden ${typeOf(value)}`);
      return errors;
    }
  }
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) {
    errors.push(`${where}: «${value}» hat nicht die erwartete Gestalt (${schema.pattern})`);
  }
  if (typeof value === 'number' && 'minimum' in schema && value < schema.minimum) {
    errors.push(`${where}: kleiner als ${schema.minimum}`);
  }
  if (typeOf(value) === 'array' && schema.items) {
    value.forEach((item, index) => errors.push(...validate(schema.items, item, `${where}[${index}]`)));
  }
  if (typeOf(value) === 'object' && schema.properties) {
    for (const key of schema.required ?? []) {
      if (!(key in value)) errors.push(`${where}: Schlüssel «${key}» fehlt`);
    }
    for (const [key, item] of Object.entries(value)) {
      if (schema.properties[key]) errors.push(...validate(schema.properties[key], item, `${path ? `${path}.` : ''}${key}`));
      else if (schema.additionalProperties === false) errors.push(`${where}: unbekannter Schlüssel «${key}»`);
    }
  }
  return errors;
}
