-- Run in a transaction, always roll back. Synthetic records, no credentials.
insert into auth.users(id) select ('10000000-0000-4000-8000-00000000000'||i)::uuid from generate_series(1,4) i;
insert into academy.members(id,alias,supervisor)
select ('10000000-0000-4000-8000-00000000000'||i)::uuid,'test-'||i,i=3 from generate_series(1,3) i;
select set_config('test.keys',(select jsonb_object_agg(key,correct)::text from academy.bank),true);
set local role authenticated;
do $$
declare
 a text:='10000000-0000-4000-8000-000000000001';
 b text:='10000000-0000-4000-8000-000000000002';
 sup text:='10000000-0000-4000-8000-000000000003';
 keymap jsonb:=current_setting('test.keys')::jsonb;
 s jsonb; r jsonb; packet jsonb; k text; result jsonb; i int;
begin
 perform set_config('request.jwt.claim.sub',a,true);
 begin perform 1 from academy.sessions; raise exception 'Direct read'; exception when insufficient_privilege then null; end;
 begin update academy.members set supervisor=true; raise exception 'Escalation'; exception when insufficient_privilege then null; end;
 begin perform public.g1(jsonb_build_object('action','load','student',b)); raise exception 'Cross read'; exception when raise_exception then if sqlerrm<>'Access denied' then raise; end if; end;
 s:=public.g1(jsonb_build_object('action','start','release','reviewed-2026-12-24','mode','Mock','id',gen_random_uuid()))->'sessions'->0;
 if jsonb_array_length(s->'ids')<>40 then raise exception 'Size'; end if;
 for i in 0..39 loop
   k:=s->'ids'->>i;
   packet:=jsonb_build_object('action','save','q',k,'id',s->>'id','rev',i,'to',least(39,i+1),'choice',
    case when i<35 then keymap->>k when keymap->>k='a' then 'b' else 'a' end,'score',40);
   r:=public.g1(packet)->'sessions'->0;
   if r->'answers'->k ? 'ok' or r->>'score' is not null then raise exception 'Early grading'; end if;
   if i=0 and public.g1(packet)->'sessions'->0<>r then raise exception 'Replay'; end if;
 end loop;
 result:=public.g1(packet||'{"action":"finish","rev":40}') ->'sessions'->0->'score';
 if result is distinct from '{"signs":20,"rules":15,"total":35,"missing":0,"passed":false}'::jsonb then raise exception 'Score %',result; end if;
 perform set_config('request.jwt.claim.sub',b,true);
 if public.g1('{"action":"load"}')->'sessions'<>'[]'::jsonb then raise exception 'Leak'; end if;
 perform set_config('request.jwt.claim.sub',sup,true);
 if public.g1(jsonb_build_object('action','load','student',a))->'sessions'->0->'score' is distinct from result then raise exception 'Supervisor'; end if;
 begin perform public.g1(packet); raise exception 'Supervisor write'; exception when raise_exception then if sqlerrm<>'Read only' then raise; end if; end;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
 begin perform public.g1('{"action":"load"}'); raise exception 'Uninvited'; exception when raise_exception then if sqlerrm not like 'Ask your administrator%' then raise; end if; end;
end $$;
reset role;
select 'isolation, role checks, replay, 20+15 fail' as verified;

-- Simulate inadvertent privileges in this rollback-only transaction.
grant select on all tables in schema academy to authenticated;
grant update on academy.members, academy.sessions to authenticated;
insert into academy.sessions (id,learner,mode,ids,clock,seconds,settings,started)
values (gen_random_uuid(),'10000000-0000-4000-8000-000000000002','Learn','{on-001@1}','Off',0,'',1);
set local role authenticated;
do $$
declare
 a uuid:='10000000-0000-4000-8000-000000000001';
 b uuid:='10000000-0000-4000-8000-000000000002';
 sup uuid:='10000000-0000-4000-8000-000000000003';
 person uuid;
begin
 foreach person in array array[a,b] loop
   perform set_config('request.jwt.claim.sub',person::text,true);
   if (select count(*) from academy.members) <> 1 or not exists(select from academy.members where id=person)
      or (select count(*) from academy.sessions) <> 1 or exists(select from academy.sessions where learner<>person)
      or exists(select from academy.bank) then raise exception 'Learner RLS'; end if;
   update academy.members set supervisor=true;
   if found then raise exception 'Role escalation'; end if;
 end loop;
 perform set_config('request.jwt.claim.sub',sup::text,true);
 if (select count(*) from academy.members where id in(a,b)) <> 2
    or (select count(distinct learner) from academy.sessions where learner in(a,b)) <> 2
    or exists(select from academy.bank) then raise exception 'Admin RLS'; end if;
 update academy.sessions set rev=rev+1;
 if found then raise exception 'Admin write'; end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
 if exists(select from academy.members) or exists(select from academy.sessions) then raise exception 'Unenrolled read'; end if;
end $$;
reset role;
select 'RLS with simulated grants passed' as verified;

-- Pausing an account preserves data but blocks reads and actions on an old token.
update academy.members set enabled=false where id='10000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare
 a text:='10000000-0000-4000-8000-000000000001';
 sup text:='10000000-0000-4000-8000-000000000003';
begin
 perform set_config('request.jwt.claim.sub',a,true);
 begin perform public.g1('{"action":"load"}'); raise exception 'Paused account'; exception when raise_exception then if sqlerrm not like 'Ask your administrator%' then raise; end if; end;
 if exists(select from academy.sessions) or exists(select from academy.members) then raise exception 'Paused member visible'; end if;
 perform set_config('request.jwt.claim.sub',sup,true);
 if exists(select from academy.sessions where learner=a::uuid)
    or exists(select from jsonb_array_elements(public.g1('{"action":"load"}')->'people') x where x->>'id'=a)
    or public.g1(jsonb_build_object('action','load','student',a))->'sessions' <> '[]'::jsonb
 then raise exception 'Paused records visible'; end if;
end $$;
reset role;
select 'Paused memberships isolated' as verified;
