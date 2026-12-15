-- One private household per deployment. Run once in a dedicated Supabase project.
begin;

create schema budget_sync;
revoke all on schema budget_sync from public;

create table budget_sync.members (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table budget_sync.head (
  singleton boolean primary key default true check (singleton),
  revision integer not null default 0
);
insert into budget_sync.head default values;

create table budget_sync.versions (
  revision integer primary key check (revision > 0),
  operation uuid not null unique,
  cassette text not null check (length(cassette) between 4 and 5592408),
  saved_at timestamptz not null default now()
);

create function public.budget_cassette_read()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from budget_sync.members where user_id = auth.uid()) then
    raise exception 'Budget member required' using errcode = '42501';
  end if;

  return (
    select pg_catalog.jsonb_build_object(
      'revision', h.revision, 'operation', v.operation, 'cassette', v.cassette
    )
    from budget_sync.head h
    left join budget_sync.versions v on v.revision = h.revision
  );
end;
$$;

create function public.budget_cassette_write(expected integer, operation_id uuid, contents text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_revision integer;
  written_revision integer;
begin
  if not exists (select 1 from budget_sync.members where user_id = auth.uid()) then
    raise exception 'Budget member required' using errcode = '42501';
  end if;
  if expected is null or expected < 0 or operation_id is null or contents is null
     or length(contents) not between 4 and 5592408 then
    raise exception 'Invalid cassette upload' using errcode = '22023';
  end if;

  select revision into current_revision from budget_sync.head for update;
  select revision into written_revision from budget_sync.versions
    where operation = operation_id and cassette = contents;

  if written_revision = current_revision then
    return pg_catalog.jsonb_build_object('status', 'saved', 'revision', current_revision);
  end if;
  if current_revision <> expected or written_revision is not null then
    return pg_catalog.jsonb_build_object('status', 'conflict', 'revision', current_revision);
  end if;

  insert into budget_sync.versions (revision, operation, cassette)
    values (current_revision + 1, operation_id, contents);
  update budget_sync.head set revision = current_revision + 1 where singleton;
  return pg_catalog.jsonb_build_object('status', 'saved', 'revision', current_revision + 1);
end;
$$;

revoke all on function public.budget_cassette_read() from public, anon;
revoke all on function public.budget_cassette_write(integer, uuid, text) from public, anon;
grant execute on function public.budget_cassette_read() to authenticated;
grant execute on function public.budget_cassette_write(integer, uuid, text) to authenticated;

commit;
