#!/usr/bin/env node
// Checks a budget cassette exactly as the app does when opening it.
//
//   node tools/check-cassette.mjs datei.budgetkassette
//
// Silent and exit code 0 if everything is in order; otherwise the deviations on stderr and exit code 1.
// With --json the data is written to stdout as one JSON object.

import { readFile } from 'node:fs/promises';

import { readCassette } from '../js/core/cassette.js';

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith('--'));
if (!file) {
  console.error('Aufruf: node tools/check-cassette.mjs [--json] datei.budgetkassette');
  process.exit(2);
}
try {
  const { doc, problems } = await readCassette(new Uint8Array(await readFile(file)));
  if (args.includes('--json')) console.log(JSON.stringify(doc, null, 2));
  for (const problem of problems) console.error(problem);
  process.exit(problems.length ? 1 : 0);
} catch (error) {
  console.error(`Fehler: ${error.message}`);
  for (const detail of error.details ?? []) console.error(`  ${detail}`);
  process.exit(1);
}
