#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
: "${BUDGET_PROJECT_ID:?Projektkennung fehlt}"
mkdir -p .local/live
for fn in budget-files budget-api budget-mcp; do
  deno bundle --no-lock --platform deno --external '@modelcontextprotocol/sdk/*' --output ".local/live/$fn.js" "supabase/functions/$fn/index.ts"
done
node --input-type=module <<'JS'
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
const id=process.env.BUDGET_PROJECT_ID;
if(!/^[0-9a-f-]{36}$/.test(id)) throw Error('Projektkennung prüfen');
for(const fn of ['budget-files','budget-api','budget-mcp']){
  const base='.local/live/'+fn;
  const src=readFileSync(base+'.js','utf8').replaceAll('"@modelcontextprotocol/sdk/', '"npm:@modelcontextprotocol/sdk@1.32.3/')
    .replace('Deno.env.get("BUDGET_MCP_PROJECT")',JSON.stringify(id));
  if(fn==='budget-mcp'&&!src.includes(id))throw Error('Projekt fehlt');
  writeFileSync(base+'.txt','// @ts-nocheck\n'+src);
}
copyFileSync('supabase/chat.sql','.local/live/chat.txt');
JS
