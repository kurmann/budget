import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { fileService } from '../js/server/file-service.js';

const project = '11111111-1111-4111-8111-111111111111';
const alice = '22222222-2222-4222-8222-222222222222';
const bob = '33333333-3333-4333-8333-333333333333';
const outsider = '44444444-4444-4444-8444-444444444444';

async function environment() {
  const sql = new PGlite();
  await sql.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users (id uuid primary key);
    create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    insert into auth.users values ('${alice}'),('${bob}'),('${outsider}');`);
  await sql.exec(await readFile(new URL('../supabase/file-sync.sql', import.meta.url), 'utf8'));
  await sql.exec(`insert into budget_files.projects(id,title) values ('${project}','Erfundener Haushalt');
    insert into budget_files.members values ('${project}','${alice}'),('${project}','${bob}');`);
  const db = { async call({ actor, project, action, value }) {
    const result = await sql.query('select public.budget_file_api($1::uuid,$2::uuid,$3::text,$4::jsonb) as result', [actor, project, action, JSON.stringify(value)]);
    return result.rows[0].result;
  } };
  const objects = new Map(); const puts = [];
  const storage = {
    async put(p, hash, bytes) { const key = `${p}/${hash}`; if (!objects.has(key)) { objects.set(key, bytes.slice()); puts.push(hash); } },
    async get(p, hash) { const bytes = objects.get(`${p}/${hash}`); if (!bytes) throw new Error('Storage fehlt'); return bytes.slice(); },
  };
  const client = (actor, p = project) => {
    const request = (action, value = {}, body) => fileService({ actor, project: p, action, value, body }, db, storage);
    return { read: () => request('head'), have: hashes => request('have', { hashes }),
      get: hash => request('get', { hash }), put: (hash, bytes) => request('put', { hash }, bytes),
      commit: value => request('commit', value), history: () => request('history'),
      revision: operation => request('revision', { operation }) };
  };
  return { sql, db, client, puts, objects, storage };
}

export { environment, project, alice, bob, outsider };
