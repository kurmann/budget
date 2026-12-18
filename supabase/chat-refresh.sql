-- FW-PLATTFORM-20261218. Apply once after chat.sql. No existing session opts in.
begin;
alter table budget_files.chat_sessions
  add column renewable boolean not null default false,
  add column refresh_hash text unique,
  add column idle_until timestamptz;
create table budget_files.spent_refresh (
  hash text primary key,
  family text not null references budget_files.chat_sessions(code_hash) on delete cascade
);
create index spent_family on budget_files.spent_refresh(family);
alter table budget_files.spent_refresh enable row level security;
revoke all on budget_files.spent_refresh from public, anon, authenticated;
create or replace function public.budget_chat(op text, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  s budget_files.chat_sessions;
begin
  if op in ('approve','revoke') then
    delete from budget_files.chat_sessions where coalesce(idle_until,valid_until,code_until)<=now()
      or (project=(args->>'project')::uuid and user_id=(args->>'actor')::uuid
        and ((op='revoke' and args->>'client' is null) or client_id=args->>'client'));
    if op='approve' then
      insert into budget_files.chat_sessions(code_hash,project,user_id,client_id,redirect_uri,challenge,can_plan,renewable)
      values (args->>'code',(args->>'project')::uuid,(args->>'actor')::uuid,args->>'client',
              args->>'redirect',args->>'challenge',(args->>'write')::boolean,coalesce((args->>'renew')::boolean,false));
    end if;
    return 'true'::jsonb;
  elsif op='exchange' then
    update budget_files.chat_sessions set
      refresh_hash=case when renewable then args->>'next' end,
      idle_until=case when renewable and args->>'next' is not null then now()+interval '90 days' end,
      token_hash=args->>'token',valid_until=now()+interval '15 minutes'
      where code_hash=args->>'code' and client_id=args->>'client' and redirect_uri=args->>'redirect'
        and challenge=args->>'challenge' and code_until>now() and token_hash is null returning * into s;
  elsif op='refresh' then
    -- Serialize rotations. A repeated spent token invalidates the entire family.
    select * into s from budget_files.chat_sessions
      where refresh_hash=args->>'refresh' and client_id=args->>'client'
        and project=(args->>'project')::uuid and idle_until>now() for update;
    if not found then
      delete from budget_files.chat_sessions where client_id=args->>'client'
        and project=(args->>'project')::uuid and code_hash in
        (select family from budget_files.spent_refresh where hash=args->>'refresh');
      return 'null'::jsonb;
    end if;
    insert into budget_files.spent_refresh values(s.refresh_hash,s.code_hash);
    update budget_files.chat_sessions set refresh_hash=args->>'next',
      token_hash=args->>'token',valid_until=now()+interval '15 minutes',
      idle_until=now()+interval '90 days' where code_hash=s.code_hash;
  elsif op='resolve' then
    select * into s from budget_files.chat_sessions
      where token_hash=args->>'token' and valid_until>now();
  end if;
  if s.user_id is null then return 'null'::jsonb; end if;
  return jsonb_build_object('actor',s.user_id,'client',s.client_id,'project',s.project,'write',s.can_plan,'renew',s.refresh_hash is not null);
end;
$$;
revoke all on function public.budget_chat(text,jsonb) from public, anon, authenticated;
grant execute on function public.budget_chat(text,jsonb) to service_role;
commit;
