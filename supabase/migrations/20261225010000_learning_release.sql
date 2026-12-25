-- Additive schema. Original session and key rows remain addressable.
alter table academy.bank
 add column digest text check(digest ~ '^[a-f0-9]{64}$'),
 add column category text,
 add column release text,
 add column legal_hold boolean not null default false,
 add column item jsonb;

alter table academy.sessions
 add column policy text check(policy in ('standard-1','targeted-1','mock-1')),
 add column seed uuid,
 add column release text,
 add column filters jsonb,
 add column goal int check(goal between 1 and 100),
 add column reasons jsonb not null default '{}';

create view academy.eligible as
 select b.* from academy.bank b
 where b.current_version and not b.legal_hold
 and b.concept in (
   select concept from academy.bank where current_version and not legal_hold
   group by concept having count(distinct split_part(key,'@',1)) >= 2
 );
revoke all on academy.eligible from public, anon, authenticated;

create function academy.candidates(learner_id uuid, f jsonb)
returns setof academy.eligible language sql stable set search_path='' as $$
 select q.* from academy.eligible q
 where (coalesce(f->>'category','')='' or f->>'category'=q.category)
 and (coalesce(f->>'concept','')='' or f->>'concept'=q.concept)
 and case coalesce(f->>'pool','Mixed')
 when 'Mixed' then true
 when 'Unseen' then not exists (
    select 1 from academy.sessions s
    cross join lateral jsonb_each(s.answers) a(key,value)
    where s.learner=learner_id and a.value ? 'choice'
      and split_part(a.key,'@',1)=split_part(q.key,'@',1))
 when 'Mistakes' then exists (
    select 1 from academy.sessions s join academy.bank b on b.concept=q.concept
    where s.learner=learner_id and s.answers->b.key->>'ok'='false')
 when 'Weak & due' then exists (
    select 1 from academy.sessions s join academy.bank b on b.concept=q.concept
    where s.learner=learner_id and s.mode='Learn'
      and (s.answers->b.key->>'ok'='false' or
        (s.answers->b.key->>'at')::bigint <= extract(epoch from now())*1000-259200000))
 when 'Bookmarks' then exists (
    select 1 from academy.members m, unnest(m.bookmarks) k
    where m.id=learner_id and split_part(k,'@',1)=split_part(q.key,'@',1))
 else false end
$$;

create function academy.standard_keys(learner_id uuid, f jsonb, session_seed uuid, at_ms bigint, wanted int)
returns text[] language sql stable set search_path='' as $$
 with events as (
   select split_part(k,'@',1) id, q.concept, s.mode, (a->>'at')::bigint at
   from academy.sessions s cross join lateral jsonb_each(s.answers) x(k,a)
   join academy.bank q on q.key=x.k
   where s.learner=learner_id and a ? 'choice' and (a->>'at')::bigint between 0 and at_ms
 ), concepts as (
   select concept, max(at) learned from events where mode='Learn' group by concept
 ), items as (
   select id,max(at) exposed from events group by id
 ), ranked as (
   select q.key, c.learned,
     case when c.learned+259200000<=at_ms then 0 when c.learned is null then 1 else 2 end tier,
     md5(session_seed::text||q.key) tie,
     row_number() over(partition by q.concept order by i.exposed nulls first, md5(session_seed::text||q.key)) round
   from academy.candidates(learner_id,f) q
   left join concepts c using(concept) left join items i on i.id=split_part(q.key,'@',1)
 )
 select array(select key from (
   select ranked.*,row_number() over(
     partition by case when key in ('on-009@2','on-163@2') then 'reviewed-similarity-pair' else key end
     order by round,tier,learned nulls first,tie,key
   ) distinct_cue from ranked
 ) cues where distinct_cue=1 order by round,tier,learned nulls first,tie,key limit wanted)
$$;

create function academy.mock_keys(session_seed uuid)
returns text[] language plpgsql stable set search_path='' as $$
declare
 picked academy.eligible; tags text[]; used_tags text[]:='{}'; keys text[]:='{}';
 used_concepts text[]:='{}'; used_families text[]:='{}'; counts jsonb:='{}';
 bucket text; n int;
begin
 foreach bucket in array array['signs','rules'] loop
  for n in 1..20 loop
   select q.* into picked from academy.eligible q
     where q.section=bucket and not q.key=any(keys)
       and not (q.key in ('on-009@2','on-163@2') and keys && array['on-009@2','on-163@2'])
       and not q.concept=any(used_concepts)
       and not coalesce(q.item->>'family',q.key)=any(used_families)
       and not exists(select 1 from jsonb_array_elements_text(q.item->'related') tag where tag=any(used_tags))
     order by coalesce((counts->>q.category)::int,0), md5(session_seed::text||q.key),q.key limit 1;
   if not found then raise exception 'A full balanced mock is unavailable'; end if;
   tags:=array(select tag from jsonb_array_elements_text(picked.item->'related') tag
      where tag like 'audit/%' or tag like 'asset/%');
   keys:=array_append(keys,picked.key);
   used_concepts:=array_append(used_concepts,picked.concept);
   used_families:=array_append(used_families,coalesce(picked.item->>'family',picked.key));
   used_tags:=used_tags||tags;
   if picked.category is not null then
     counts:=jsonb_set(counts,array[picked.category],to_jsonb(coalesce((counts->>picked.category)::int,0)+1));
   end if;
  end loop;
 end loop;
 return keys;
end $$;

revoke all on function academy.candidates(uuid,jsonb),
 academy.standard_keys(uuid,jsonb,uuid,bigint,int),academy.mock_keys(uuid)
 from public,anon,authenticated;

create function academy.option_order(session_seed uuid, k text)
returns text language sql immutable set search_path='' as $$
 select string_agg(letter,'' order by md5(session_seed::text||k||letter),letter)
 from unnest(array['a','b','c','d']) letter
$$;
revoke all on function academy.option_order(uuid,text) from public,anon,authenticated;

create function academy.command_release(p jsonb, proposal text default null, reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me academy.members; target academy.members; s academy.sessions; t bigint;
 act text:=p->>'action'; k text; a jsonb; correct_choice text; prev boolean;
 keys text[]; sec int; session_seed uuid; policy_name text;
 release_name text; f jsonb; wanted int; timer text; pos int; nxt int; people jsonb:='[]'; history jsonb;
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
   session_seed:=case when proposal is null then gen_random_uuid() else academy.selection_token(me.id)::uuid end;
   select min(release) into release_name from academy.bank where current_version;
   if release_name is not null and p->>'release' is distinct from release_name then
     raise exception 'Refresh to get the latest questions';
   end if;
   timer:=coalesce(p->>'clock','Off'); sec:=coalesce((p->>'seconds')::int,0);
   f:=coalesce(p->'filters','{}');
   wanted:=coalesce((p->>'goal')::int,jsonb_array_length(p->'ids'),10);
   if wanted not between 1 and 100 then raise exception 'Invalid question count'; end if;
   if p->>'mode'='Mock' then
    policy_name:='mock-1'; wanted:=40;
    keys:=academy.mock_keys(session_seed);
   elsif p->>'mode'='Learn' then
    if p->>'policy'='targeted-1' then
      policy_name:='targeted-1';
      if proposal is null or not exists
        (select 1 from academy.candidates(me.id,f) where key=proposal)
        then raise exception 'Targeted practice unavailable'; end if;
      keys:=array[proposal];
    else
      policy_name:='standard-1';
      keys:=academy.standard_keys(me.id,f,session_seed,t,wanted);
    end if;
   else
    keys:=array(select jsonb_array_elements_text(p->'ids'));
    if (select count(*) from academy.eligible where key=any(keys))<>cardinality(keys)
       or keys @> array['on-009@2','on-163@2']
      then raise exception 'Refresh the question bank'; end if;
   end if;
   if cardinality(keys) not between 1 and 100 then raise exception 'No matching questions'; end if;
   if (timer='Off')<>(sec=0) or (p->>'mode'='Learn' and timer<>'Off') or
    (p->>'mode'='Timed' and timer='Off') then raise exception 'Invalid clock'; end if;
   insert into academy.sessions(id,learner,mode,ids,clock,seconds,settings,started,deadline,
     policy,seed,release,filters,goal,reasons)
    values((p->>'id')::uuid,me.id,p->>'mode',keys,timer,sec,coalesce(p->>'settings',''),t,
      case when timer<>'Off' then t+1000::bigint*sec*(case when timer='Each' then cardinality(keys) else 1 end) end,
      policy_name,session_seed,release_name,f,wanted,
      case when proposal is null then '{}'::jsonb else jsonb_build_object(proposal,reason) end);
 elsif act='extend' and s.id=(p->>'id')::uuid and s.rev=(p->>'rev')::int
    and s.policy='targeted-1' and reason is not null and s.idx=cardinality(s.ids)-1 and cardinality(s.ids)<s.goal then
   if proposal is null then
    update academy.sessions set goal=cardinality(s.ids), rev=rev+1 where id=s.id;
   elsif exists(select 1 from academy.candidates(me.id,s.filters) where key=proposal)
      and not exists(select 1 from unnest(s.ids) as prior(prior_key) where split_part(prior.prior_key,'@',1)=split_part(proposal,'@',1)) then
    update academy.sessions set ids=array_append(ids,proposal), idx=idx+1, rev=rev+1,
      reasons=reasons||jsonb_build_object(proposal,reason) where id=s.id;
   else raise exception 'Refresh the question bank';
   end if;
 elsif act='bookmark' then
    k:=p->>'q';
    if not exists(select from academy.bank where key=k) then raise exception 'Unknown question'; end if;
    update academy.members set bookmarks=case when (p->>'on')::boolean then array_append(array_remove(bookmarks,k),k)
      else array_remove(bookmarks,k) end where id=me.id returning * into target;
 elsif act in ('save','finish') and s.id=(p->>'id')::uuid and s.rev=(p->>'rev')::int then
    k:=s.ids[s.idx+1];
    if k is distinct from p->>'q' then raise exception 'Stale question'; end if;
    a:=coalesce(s.answers->k,'{}');
    if p->'reveal'='true'::jsonb and s.mode='Learn' and not a ? 'choice' then
      a:=a||jsonb_build_object('revealed',true);
    end if;
    if p ? 'position' then
     if s.seed is null or (p->>'position')::int not between 1 and 4
      then raise exception 'Invalid answer'; end if;
     p:=p||jsonb_build_object('choice',substr(academy.option_order(s.seed,k),(p->>'position')::int,1));
    end if;
    if p ? 'choice' then
     if p->>'choice' is null or p->>'choice' not in ('a','b','c','d') or (s.mode='Learn' and a ? 'choice')
       then raise exception 'Invalid answer'; end if;
     select correct into correct_choice from academy.bank where key=k;
     select exists(select from academy.sessions where learner=me.id and ended is not null and answers ? k) into prev;
     a:=a||jsonb_build_object('choice',p->>'choice','at',t,'prior',prev);
     if s.mode='Learn' then
       a:=a||jsonb_build_object('ok',correct_choice=p->>'choice',
         'eligible_commit',s.policy is not null and exists(select 1 from academy.eligible where key=k));
     end if;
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
 select coalesce(jsonb_agg(to_jsonb(h)||case when h.seed is null then '{}'::jsonb else
   jsonb_build_object('orders',(select jsonb_object_agg(item_key,academy.option_order(h.seed,item_key))
     from unnest(h.ids) as assigned(item_key))) end order by h.started desc,h.id),'[]') into history
 from academy.sessions h where learner=target.id;
 return jsonb_build_object('now',t,'supervisor',me.supervisor,'people',people,'alias',target.alias,
    'student',target.id,'bookmarks',target.bookmarks,'sessions',history);
end $$;

revoke all on function academy.command_release(jsonb,text,text) from public,anon,authenticated;
create or replace function academy.command(p jsonb) returns jsonb
 language sql security definer set search_path='' as $$ select academy.command_release(p) $$;

-- These two endpoints are callable only by the trusted selector service.
-- Fingerprint guards the time between replay and issuing the next reservation.
create function academy.selection_token(learner_id uuid)
returns text language sql stable set search_path='' as $$
 select md5(learner_id::text||
   coalesce((select string_agg(concat(id,':',rev),',' order by id)
     from academy.sessions where learner=learner_id),'')||
   coalesce((select array_to_string(bookmarks,',') from academy.members where id=learner_id),'')||
   coalesce((select string_agg(key||digest,',' order by key) from academy.eligible),'')
 )
$$;

create function public.g1_targeted_context(learner_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s academy.sessions; f jsonb; candidate_ids text[];
begin
 if not exists(select 1 from academy.members where id=learner_id and enabled and not supervisor)
  then raise exception 'Practice unavailable'; end if;
 select * into s from academy.sessions where learner=learner_id and ended is null;
 f:=case when s.id is null then p->'filters' else s.filters end;
 select array_agg(split_part(key,'@',1)) into candidate_ids from academy.candidates(learner_id,f);
 return jsonb_build_object(
   'now',floor(extract(epoch from clock_timestamp())*1000),
   'token',academy.selection_token(learner_id),
   'seed',coalesce(s.seed,s.id,academy.selection_token(learner_id)::uuid),
   'issued',coalesce(s.ids,'{}'),
   'allowed',coalesce(candidate_ids,'{}'),
   'catalog',(select jsonb_agg(item order by key) from academy.eligible),
   'events',coalesce((
      select jsonb_agg(jsonb_build_object(
       'userId',learner_id,'attemptId',h.id::text||'/'||b.key,'eventId',h.id::text||'/'||b.key,
       'sessionId',h.id,'at',(a->>'at')::bigint,'mode',lower(h.mode),
       'item',b.item,'correct',(a->>'ok')::boolean,
       'hinted',coalesce((a->>'revealed')::boolean,false),
       'feedbackBefore',coalesce((a->>'revealed')::boolean,false)
      ) order by (a->>'at')::bigint,h.id,b.key)
      from academy.sessions h cross join lateral jsonb_each(h.answers) answer(k,a)
      join academy.bank b on b.key=answer.k
      where h.learner=learner_id and b.item is not null and a ? 'choice' and a ? 'at'
       and (h.policy='targeted-1' or h.policy='standard-1' or h.policy='mock-1')
       and (h.mode='Mock' and h.ended is not null or a->>'eligible_commit'='true')
       and jsonb_typeof(a->'ok')='boolean'
   ),'[]'::jsonb)
 );
end $$;

create function public.g1_targeted_commit(learner_id uuid, p jsonb, fingerprint text, proposal text, why text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform 1 from academy.members where id=learner_id and enabled and not supervisor for update;
 if not found then raise exception 'Practice unavailable'; end if;
 lock table academy.bank in share mode;
 if academy.selection_token(learner_id) is distinct from fingerprint
  then raise exception 'Practice snapshot changed'; end if;
 if p->>'action' not in ('start','extend') or p->>'policy' is distinct from 'targeted-1'
  then raise exception 'Invalid operation'; end if;
 perform set_config('request.jwt.claim.sub',learner_id::text,true);
 return academy.command_release(p,proposal,why);
end $$;
revoke all on function academy.selection_token(uuid),
 public.g1_targeted_context(uuid,jsonb), public.g1_targeted_commit(uuid,jsonb,text,text,text)
 from public,anon,authenticated;
grant execute on function public.g1_targeted_context(uuid,jsonb),public.g1_targeted_commit(uuid,jsonb,text,text,text)
 to service_role;
