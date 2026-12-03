import test from 'node:test';
import assert from 'node:assert/strict';

import { balanceSeries, columnChart, francs, monthShort } from '../js/core/figures.js';
import { reportHtml } from '../js/core/report.js';
import { exampleCassette } from '../js/core/example.js';

const example = () => exampleCassette().doc;

test('Abbildung: Saldo je Monat, gebucht und geplant', () => {
  const series = balanceSeries(example(), 'pot-anschaffungen');
  assert.deepEqual(series.map((entry) => `${entry.label}:${entry.value}:${entry.dashed ? 'Plan' : 'Ist'}`), [
    'Jul 26:30000:Ist', 'Aug 26:36000:Ist', 'Sep 26:66000:Ist', 'Okt 26:-33000:Ist', 'Nov 26:-21000:Ist',
    'Dez 26:24000:Plan', 'Jan 27:54000:Plan', 'Feb 27:49000:Plan', 'Mär 27:79000:Plan',
  ]);
  assert.deepEqual(balanceSeries({ ...example(), journal: [], plan: [] }, 'pot-anschaffungen'), []);
  assert.equal(monthShort('2027-03'), 'Mär 27');
  assert.equal(francs(170050), "1'701");
  assert.equal(francs(-21000), '−210');
});

test('Abbildung: Säulendiagramm ohne Inline-Stile, Beschriftung ausserhalb des Filters', () => {
  const svg = columnChart(
    [{ label: 'a<b', value: 30000 }, { label: 'c', value: -5000, dashed: true }],
    { goal: 100000, ariaLabel: 'Probe' },
  );
  assert.match(svg, /^<svg class="fig"/);
  assert.doesNotMatch(svg, /style=/);
  assert.equal(svg.match(/<rect /g).length, 2);
  assert.match(svg, /a&lt;b/);
  const group = svg.slice(svg.indexOf('<g filter="url(#wob)">'), svg.indexOf('</g>'));
  assert.doesNotMatch(group, /<text/);
  assert.match(svg, /Saldoziel 1'000/);
});

test('Bericht: Umfang, Stand, Abbildungen nummeriert, Text maskiert', () => {
  const doc = example();
  doc.title = 'Haushalt <Test>';
  const all = reportHtml(doc, { scope: 'all', date: '2026-12-03', pageBreak: true });
  assert.match(all, /Haushalt &lt;Test&gt;/);
  assert.match(all, /<dt>Stand:<\/dt><dd>03\.12\.2026<\/dd>/);
  assert.match(all, /class="report report-breaks"/);
  assert.equal(all.match(/<section class="report-part">/g).length, 3);
  assert.deepEqual(all.match(/Abb\. \d/g), ['Abb. 1', 'Abb. 2', 'Abb. 3']);
  assert.match(all, /Juni 2027/);
  assert.doesNotMatch(all, /style=|<button|<input/);

  const pot = reportHtml(doc, { scope: 'pot-ferien', date: '2026-12-03', pageBreak: false });
  assert.equal(pot.match(/<section class="report-part">/g).length, 1);
  assert.match(pot, /Topf Ferien/);
  assert.doesNotMatch(pot, /Budgetposten|report-breaks/);
  const budget = reportHtml(doc, { scope: 'budget', date: '2026-12-03', pageBreak: true });
  assert.match(budget, /Total Budget/);
  assert.doesNotMatch(budget, /Journal/);
});
