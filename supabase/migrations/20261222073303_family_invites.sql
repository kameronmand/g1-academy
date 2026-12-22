-- The owner issues unique invitation cards offline. Only hashes are retained.
create table academy.invites (
  digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
  handle text not null unique check (handle ~ '^[a-z0-9-]{6,36}$'),
  alias text not null unique check (length(alias) between 1 and 40),
  supervisor boolean not null default false,
  expires_at timestamptz not null default (now() + interval '30 days')
);
alter table academy.invites enable row level security;
revoke all on academy.invites from public, anon, authenticated;
create policy private_invites on academy.invites for all to authenticated using (false) with check (false);

-- Service-only lookup. No API role can choose the alias or the privilege level.
grant usage on schema academy to service_role;
grant select on academy.invites to service_role;
create function public.g1_invite_handle(code_digest text) returns text
language sql stable security invoker set search_path='' as $$
 select handle from academy.invites where digest=code_digest and expires_at>now()
$$;
revoke all on function public.g1_invite_handle(text) from public, anon, authenticated;
grant execute on function public.g1_invite_handle(text) to service_role;

-- Only a trusted Admin API call can set app metadata. User metadata is ignored.
-- Consume the invite and create membership in the same Auth transaction.
create function academy.activate() returns trigger
language plpgsql security definer set search_path='' as $$
declare card academy.invites;
begin
 delete from academy.invites
 where handle || '@g1.example.invalid' = new.email and expires_at>now()
 returning * into card;
 if not found then raise exception 'Unavailable invitation'; end if;
 insert into academy.members(id,alias,supervisor) values(new.id,card.alias,card.supervisor);
 return new;
end $$;
revoke all on function academy.activate() from public,anon,authenticated;
create trigger g1_activate after insert on auth.users for each row
 when (new.raw_app_meta_data->>'g1_activation' = 'true')
 execute function academy.activate();
