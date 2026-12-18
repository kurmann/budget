-- FW-API-20261218. Apply after file-sync.sql. No grants are created by default.
begin;
create table budget_files.client_grants (
  project uuid, user_id uuid, client_id text check (length(client_id) between 1 and 255),
  permission text check (permission in ('pots.read','plans.read','plans.create')),
  expires_at timestamptz not null,
  primary key(project,user_id,client_id,permission),
  foreign key(project,user_id) references budget_files.members(project,user_id) on delete cascade
);
alter table budget_files.client_grants enable row level security;
revoke all on budget_files.client_grants from public, anon, authenticated;
create function public.budget_grants(actor uuid, project uuid, client text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(g.permission order by g.permission), '[]'::jsonb)
  from budget_files.client_grants g
  where g.user_id=$1 and g.project=$2 and g.client_id=$3 and g.expires_at > now()
$$;
revoke all on function public.budget_grants(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.budget_grants(uuid,uuid,text) to service_role;
commit;
