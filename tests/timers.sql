-- As postgres, wrap in BEGIN / ROLLBACK. No passwords or emails.
insert into auth.users(id) values ('20000000-0000-4000-8000-000000000004');
insert into academy.members(id,alias) values ('20000000-0000-4000-8000-000000000004','timer-fixture');
select set_config('test.firstkey',(select min(key) from academy.eligible),true);
select set_config('test.secondkey',(select max(key) from academy.eligible),true);
set local role authenticated;
set local request.jwt.claim.sub='20000000-0000-4000-8000-000000000004';
do $$
declare
 s jsonb; cmd jsonb; k text:=current_setting('test.firstkey');
begin
 s:=public.g1(jsonb_build_object('action','start','release','reviewed-2026-12-24','id',gen_random_uuid(),'mode','Timed','clock','Each','seconds',10,'ids',jsonb_build_array(k,current_setting('test.secondkey'))))->'sessions'->0;
 cmd:=jsonb_build_object('action','save','rev',0,'choice','b','q',k,'id',s->>'id');
 if (public.g1(cmd)->'sessions'->0->'answers'->k) ? 'ok' then raise exception 'Early feedback'; end if;
 perform set_config('test.session',s->>'id',true);
end $$;
reset role;
update academy.sessions set started=started-11000,deadline=deadline-11000 where id=current_setting('test.session')::uuid;
set local role authenticated;
do $$
declare s jsonb;
begin
 s:=public.g1(jsonb_build_object('action','save','rev',1,'choice','a','q',current_setting('test.firstkey'),'id',current_setting('test.session')))->'sessions'->0;
 if s->>'idx' is distinct from '1' or s->'answers'->current_setting('test.firstkey')->>'choice' is distinct from 'b' then raise exception 'Late answer accepted'; end if;
end $$;
reset role;
update academy.sessions set started=started-11000,deadline=deadline-11000 where id=current_setting('test.session')::uuid;
select set_config('test.concept',(select concept from academy.eligible where key=current_setting('test.firstkey')),true);
set local role authenticated;
do $$
declare s jsonb; a jsonb; p jsonb; k text;
begin
 s:=public.g1('{"action":"load"}')->'sessions'->0;
 if s->>'ended' is distinct from s->>'deadline' or s->'score'->>'missing' is distinct from '1' then raise exception 'Expiry'; end if;
 s:=public.g1(jsonb_build_object('action','start','release','reviewed-2026-12-24','id',gen_random_uuid(),'mode','Learn','clock','Off','seconds',0,'goal',1,'filters',jsonb_build_object('concept',current_setting('test.concept'))))->'sessions'->0;
 k:=s->'ids'->>0;
 p:=jsonb_build_object('action','save','q',k,'choice','a','id',s->>'id','rev',0);
 a:=public.g1(p)->'sessions'->0->'answers'->k;
 if a->>'prior' is null or a->>'ok' is null then raise exception 'Missing feedback'; end if;
 begin perform public.g1(p||'{"rev":1,"choice":"b"}'); raise exception 'Regrade'; exception when raise_exception then if sqlerrm<>'Invalid answer' then raise; end if; end;
end $$;
reset role;
select 'deadline, slots, late answer rejection, feedback lock and prior exposure' as verified;
