-- Allow short assigned usernames. Password validation is separate in Auth.
alter table academy.invites
  drop constraint invites_handle_check,
  add constraint invites_handle_check check (handle ~ '^[a-z0-9-]{5,36}$');
