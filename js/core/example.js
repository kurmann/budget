// A neutral, invented example. Nothing in here is real.

import { FORM } from './schema.js?v=0.11.0';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function base64Bytes(base64) {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

/** Returns { doc, attachments } with fixed ids, so that the example is the same every time. */
export function exampleCassette() {
  const png = base64Bytes(PNG_BASE64);
  const doc = {
    form: FORM,
    id: '01BEISP1ELBUDGET0000000000',
    title: 'Beispielhaushalt',
    currency: 'CHF',
    income: [
      { id: 'inc-lohn', name: 'Nettolohn', amount: 600000, rhythm: 'month', note: '' },
      { id: 'inc-13', name: '13. Monatslohn', amount: 600000, rhythm: 'year', note: 'einmal im Jahr' },
    ],
    items: [
      { id: 'it-miete', group: 'Wohnen', name: 'Miete', amount: 180000, rhythm: 'month', note: '' },
      { id: 'it-strom', group: 'Wohnen', name: 'Strom und Wasser', amount: 12000, rhythm: 'month', note: '' },
      { id: 'it-internet', group: 'Wohnen', name: 'Internet und Telefon', amount: 8000, rhythm: 'month', note: '' },
      { id: 'it-essen', group: 'Haushalt', name: 'Lebensmittel', amount: 25000, rhythm: 'week', note: 'Wocheneinkauf' },
      { id: 'it-ausfluege', group: 'Haushalt', name: 'Ausflüge', amount: 5000, rhythm: 'week', note: '' },
      { id: 'it-kleider', group: 'Haushalt', name: 'Kleider', amount: 15000, rhythm: 'month', note: '' },
      { id: 'it-kk', group: 'Versicherungen', name: 'Krankenkasse', amount: 90000, rhythm: 'month', note: '' },
      { id: 'it-hausrat', group: 'Versicherungen', name: 'Hausrat und Haftpflicht', amount: 48000, rhythm: 'year', note: '' },
      { id: 'it-steuern', group: 'Steuern', name: 'Steuern', amount: 900000, rhythm: 'year', note: 'Schätzung' },
      { id: 'it-oev', group: 'Mobilität', name: 'Abonnement öffentlicher Verkehr', amount: 300000, rhythm: 'year', note: '' },
      { id: 'it-topf', group: 'Töpfe', name: 'Topf Anschaffungen', amount: 30000, rhythm: 'month', note: 'Einzahlung in den Topf' },
      { id: 'it-ferien', group: 'Töpfe', name: 'Topf Ferien', amount: 40000, rhythm: 'month', note: '' },
    ],
    pots: [
      { id: 'pot-anschaffungen', name: 'Anschaffungen', monthlyDeposit: 30000, goal: 150000, note: 'Möbel, Geräte, Haushalt' },
      { id: 'pot-ferien', name: 'Ferien', monthlyDeposit: 40000, goal: null, note: '' },
    ],
    journal: [
      { id: 'j-001', pot: 'pot-anschaffungen', date: '2026-07-01', what: 'Budget Juli', area: 'Einzahlung', in: 30000, out: 0, note: '', attachments: [] },
      { id: 'j-002', pot: 'pot-anschaffungen', date: '2026-08-01', what: 'Budget August', area: 'Einzahlung', in: 30000, out: 0, note: '', attachments: [] },
      { id: 'j-003', pot: 'pot-anschaffungen', date: '2026-08-22', what: 'Regal fürs Arbeitszimmer', area: 'Möbel', in: 0, out: 24000, note: '', attachments: [] },
      { id: 'j-004', pot: 'pot-anschaffungen', date: '2026-09-01', what: 'Budget September', area: 'Einzahlung', in: 30000, out: 0, note: '', attachments: [] },
      { id: 'j-005', pot: 'pot-anschaffungen', date: '2026-10-01', what: 'Budget Oktober', area: 'Einzahlung', in: 30000, out: 0, note: '', attachments: [] },
      { id: 'j-006', pot: 'pot-anschaffungen', date: '2026-10-17', what: 'Waschmaschine', area: 'Geräte', in: 0, out: 129000, note: 'ersetzt das alte Gerät', attachments: [], dates: [{ label: 'Bestellt', date: '2026-10-05' }, { label: 'Geliefert', date: '2026-10-17' }, { label: 'Garantie bis', date: '2028-10-17' }] },
      { id: 'j-007', pot: 'pot-anschaffungen', date: '2026-11-01', what: 'Budget November', area: 'Einzahlung', in: 30000, out: 0, note: '', attachments: [] },
      { id: 'j-008', pot: 'pot-anschaffungen', date: '2026-11-14', what: 'Pfannenset', area: 'Haushalt', in: 0, out: 18000, note: '', attachments: [] },
      { id: 'j-101', pot: 'pot-ferien', date: '2026-10-01', what: 'Budget Oktober', area: 'Einzahlung', in: 40000, out: 0, note: '', attachments: [] },
      { id: 'j-102', pot: 'pot-ferien', date: '2026-11-01', what: 'Budget November', area: 'Einzahlung', in: 40000, out: 0, note: '', attachments: [] },
      { id: 'j-103', pot: 'pot-ferien', date: '2026-11-20', what: 'Anzahlung Ferienwohnung', area: 'Unterkunft', in: 0, out: 30000, note: '', attachments: [] },
      { id: 'j-104', pot: 'pot-ferien', date: '2026-11-30', what: 'Abgleich', area: 'Abgleich', in: 0, out: 0, note: 'Saldo stimmte', attachments: [] },
    ],
    plan: [
      { id: 'p-001', pot: 'pot-anschaffungen', month: '2026-12', what: 'Budget Dezember', in: 30000, out: 0, open: false, deposit: true, note: '' },
      { id: 'p-002', pot: 'pot-anschaffungen', month: '2026-12', what: 'Verkauf altes Velo', in: 15000, out: 0, open: true, deposit: false, note: 'Annahme, noch nicht verkauft' },
      { id: 'p-003', pot: 'pot-anschaffungen', month: '2027-01', what: 'Budget Januar', in: 30000, out: 0, open: false, deposit: true, note: '' },
      { id: 'p-004', pot: 'pot-anschaffungen', month: '2027-02', what: 'Budget Februar', in: 30000, out: 0, open: false, deposit: true, note: '' },
      { id: 'p-005', pot: 'pot-anschaffungen', month: '2027-02', what: 'Staubsauger', in: 0, out: 35000, open: false, deposit: false, note: '', area: 'Geräte', dates: [{ label: 'Angebot gültig bis', date: '2027-01-31' }] },
      { id: 'p-006', pot: 'pot-anschaffungen', month: '2027-03', what: 'Budget März', in: 30000, out: 0, open: false, deposit: true, note: '' },
      { id: 'p-101', pot: 'pot-ferien', month: '2026-12', what: 'Budget Dezember', in: 40000, out: 0, open: false, deposit: true, note: '' },
    ],
    wishes: [
      { id: 'w-001', pot: 'pot-anschaffungen', what: 'Neuer Esstisch', estimate: 120000, status: 'Idee', note: '', area: 'Möbel' },
      { id: 'w-002', pot: 'pot-anschaffungen', what: 'Sonnenschirm für den Balkon', estimate: null, status: 'Idee', note: 'Preis noch offen' },
    ],
    texts: [
      { id: 't-001', pot: '', kind: 'principle', title: 'Zuerst die Töpfe', text: 'Die Einzahlung in die Töpfe geht vor allem anderen weg.\n\nWas am Monatsende übrig ist, gehört dem Haushalt.', source: '' },
      { id: 't-002', pot: '', kind: 'quote', title: '', text: 'Wer jeden Monat ein wenig zurücklegt, muss nicht jedes Jahr sparen.', source: 'Haushaltsregel, erfunden' },
      { id: 't-003', pot: 'pot-anschaffungen', kind: 'explanation', title: 'Wofür der Topf da ist', text: 'Möbel, Geräte und Haushaltsdinge ab etwa 100 Franken. Kleineres läuft über das Haushaltsbudget.', source: '' },
    ],
  };
  return { doc, png };
}

/** The example with one tiny invented image attached as a receipt. Needs a SHA-256 function. */
export async function buildExample(sha256Hex) {
  const { doc, png } = exampleCassette();
  const sha256 = await sha256Hex(png);
  doc.journal.find((entry) => entry.id === 'j-006').attachments.push({ sha256, ext: 'png', name: 'beleg-waschmaschine.png' });
  return { doc, attachments: new Map([[sha256, png]]) };
}
