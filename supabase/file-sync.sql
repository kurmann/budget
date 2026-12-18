-- FW-DATEISYNC-20261218. New protocol, separate from the old ZIP pilot.
-- Run once in the intended project. It does NOT migrate or remove legacy data.
begin;
create schema budget_files;
revoke all on schema budget_files from public, anon, authenticated;
create table budget_files.projects (
  id uuid primary key, title text not null, document_id text,
  revision integer not null default 0 check (revision >= 0)
);
create table budget_files.members (
  project uuid references budget_files.projects(id),
  user_id uuid references auth.users(id), primary key (project, user_id)
);
create table budget_files.objects (
  project uuid references budget_files.projects(id),
  hash text check (hash ~ '^[a-f0-9]{64}$'),
  size bigint not null check (size between 0 and 52428800),
  primary key (project, hash)
);
create table budget_files.operations (
  project uuid references budget_files.projects(id),
  operation uuid, expected integer not null, directory jsonb not null,
  status text not null check (status in ('saved','conflict')),
  revision integer not null, author uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (project, operation)
);
-- All tables inaccessible from browser REST; no direct Storage policies either.
alter table budget_files.projects enable row level security;
alter table budget_files.members enable row level security;
alter table budget_files.objects enable row level security;
alter table budget_files.operations enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('budget-files', 'budget-files', false, 52428800);

create function public.budget_file_api(actor uuid, project uuid, action text, value jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p budget_files.projects%rowtype;
  previous budget_files.operations%rowtype;
  result jsonb;
  outcome text;
  item jsonb;
begin
  if not exists (select 1 from budget_files.members m where m.project = $2 and m.user_id = $1) then
    raise exception 'Member required' using errcode = '42501';
  end if;
  if action = 'authorize' then return 'true'::jsonb; end if;
  if action = 'have' then
    if jsonb_typeof(value->'hashes') <> 'array' or jsonb_array_length(value->'hashes') > 10000 then raise exception 'Invalid hashes'; end if;
    return coalesce((select jsonb_agg(o.hash) from budget_files.objects o
      where o.project = $2 and o.hash in (select jsonb_array_elements_text(value->'hashes'))), '[]');
  end if;
  if action = 'register' then
    insert into budget_files.objects values ($2, value->>'hash', (value->>'size')::bigint)
      on conflict do nothing;
    if not exists (select 1 from budget_files.objects o where o.project = $2 and o.hash = value->>'hash' and o.size = (value->>'size')::bigint) then raise exception 'Object mismatch'; end if;
    return 'true'::jsonb;
  end if;
  if action = 'head' then
    select * into p from budget_files.projects where id = $2;
    select jsonb_build_object('revision', p.revision, 'directory', o.directory)
      into result from (select 1) dummy left join budget_files.operations o
      on o.project = $2 and o.status = 'saved' and o.revision = p.revision;
    return result;
  end if;
  if action = 'history' then
    return coalesce((select jsonb_agg(jsonb_build_object('operation',o.operation,'revision',o.revision,
      'expected',o.expected,'status',o.status,'created_at',o.created_at) order by o.created_at desc)
      from budget_files.operations o where o.project = $2), '[]');
  end if;
  if action = 'revision' then
    select jsonb_build_object('directory',o.directory,'revision',o.revision,'status',o.status)
      into result from budget_files.operations o where o.project = $2 and o.operation = (value->>'operation')::uuid;
    if result is null then raise exception 'Unknown operation'; end if;
    return result;
  end if;
  if action <> 'commit' then raise exception 'Unknown action'; end if;
  -- Serializes only publication within this project, not uploads.
  select * into p from budget_files.projects where id = $2 for update;
  select * into previous from budget_files.operations o where o.project = $2 and o.operation = (value->>'operation')::uuid;
  if found then
    if previous.expected <> (value->>'expected')::integer or previous.directory <> value->'directory' then raise exception 'Operation reused'; end if;
    return jsonb_build_object('status',previous.status,'revision',previous.revision);
  end if;
  if value->'directory'->>'form' <> 'budget-files/1' or jsonb_array_length(value->'directory'->'files') not between 1 and 10000 then raise exception 'Invalid directory'; end if;
  for item in select jsonb_array_elements(value->'directory'->'files') loop
    if not exists (select 1 from budget_files.objects o where o.project = $2
      and o.hash = item->>'sha256' and o.size = (item->>'size')::bigint) then raise exception 'Upload incomplete'; end if;
  end loop;
  if p.document_id is not null and p.document_id <> value->>'document_id' then raise exception 'Different document'; end if;
  outcome := case when p.revision = (value->>'expected')::integer then 'saved' else 'conflict' end;
  if outcome = 'saved' then
    update budget_files.projects set revision = revision + 1, document_id = value->>'document_id' where id = $2 returning * into p;
  end if;
  insert into budget_files.operations(project,operation,expected,directory,status,revision,author)
    values ($2,(value->>'operation')::uuid,(value->>'expected')::integer,value->'directory',outcome,p.revision,$1);
  return jsonb_build_object('status',outcome,'revision',p.revision);
end;
$$;
revoke all on function public.budget_file_api(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.budget_file_api(uuid,uuid,text,jsonb) to service_role;
commit;
