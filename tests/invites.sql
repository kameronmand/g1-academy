insert into academy.invites (digest,handle,alias,supervisor,expires_at) values
 (repeat('a',64),'alpha','Test invite',false,now()+interval '1 day'),
 (repeat('b',64),'fixture-expired','Test expired',true,now()-interval '1 day');
set local role authenticated;
do $$begin
 begin perform public.g1_invite_handle(repeat('a',64)); raise exception 'Lookup leak'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
do $$begin
 if public.g1_invite_handle(repeat('a',64)) is distinct from 'alpha'
   or public.g1_invite_handle(repeat('b',64)) is not null then raise exception 'Lookup'; end if;
end $$;
reset role;
do $$
declare uid uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,raw_user_meta_data) values(uid,'alpha@g1.example.invalid','{"g1_activation":true,"supervisor":true}');
 if exists(select from academy.members where id=uid) then raise exception 'Forged user metadata'; end if;
 delete from auth.users where id=uid;
 insert into auth.users(id,email) values(uid,'alpha@g1.example.invalid');
 update auth.users set raw_app_meta_data='{"g1_activation":true}' where id=uid;
 if not exists(select from academy.members where id=uid and not supervisor and alias='Test invite')
  or exists(select from academy.invites where handle='alpha') then raise exception 'Claim failed'; end if;
 delete from auth.users where id=uid;
 begin
   insert into auth.users(id,email) values(uid,'alpha@g1.example.invalid');
 update auth.users set raw_app_meta_data='{"g1_activation":true}' where id=uid;
   raise exception 'Replay allowed';
 exception when raise_exception then if sqlerrm<>'Unavailable invitation' then raise; end if; end;
end $$;
select 'Invitations passed' as verified;
do $$
begin
 begin
   insert into academy.invites (digest,handle,alias) values(repeat('c',64),'abcd','Too short');
   raise exception 'Four-character handle accepted';
 exception when check_violation then null; end;
end $$;
