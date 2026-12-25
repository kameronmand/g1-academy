create schema readiness;
revoke all on schema readiness from public,anon,authenticated,service_role;

create table readiness.forms (
 id uuid primary key default gen_random_uuid(),
 release text not null,
 lineage text not null,
 enabled boolean not null default false,
 compromised boolean not null default false,
 unique (release,lineage)
);
create table readiness.items (
 id uuid primary key default gen_random_uuid(),
 form uuid not null references readiness.forms(id),
 ordinal int not null check(ordinal between 1 and 40),
 logical_id text not null,
 version int not null check(version>0),
 section text not null check(section in ('signs','rules')),
 prompt text not null,
 options jsonb not null,
 correct text not null check(correct in ('a','b','c','d')),
 image text,
 alt text,
 digest text not null,
 unique(form,ordinal), unique(form,logical_id),
 check ((section='signs') = (ordinal<=20)),
 check ((image is null) = (alt is null)),
 check (jsonb_typeof(options)='object' and options ?& array['a','b','c','d'])
);
create table readiness.attempts (
 id uuid primary key default gen_random_uuid(),
 learner uuid not null references academy.members(id),
 form uuid not null references readiness.forms(id),
 lineage text not null,
 assigned timestamptz not null default clock_timestamp(),
 completed timestamptz,
 invalidated boolean not null default false,
 ordinal int not null default 1 check(ordinal between 1 and 40),
 revision int not null default 0,
 score jsonb,
 unique(learner,lineage)
);
create unique index readiness_one_open on readiness.attempts(learner)
 where completed is null and not invalidated;

create table readiness.delivery (
 token uuid primary key default gen_random_uuid(),
 attempt uuid not null references readiness.attempts(id),
 item uuid not null references readiness.items(id),
 ordinal int not null,
 choices jsonb not null,
 exposed timestamptz,
 selected uuid,
 saved timestamptz,
 unique(attempt,ordinal)
);

create table readiness.exposure (
 learner uuid not null references academy.members(id),
 logical_id text not null,
 delivery uuid not null references readiness.delivery(token),
 first_at timestamptz not null,
 primary key(learner,logical_id)
);

alter table readiness.forms enable row level security;
alter table readiness.items enable row level security;
alter table readiness.attempts enable row level security;
alter table readiness.delivery enable row level security;
alter table readiness.exposure enable row level security;
revoke all on all tables in schema readiness from public,anon,authenticated,service_role;

create function readiness.available(person uuid)
returns setof readiness.forms language sql stable set search_path='' as $$
 select f.* from readiness.forms f where f.enabled and not f.compromised
 and (select count(*) from readiness.items i where i.form=f.id)=40
 and not exists(select from readiness.attempts a where a.learner=person and a.lineage=f.lineage)
 and not exists(select from readiness.items i join readiness.exposure e using(logical_id)
    where i.form=f.id and e.learner=person)
$$;

create function readiness.summary(person uuid)
returns jsonb language sql stable set search_path='' as $$
 with results as (
   select a.id,a.assigned,a.completed,a.score,
     (f.compromised or a.invalidated) invalidated
   from readiness.attempts a join readiness.forms f on a.form=f.id
   where a.learner=person
 )
 select jsonb_build_object(
   'used',(select count(*) from results),
   'available',(select count(*) from readiness.available(person)),
   'resumable',exists(select 1 from readiness.attempts a join readiness.forms f on a.form=f.id
      where a.learner=person and a.completed is null and not a.invalidated and f.enabled and not f.compromised),
   'high',(select count(*) from results where completed is not null and not invalidated
      and score->>'high'='true'),
   'scores',coalesce((select jsonb_agg(jsonb_build_object(
      'date',completed,'score',score) order by completed desc)
      from results where completed is not null and not invalidated),'[]'::jsonb))
$$;

create function public.g1_readiness(p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 person uuid:=auth.uid(); me academy.members; a readiness.attempts; f readiness.forms;
 d readiness.delivery; i readiness.items; summaries jsonb;
 act text:=p->>'action'; dest int; signs int; rules int; answered int; selected_token uuid;
begin
 perform set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
 select * into me from academy.members where id=person and enabled for update;
 if not found then raise exception 'Assessment unavailable'; end if;
 if act='summary' then
   if me.supervisor then
     select id into person from academy.members where enabled and not supervisor and id=(p->>'student')::uuid;
     if not found then raise exception 'Assessment unavailable'; end if;
   end if;
   return readiness.summary(person);
 end if;
 if me.supervisor or act not in ('load','start','save','submit','abandon') or act is null
  then raise exception 'Assessment unavailable'; end if;
 if p ? 'attempt' then
   select * into a from readiness.attempts where learner=person and id=(p->>'attempt')::uuid for update;
   if not found then raise exception 'Assessment unavailable'; end if;
 else
   if act not in ('load','start') then raise exception 'Assessment unavailable'; end if;
   select * into a from readiness.attempts where learner=person and completed is null and not invalidated for update;
 end if;
 if a.id is null and act='start' then
   select * into f from readiness.available(person) order by gen_random_uuid() limit 1;
   if found then
     insert into readiness.attempts(learner,form,lineage) values(person,f.id,f.lineage) returning * into a;
     insert into readiness.delivery(attempt,item,ordinal,choices)
       select a.id,q.id,q.ordinal,
         (select jsonb_agg(jsonb_build_object('token',gen_random_uuid(),'key',k) order by gen_random_uuid())
          from jsonb_object_keys(q.options) k)
       from readiness.items q where q.form=f.id;
   end if;
 end if;
 summaries:=readiness.summary(person);
 if a.id is null then
   return jsonb_build_object('summary',summaries,'state',case when (summaries->>'available')::int>0 then 'ready' else 'exhausted' end);
 end if;
 select * into f from readiness.forms where id=a.form;
 if a.invalidated or f.compromised or (a.completed is null and not f.enabled) then
   update readiness.attempts set invalidated=true where id=a.id and completed is null;
   return jsonb_build_object('state','unavailable','summary',readiness.summary(person));
 end if;

 if a.completed is null and act in ('save','submit','abandon') then
   -- Replaying the same request returns the committed current view.
   if (p->>'revision')::int is not distinct from a.revision then
     select * into d from readiness.delivery where attempt=a.id and ordinal=a.ordinal;
     if (p->>'item')::uuid is distinct from d.token or d.exposed is null
       then raise exception 'Assessment unavailable'; end if;
     if act='abandon' then
       update readiness.attempts set invalidated=true,revision=revision+1 where id=a.id;
       return jsonb_build_object('state','abandoned','summary',readiness.summary(person));
     end if;
     if act='save' then
       if p ? 'choice' then
         selected_token:=(p->>'choice')::uuid;
         if selected_token is null or not exists(select 1 from jsonb_array_elements(d.choices) c
           where c->>'token'=selected_token::text) then raise exception 'Assessment unavailable'; end if;
         update readiness.delivery set selected=selected_token,saved=clock_timestamp() where token=d.token;
       end if;
       dest:=coalesce((p->>'to')::int,a.ordinal);
       if dest not between 1 and 40 or
          (dest>a.ordinal+1 and not exists(select 1 from readiness.delivery where attempt=a.id and ordinal=dest and exposed is not null))
         then raise exception 'Assessment unavailable'; end if;
       update readiness.attempts set ordinal=dest,revision=revision+1 where id=a.id returning * into a;
     else
       if p->'confirm' is distinct from 'true'::jsonb then raise exception 'Confirm submission'; end if;
       select count(*) filter(where q.section='signs' and c->>'key'=q.correct),
         count(*) filter(where q.section='rules' and c->>'key'=q.correct),
         count(*) filter(where x.selected is not null)
       into signs,rules,answered
       from readiness.delivery x join readiness.items q on x.item=q.id
       left join lateral jsonb_array_elements(x.choices) c on c->>'token'=x.selected::text
       where x.attempt=a.id;
       update readiness.attempts set completed=clock_timestamp(),revision=revision+1,
         score=jsonb_build_object('signs',signs,'rules',rules,'unanswered',40-answered,
           'minimum',least(signs,rules)>=16,'high',answered=40 and least(signs,rules)>=18)
       where id=a.id returning * into a;
     end if;
   end if;
 end if;
 if a.completed is not null then
   return jsonb_build_object('state','complete','attempt',a.id,'score',a.score,'summary',readiness.summary(person));
 end if;

 select * into d from readiness.delivery where attempt=a.id and ordinal=a.ordinal;
 select * into i from readiness.items where id=d.item and form=a.form;
 if not found then raise exception 'Assessment unavailable'; end if;
 if d.exposed is null then
   insert into readiness.exposure(learner,logical_id,delivery,first_at)
   values(person,i.logical_id,d.token,clock_timestamp());
   update readiness.delivery set exposed=clock_timestamp() where token=d.token;
 end if;
 return jsonb_build_object('state','active','attempt',a.id,'revision',a.revision,
   'position',a.ordinal,'item',d.token,'section',i.section,'prompt',i.prompt,
   'answer',d.selected,'image',i.image,'alt',i.alt,
   'answered',(select count(*) from readiness.delivery where attempt=a.id and selected is not null),
   'choices',(select jsonb_agg(jsonb_build_object('token',c->>'token','text',i.options->>(c->>'key')) order by ord)
              from jsonb_array_elements(d.choices) with ordinality choices(c,ord))
 );
end $$;

revoke all on all functions in schema readiness from public,anon,authenticated,service_role;
revoke all on function public.g1_readiness(jsonb) from public,anon;
grant execute on function public.g1_readiness(jsonb) to authenticated;
