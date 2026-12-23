-- The immutable concept stays on each version. Grouping can evolve separately.
alter table academy.bank add column study_group text;

create or replace function academy.command(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me academy.members; target academy.members; s academy.sessions; t bigint;
 act text:=p->>'action'; k text; a jsonb; correct_choice text; prev boolean;
 keys text[]; sec int; timer text; pos int; nxt int; people jsonb:='[]'; history jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into me from academy.members where id=auth.uid() and enabled;
 if not found then raise exception 'Ask your administrator for Academy access'; end if;
 if me.supervisor then
  if act is distinct from 'load' then raise exception 'Read only'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'alias',alias) order by alias),'[]') into people
   from academy.members where enabled and not supervisor;
  select * into target from academy.members where enabled and not supervisor and
    id=coalesce((p->>'student')::uuid,(people->0->>'id')::uuid) for update;
 else
  if p ? 'student' then raise exception 'Access denied'; end if;
  select * into target from academy.members where id=me.id and enabled for update;
  if not found then raise exception 'Ask your administrator for Academy access'; end if;
 end if;
 t:=floor(extract(epoch from clock_timestamp())*1000);
 select * into s from academy.sessions where learner=target.id and ended is null for update;
 if s.deadline<=t then
   perform academy.finish(s,t);
   s.id:=null;
 elsif s.clock='Each' then
   pos:=((t-s.started)/(1000*s.seconds))::int;
   if pos>s.idx then
    update academy.sessions set idx=pos,rev=rev+1 where id=s.id returning * into s;
   end if;
 end if;
 if act='start' and s.id is null and not exists
   (select from academy.sessions where learner=me.id and id=(p->>'id')::uuid) then
   timer:=p->>'clock'; sec:=(p->>'seconds')::int;
   if p->>'mode'='Mock' then
    timer:='Off'; sec:=0;
    -- Use every unseen key in each section before repeating the oldest.
    -- Separate selection from display order so repeats are not predictable.
    with exposure as (
      select seen.key,max(h.started) as last_seen
      from academy.sessions h cross join lateral unnest(h.ids) as seen(key)
      where h.learner=me.id and h.mode='Mock' group by seen.key
    ), candidates as (
      select b.key,b.section,coalesce(b.study_group,b.concept) as objective,e.last_seen
      from academy.bank b left join exposure e on e.key=b.key
      where b.current_version
    ), variants as (
      select *,row_number() over (w order by last_seen nulls first,random()) as variant,
        count(*) filter(where last_seen is null) over w as remaining,
        max(last_seen) over w as recent
      from candidates window w as (partition by section,objective)
    ), sizes as (
      select section,count(distinct objective) as objectives from candidates group by section
    ), ranked as (
      select key,section,row_number() over(partition by section order by
        case when objectives>=20 then remaining end desc,
        last_seen nulls first,
        case when objectives>=20 then recent end nulls first,random()) as n
      from variants join sizes using (section) where objectives<20 or variant=1
    )
    select array_agg(key order by section desc,random()) into keys from ranked where n<=20;
    if cardinality(keys) is distinct from 40 then raise exception 'Mock unavailable'; end if;
   else
    keys:=array(select jsonb_array_elements_text(p->'ids'));
    if cardinality(keys) not between 1 and 100 or
      (select count(*) from academy.bank where current_version and key=any(keys))<>cardinality(keys)
      then raise exception 'Refresh the question bank'; end if;
   end if;
   if (timer='Off')<>(sec=0) or (p->>'mode'='Learn' and timer<>'Off') or
    (p->>'mode'='Timed' and timer='Off') then raise exception 'Invalid clock'; end if;
   insert into academy.sessions(id,learner,mode,ids,clock,seconds,settings,started,deadline)
    values((p->>'id')::uuid,me.id,p->>'mode',keys,timer,sec,coalesce(p->>'settings',''),t,
    case when timer<>'Off' then t+1000::bigint*sec*(case when timer='Each' then cardinality(keys) else 1 end) end);
 elsif act='bookmark' then
    k:=p->>'q';
    if not exists(select from academy.bank where key=k) then raise exception 'Unknown question'; end if;
    update academy.members set bookmarks=case when (p->>'on')::boolean then array_append(array_remove(bookmarks,k),k)
      else array_remove(bookmarks,k) end where id=me.id returning * into target;
 elsif act in ('save','finish') and s.id=(p->>'id')::uuid and s.rev=(p->>'rev')::int then
    k:=s.ids[s.idx+1];
    if k is distinct from p->>'q' then raise exception 'Stale question'; end if;
    a:=coalesce(s.answers->k,'{}');
    if p ? 'choice' then
     if p->>'choice' is null or p->>'choice' not in ('a','b','c','d') or (s.mode='Learn' and a ? 'choice')
       then raise exception 'Invalid answer'; end if;
     select correct into correct_choice from academy.bank where key=k;
     select exists(select from academy.sessions where learner=me.id and ended is not null and answers ? k) into prev;
     a:=a||jsonb_build_object('choice',p->>'choice','at',t,'prior',prev);
     if s.mode='Learn' then a:=a||jsonb_build_object('ok',correct_choice=p->>'choice'); end if;
    end if;
    if p->>'confidence' in ('Guessed','Unsure','Confident') and not (s.mode='Learn' and a ? 'choice') then
      a:=a||jsonb_build_object('confidence',p->>'confidence');
    end if;
    if p ? 'flag' then a:=a||jsonb_build_object('flag',(p->>'flag')::boolean); end if;
    a:=a||jsonb_build_object('ms',least(t-s.started,coalesce((a->>'ms')::bigint,0)+
      greatest(0,least(coalesce((p->>'ms')::int,0),60000))));
    nxt:=coalesce((p->>'to')::int,s.idx);
    if nxt<0 or nxt>=cardinality(s.ids) or (s.clock='Each' and nxt<>s.idx) then raise exception 'Invalid position'; end if;
    update academy.sessions set answers=jsonb_set(answers,array[k],a),idx=nxt,rev=rev+1
     where id=s.id returning * into s;
    if act='finish' then perform academy.finish(s,t); end if;
 end if;
 select coalesce(jsonb_agg(to_jsonb(h) order by h.started desc),'[]') into history
 from academy.sessions h where learner=target.id;
 return jsonb_build_object('now',t,'supervisor',me.supervisor,'people',people,'alias',target.alias,
    'student',target.id,'bookmarks',target.bookmarks,'sessions',history);
end $$;
