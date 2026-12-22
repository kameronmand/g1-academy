-- Retain revoked table privileges. If SELECT is ever granted, policies
-- independently restrict reads. Writes still require the scoped command.
create function academy.is_supervisor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from academy.members where id = (select auth.uid()) and supervisor
  )
$$;
revoke all on function academy.is_supervisor() from public, anon, authenticated;
grant execute on function academy.is_supervisor() to authenticated;

create policy member_scope on academy.members for select to authenticated
  using (id = (select auth.uid()) or (not supervisor and (select academy.is_supervisor())));
create policy history_scope on academy.sessions for select to authenticated
  using (learner = (select auth.uid()) or (select academy.is_supervisor()));
create policy private_keys on academy.bank for select to authenticated using (false);
