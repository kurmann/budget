-- FW-API-20261218. Closed client list, short-lived delegations, no refresh tokens.
begin;
create table budget_files.chat_sessions (
  code_hash text primary key,
  project uuid not null, user_id uuid not null,
  client_id text not null, redirect_uri text not null, challenge text not null,
  can_plan boolean not null,
  code_until timestamptz not null default now()+interval '90 seconds',
  token_hash text unique, valid_until timestamptz,
  foreign key(project,user_id) references budget_files.members(project,user_id) on delete cascade
);
alter table budget_files.chat_sessions enable row level security;
revoke all on budget_files.chat_sessions from public, anon, authenticated;
create function public.budget_chat(op text, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  s budget_files.chat_sessions;
begin
  if op in ('approve','revoke') then
    delete from budget_files.chat_sessions where coalesce(valid_until,code_until)<=now()
      or (project=(args->>'project')::uuid and user_id=(args->>'actor')::uuid
        and (op='revoke' or client_id=args->>'client'));
    if op='approve' then
      insert into budget_files.chat_sessions(code_hash,project,user_id,client_id,redirect_uri,challenge,can_plan)
      values (args->>'code',(args->>'project')::uuid,(args->>'actor')::uuid,args->>'client',
              args->>'redirect',args->>'challenge',(args->>'write')::boolean);
    end if;
    return 'true'::jsonb;
  elsif op='exchange' then
    update budget_files.chat_sessions set token_hash=args->>'token',valid_until=now()+interval '15 minutes'
      where code_hash=args->>'code' and client_id=args->>'client' and redirect_uri=args->>'redirect'
        and challenge=args->>'challenge' and code_until>now() and token_hash is null returning * into s;
  elsif op='resolve' then
    select * into s from budget_files.chat_sessions
      where token_hash=args->>'token' and valid_until>now();
  end if;
  if s.user_id is null then return 'null'::jsonb; end if;
  return jsonb_build_object('actor',s.user_id,'client',s.client_id,'project',s.project,'write',s.can_plan);
end;
$$;
revoke all on function public.budget_chat(text,jsonb) from public, anon, authenticated;
grant execute on function public.budget_chat(text,jsonb) to service_role;
commit;
