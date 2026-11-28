-- Evidence-grounded Home observations. Reuse the current semantic index, owner
-- lease, hourly provider accounting and Cron; no new embedding or worker system.
alter table private.note_embeddings add column home_checked_hash text, add column home_checked_at timestamptz;
create index home_unexamined_embeddings on private.note_embeddings(user_id,note_id)
where status='ready' and home_checked_hash is distinct from input_hash;

create table private.home_discoveries (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 input_key text not null, prompt_version integer not null default 1,
 anchor_id uuid, strategy text not null check(strategy in('recent_older','recent_recurring','group_extension','older_collection')),
 status text not null default 'pending' check(status in('pending','processing','verified','empty','rejected','failed','invalid')),
 source_count integer not null check(source_count between 2 and 5),
 token uuid, attempts integer not null default 0, available_at timestamptz not null default now(), started_at timestamptz,
 created_at timestamptz not null default now(), validated_at timestamptz,
 kind text check(kind in('connection','change','continuity','question')),
 observation text check(char_length(observation)<=320), explanation text check(char_length(explanation)<=420),
 why_now text check(char_length(why_now)<=180), relevance_until timestamptz, uncertainty text check(char_length(uncertainty)<=240), facet text,
 evidence_strength text check(evidence_strength in('explicit','qualified')), usefulness text check(usefulness in('complementary_detail','documented_difference','specific_continuity','specific_question')),
 family_key uuid not null default gen_random_uuid(), known_ids uuid[] not null default '{}', verification jsonb,
 diagnostics jsonb not null default '{}', rejection_code text, selection_rationale jsonb,
 published_at timestamptz, first_shown_at timestamptz, first_viewed_at timestamptz, replaced_at timestamptz,
 feedback text check(feedback in('dismissed','not_useful')), feedback_at timestamptz,
 unique(id,user_id), unique(user_id,input_key,prompt_version),
 foreign key(anchor_id,user_id) references public.notes(id,user_id) on delete set null (anchor_id)
);
create index home_discoveries_due on private.home_discoveries(user_id,available_at) where status in('pending','processing','failed');
create index home_discoveries_family on private.home_discoveries(user_id,family_key);
create index home_discoveries_valid on private.home_discoveries(user_id,validated_at desc) where status='verified';
create table private.home_discovery_sources (
 discovery_id uuid not null,user_id uuid not null,note_id uuid not null,input_hash text not null,
 source_updated_at timestamptz not null,captured_at timestamptz,field text,quote text,
 primary key(discovery_id,note_id),
 foreign key(discovery_id,user_id) references private.home_discoveries(id,user_id) on delete cascade,
 foreign key(note_id,user_id) references public.notes(id,user_id) on delete cascade,
 check(field is null or field in('title','content','user_context','answer','source_name','source_description')),
 check(quote is null or char_length(quote) between 2 and 400)
);
create index home_sources_note_owner on private.home_discovery_sources(note_id,user_id,discovery_id);
create table private.home_discovery_state (
 user_id uuid primary key references auth.users(id) on delete cascade, selected_id uuid,
 last_reassessed_day date, last_reassessed_zone text, last_replaced_at timestamptz,
 historical_cursor text not null default '',investigation_turn integer not null default 0,
 window_start timestamptz not null default date_trunc('hour',now()),attempts integer not null default 0,
 last_investigated_at timestamptz,development_enabled boolean not null default false,
 foreign key(selected_id,user_id) references private.home_discoveries(id,user_id) on delete set null (selected_id)
);
alter table private.home_discoveries enable row level security;
alter table private.home_discovery_sources enable row level security;
alter table private.home_discovery_state enable row level security;
revoke all on private.home_discoveries,private.home_discovery_sources,private.home_discovery_state from public,anon,authenticated;
grant all on private.home_discoveries,private.home_discovery_sources,private.home_discovery_state to service_role;

create function private.home_fingerprint(target_id uuid,owner_id uuid) returns text
language sql stable security invoker set search_path='' as $$
 select encode(extensions.digest(e.input_hash||':'||coalesce(extract(epoch from private.semantic_captured_at(n))::text,'unknown'),'sha256'),'hex')
 from private.note_embeddings e join public.notes n on n.id=e.note_id and n.user_id=e.user_id
 where e.note_id=target_id and e.user_id=owner_id and e.status='ready' and e.model='text-embedding-3-small' and e.input_version=1
$$;
create function private.home_note(target_id uuid,owner_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',n.id,'hash',private.home_fingerprint(n.id,owner_id),
 'title',n.title,'content',n.content,'user_context',coalesce(c.user_context,''),'answer',coalesce(c.answer,''),
 'source_name',case when s.source_type is not null then coalesce(s.name,'') else '' end,
 'source_description',case when s.source_type is not null then coalesce(s.description,'') else '' end,'source_type',s.source_type,
 'captured_at',private.semantic_captured_at(n),'updated_at',n.updated_at,
 'recent_activity',coalesce((private.semantic_captured_at(n) between now()-interval '7 days' and now()) or
   (n.updated_at>coalesce((n.import_metadata->>'imported_at')::timestamptz,n.created_at)+interval '1 second' and n.updated_at between now()-interval '7 days' and now()),false),
 'theme_ids',coalesce((select jsonb_agg(distinct m.theme_id) from public.note_theme_members m join public.note_themes t on t.id=m.theme_id and t.user_id=m.user_id
 where m.note_id=n.id and m.user_id=owner_id and not t.dismissed and t.engine_version=2),'[]'))
 from public.notes n join private.note_embeddings e on e.note_id=n.id and e.user_id=n.user_id and e.status='ready' and e.model='text-embedding-3-small' and e.input_version=1
 left join public.note_contexts c on c.note_id=n.id and c.user_id=n.user_id left join public.note_sources s on s.note_id=n.id and s.user_id=n.user_id
 where n.id=target_id and n.user_id=owner_id and private.semantic_eligible(n.id,owner_id)
 and exists(select 1 from public.context_preferences where user_id=owner_id and enabled)
 and octet_length(concat_ws(' ',n.title,n.content,c.user_context,c.answer,s.name,s.description))<=12000
$$;
create function private.home_sources_current(target_id uuid,owner_id uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from private.home_discoveries d where d.id=target_id and d.user_id=owner_id
 and exists(select 1 from public.context_preferences where user_id=owner_id and enabled)
 and (select count(*) from private.home_discovery_sources where discovery_id=d.id and user_id=owner_id)=d.source_count
 and not exists(select 1 from private.home_discovery_sources s left join public.notes n on n.id=s.note_id and n.user_id=s.user_id
 where s.discovery_id=d.id and s.user_id=owner_id and (n.id is null or private.home_fingerprint(n.id,owner_id) is distinct from s.input_hash
 or private.home_note(n.id,owner_id) is null or (s.quote is not null and strpos(private.home_note(n.id,owner_id)->>s.field,s.quote)=0)))
 and not exists(select 1 from private.home_discovery_sources a join private.home_discovery_sources b on b.discovery_id=a.discovery_id and b.note_id>a.note_id
 join public.related_note_dismissals x on x.user_id=owner_id and x.note_a=a.note_id and x.note_b=b.note_id where a.discovery_id=d.id))
$$;
create function private.home_candidate_valid(target_id uuid,owner_id uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from private.home_discoveries d where d.id=target_id and d.user_id=owner_id and d.status='verified' and d.feedback is null
 and d.observation is not null and d.explanation is not null and private.home_sources_current(d.id,owner_id)
 and not exists(select 1 from private.home_discoveries denied where denied.user_id=owner_id and denied.family_key=d.family_key and denied.feedback is not null))
$$;
create function public.home_discovery_budget(caller_id uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.context_preferences where user_id=caller_id and enabled)
 and coalesce((select window_start<>date_trunc('hour',now()) or attempts<4 from private.home_discovery_state where user_id=caller_id),true)
 and coalesce((select window_start<>date_trunc('hour',now()) or validation_attempts<=22 from private.semantic_runs where user_id=caller_id),true)
$$;

-- Alternate recent investigation with old material; bucketed, rotating older
-- work prevents one early subject/date partition dominating initial coverage.
create function public.home_discovery_anchor(caller_id uuid) returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='10s' as $$
declare a record; graph jsonb; nodes jsonb;s private.home_discovery_state;
begin
 if not public.home_discovery_budget(caller_id) then return null;end if;
 insert into private.home_discovery_state(user_id) values(caller_id) on conflict do nothing;
 select * into s from private.home_discovery_state where user_id=caller_id;
 with candidates as materialized (
 select n.id,e.input_hash,n.updated_at,private.semantic_captured_at(n) captured,
 encode(extensions.digest(coalesce((select min(m.theme_id::text) from public.note_theme_members m where m.note_id=n.id and m.user_id=caller_id),'ungrouped')||':'||coalesce(to_char(private.semantic_captured_at(n) at time zone 'UTC','YYYY-MM'),'unknown'),'sha256'),'hex') bucket,
 (private.home_note(n.id,caller_id)->>'recent_activity')::boolean recent
 from private.note_embeddings e join public.notes n on n.id=e.note_id and n.user_id=e.user_id
 where e.user_id=caller_id and e.status='ready' and e.model='text-embedding-3-small' and e.input_version=1 and e.home_checked_hash is distinct from e.input_hash
 and private.home_note(n.id,caller_id) is not null), ranked as (
 select c.*,row_number() over(partition by bucket order by captured nulls last,id) bucket_position from candidates c)
 select * into a from ranked order by
 case when mod(s.investigation_turn,4)<>3 and recent then 0 else 1 end,
 case when mod(s.investigation_turn,4)<>3 and recent then updated_at end desc nulls last,
 bucket_position,case when bucket>s.historical_cursor then 0 else 1 end,bucket,id limit 1;
 if a.id is null then return null;end if;
 -- Existing owner-scoped retrieval uses compatible current vectors and FR-15
 -- evidence, capped at twelve neighbours. No new semantic representation.
 perform public.prepare_semantic_scope(caller_id,'all');
 graph=public.semantic_candidate_graph(a.id,caller_id,'all');
 select coalesce(jsonb_agg(private.home_note((n->>'id')::uuid,caller_id)) filter(where private.home_note((n->>'id')::uuid,caller_id) is not null),'[]') into nodes
 from jsonb_array_elements(graph->'nodes')n;
 return jsonb_build_object('anchor_id',a.id,'hash',private.home_fingerprint(a.id,caller_id),'bucket',a.bucket,'nodes',nodes,'edges',graph->'edges');
end $$;
create function public.mark_home_discovery_anchor(caller_id uuid,target_id uuid,expected_hash text,bucket text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if private.home_fingerprint(target_id,caller_id) is distinct from expected_hash then return;end if;
 update private.note_embeddings set home_checked_hash=input_hash,home_checked_at=now()
 where note_id=target_id and user_id=caller_id and status='ready' and model='text-embedding-3-small' and input_version=1;
 update private.home_discovery_state set historical_cursor=bucket,investigation_turn=investigation_turn+1,last_investigated_at=now() where user_id=caller_id;
end $$;
create function public.enqueue_home_discovery(caller_id uuid,anchor_id uuid,strategy text,source_ids uuid[],fingerprints jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare key text;target uuid;note_id uuid;actual text;
begin
 if strategy not in('recent_older','recent_recurring','group_extension','older_collection') or cardinality(source_ids) not between 2 and 5 or not anchor_id=any(source_ids)
 or (select count(distinct id) from unnest(source_ids)id)<>cardinality(source_ids) then raise invalid_parameter_value;end if;
 foreach note_id in array source_ids loop
  actual=private.home_fingerprint(note_id,caller_id);
  if actual is null or actual is distinct from fingerprints->>note_id::text or private.home_note(note_id,caller_id) is null then return null;end if;
 end loop;
 select encode(extensions.digest(string_agg(id::text||':'||(fingerprints->>id::text),',' order by id),'sha256'),'hex') into key from unnest(source_ids)id;
 insert into private.home_discoveries(user_id,input_key,anchor_id,strategy,source_count)
 values(caller_id,key,anchor_id,strategy,cardinality(source_ids)) on conflict(user_id,input_key,prompt_version) do nothing returning id into target;
 if target is null then return null;end if;
 insert into private.home_discovery_sources(discovery_id,user_id,note_id,input_hash,source_updated_at,captured_at)
 select target,caller_id,n.id,fingerprints->>n.id::text,n.updated_at,private.semantic_captured_at(n) from public.notes n where n.user_id=caller_id and n.id=any(source_ids);
 return target;
end $$;
create function public.claim_home_discovery(caller_id uuid,run_token uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare d private.home_discoveries;result jsonb;known jsonb;known_ids uuid[];
begin
 perform pg_advisory_xact_lock(hashtextextended(caller_id::text,1921));
 if not exists(select 1 from private.semantic_runs where user_id=caller_id and token=run_token and status='processing' and started_at>now()-interval '2 minutes') or not public.home_discovery_budget(caller_id) then return null;end if;
 select * into d from private.home_discoveries x where x.user_id=caller_id and x.prompt_version=1
 and (x.status in('pending','failed') or x.status='processing' and x.started_at<now()-interval '2 minutes')
 and x.available_at<=now() and x.attempts<3 and private.home_sources_current(x.id,caller_id)
 order by case when x.strategy='recent_older' then 0 else 1 end,x.created_at,x.id limit 1 for update skip locked;
 if d.id is null then return null;end if;
 with candidates as (
 select old.* from private.home_discoveries old where old.user_id=caller_id and old.observation is not null
 order by exists(select 1 from private.home_discovery_sources a join private.home_discovery_sources b on b.note_id=a.note_id and b.user_id=a.user_id where a.discovery_id=d.id and b.discovery_id=old.id) desc,
 (old.feedback is not null) desc,old.first_shown_at desc nulls last,old.validated_at desc limit 20)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'observation',observation,'explanation',explanation,'facet',facet,'feedback',feedback)),'[]'),coalesce(array_agg(id),'{}') into known,known_ids from candidates;
 update private.home_discoveries set status='processing',token=gen_random_uuid(),started_at=now(),attempts=attempts+1,known_ids=claim_home_discovery.known_ids where id=d.id returning * into d;
 insert into private.home_discovery_state(user_id,attempts) values(caller_id,1) on conflict(user_id) do update
 set attempts=case when private.home_discovery_state.window_start=date_trunc('hour',now()) then private.home_discovery_state.attempts+1 else 1 end,window_start=date_trunc('hour',now());
 update private.semantic_runs set validation_attempts=validation_attempts+2 where user_id=caller_id and token=run_token;
 select jsonb_agg(private.home_note(s.note_id,caller_id) order by s.note_id) into result from private.home_discovery_sources s where s.discovery_id=d.id;
 return jsonb_build_object('id',d.id,'token',d.token,'anchor_id',d.anchor_id,'strategy',d.strategy,'notes',result,'known',known);
end $$;

create function public.finish_home_discovery(caller_id uuid,target_id uuid,claim_token uuid,result jsonb,diagnostics jsonb default '{}') returns boolean
language plpgsql security invoker set search_path='' as $$
declare d private.home_discoveries;o jsonb;v jsonb;q jsonb;n jsonb;ids uuid[];prior private.home_discoveries;k text;
begin
 select * into d from private.home_discoveries where id=target_id and user_id=caller_id for update;
 if d.id is null or d.token is distinct from claim_token then return false;end if;
 if d.status in('verified','empty','rejected') then return true;end if; -- replay after a lost persistence response
 if d.status<>'processing' or not private.home_sources_current(d.id,caller_id) then
  update private.home_discoveries set status='invalid',rejection_code='source_changed' where id=d.id;return false;
 end if;
 if result->>'status' in('empty','rejected') then
  update private.home_discoveries set status=result->>'status',validated_at=now(),diagnostics=finish_home_discovery.diagnostics,
  rejection_code=case when result->>'status'='empty' then 'no_specific_observation' else 'independent_verification' end where id=d.id;return true;
 end if;
 if result->>'status' is distinct from 'verified' then raise invalid_parameter_value;end if;
 o=result->'observation';v=result->'verification';
 if o->>'kind' not in('connection','change','continuity','question') or char_length(o->>'observation') not between 15 and 320 or char_length(o->>'explanation') not between 15 and 420
 or o->>'facet' !~ '^[a-z][a-z0-9-]{4,99}$' or coalesce(char_length(o->>'why_now'),0)>180 or coalesce(char_length(o->>'uncertainty'),0)>240
 or jsonb_typeof(o->'evidence') is distinct from 'array' or jsonb_array_length(o->'evidence') not between 2 and 5 then raise invalid_parameter_value;end if;
 foreach k in array array['observation_supported','evidence_supported','why_now_supported','chronology_supported','uncertainty_sufficient'] loop
  if v->k is distinct from 'true'::jsonb then raise invalid_parameter_value;end if;
 end loop;
 if v->>'evidence_strength' not in('explicit','qualified') or v->>'usefulness' not in('complementary_detail','documented_difference','specific_continuity','specific_question')
 or v->>'evidence_strength'='qualified' and nullif(o->>'uncertainty','') is null then raise invalid_parameter_value;end if;
 for q in select * from jsonb_array_elements(o->'evidence') loop
  if q->>'field' not in('title','content','user_context','answer','source_name','source_description') or char_length(q->>'quote') not between 2 and 400 then raise invalid_parameter_value;end if;
  n=private.home_note((q->>'id')::uuid,caller_id);
  if n is null or strpos(n->>(q->>'field'),q->>'quote')=0 or not exists(select 1 from private.home_discovery_sources s where s.discovery_id=d.id and s.note_id=(q->>'id')::uuid) then raise invalid_parameter_value;end if;
 end loop;
 select array_agg(distinct(q->>'id')::uuid) into ids from jsonb_array_elements(o->'evidence')q;
 if cardinality(ids)<>jsonb_array_length(o->'evidence') or not d.anchor_id=any(ids) then raise invalid_parameter_value;end if;
 if o->>'kind'='change' and exists(select 1 from private.home_discovery_sources s where s.discovery_id=d.id and s.note_id=any(ids) and s.captured_at is null) then raise invalid_parameter_value;end if;
 if nullif(o->>'why_now','') is not null and not exists(select 1 from unnest(ids)id where (private.home_note(id,caller_id)->>'recent_activity')::boolean) then raise invalid_parameter_value;end if;
 -- Prune unused retrieved neighbours; the observation references exactly the
 -- excerpts independently checked by the model and rechecked by this transaction.
 delete from private.home_discovery_sources where discovery_id=d.id and not note_id=any(ids);
 for q in select * from jsonb_array_elements(o->'evidence') loop
  update private.home_discovery_sources set field=q->>'field',quote=q->>'quote' where discovery_id=d.id and note_id=(q->>'id')::uuid;
 end loop;
 if v->>'equivalent_to' is not null then
  if not (v->>'equivalent_to')::uuid=any(d.known_ids) then raise invalid_parameter_value;end if;
  select * into prior from private.home_discoveries where id=(v->>'equivalent_to')::uuid and user_id=caller_id;
  if prior.id is null then raise invalid_parameter_value;end if;
 else
  -- Stable facet plus a shared source is a second, deterministic paraphrase guard.
  select old.* into prior from private.home_discoveries old where old.user_id=caller_id and old.facet=o->>'facet' and old.id<>d.id
  and exists(select 1 from private.home_discovery_sources a join private.home_discovery_sources b on b.note_id=a.note_id and b.user_id=a.user_id where a.discovery_id=d.id and b.discovery_id=old.id)
  order by old.created_at limit 1;
 end if;
 update private.home_discoveries set status='verified',source_count=cardinality(ids),kind=o->>'kind',observation=o->>'observation',explanation=o->>'explanation',why_now=o->>'why_now',
 relevance_until=case when o->>'why_now' is not null then (select max(greatest(private.semantic_captured_at(n),case when n.updated_at>coalesce((n.import_metadata->>'imported_at')::timestamptz,n.created_at)+interval '1 second' then n.updated_at end))+interval '7 days'
 from public.notes n where n.user_id=caller_id and n.id=any(ids) and (private.home_note(n.id,caller_id)->>'recent_activity')::boolean) end,uncertainty=o->>'uncertainty',facet=coalesce(prior.facet,o->>'facet'),
 family_key=coalesce(prior.family_key,d.family_key),evidence_strength=v->>'evidence_strength',usefulness=v->>'usefulness',verification=v,validated_at=now(),diagnostics=finish_home_discovery.diagnostics,rejection_code=null where id=d.id;
 if exists(select 1 from private.home_discoveries x where x.user_id=caller_id and x.family_key=coalesce(prior.family_key,d.family_key) and x.feedback is not null) then
  update private.home_discoveries set status='rejected',rejection_code='equivalent_feedback' where id=d.id;
 elsif prior.id is not null and private.home_candidate_valid(prior.id,caller_id) then
  update private.home_discoveries set status='rejected',rejection_code='equivalent_current_observation' where id=d.id;
 end if;
 return true;
end $$;
create function public.fail_home_discovery(caller_id uuid,target_id uuid,claim_token uuid,failure text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if failure not in('provider','timeout','invalid_output','persistence') then raise invalid_parameter_value;end if;
 update private.home_discoveries set status='failed',rejection_code=failure,available_at=now()+power(2,attempts)*interval '1 minute'
 where id=target_id and user_id=caller_id and token=claim_token and status='processing';
end $$;

-- Initial heuristics, not calibrated confidence: evidence 40/25, usefulness
-- 20/18/12, relevant recent activity 12, unseen family 10. No count or cosine.
create function private.home_score(target_id uuid,owner_id uuid,as_of timestamptz default now()) returns integer
language sql stable security invoker set search_path='' as $$
 select (case when d.evidence_strength='explicit' then 40 else 25 end)+
 (case d.usefulness when 'documented_difference' then 20 when 'complementary_detail' then 18 else 12 end)+
 (case when exists(select 1 from private.home_discovery_sources s join public.notes n on n.id=s.note_id and n.user_id=s.user_id where s.discovery_id=d.id
 and ((private.semantic_captured_at(n) between as_of-interval '7 days' and as_of) or n.updated_at>coalesce((n.import_metadata->>'imported_at')::timestamptz,n.created_at)+interval '1 second' and n.updated_at between as_of-interval '7 days' and as_of)) then 12 else 0 end)+
 (case when not exists(select 1 from private.home_discoveries old where old.user_id=owner_id and old.family_key=d.family_key and old.first_shown_at is not null) then 10 else 0 end)
 from private.home_discoveries d where d.id=target_id and d.user_id=owner_id
$$;
create function private.choose_home_discovery(owner_id uuid,as_of timestamptz default now(),feedback_replacement boolean default false) returns uuid
language plpgsql security invoker set search_path='' as $$
declare s private.home_discovery_state;current_card private.home_discoveries;best uuid;best_score integer;current_score integer;zone text;today date;
begin
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text,1922));
 if not exists(select 1 from public.context_preferences where user_id=owner_id and enabled) then return null;end if;
 insert into private.home_discovery_state(user_id) values(owner_id) on conflict do nothing;
 select * into s from private.home_discovery_state where user_id=owner_id for update;
 zone=coalesce((select timezone from public.recall_preferences where user_id=owner_id),'UTC');
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=zone) then zone='UTC';end if;
 today=(as_of at time zone zone)::date;
 select * into current_card from private.home_discoveries where id=s.selected_id and user_id=owner_id;
 if private.home_candidate_valid(current_card.id,owner_id) then
  -- Reassessment is cheap. Publication stays stable until the card is opened,
  -- then has an absolute 24h cooldown even across DST and zone changes.
  update private.home_discovery_state set last_reassessed_day=today,last_reassessed_zone=zone where user_id=owner_id;
  if not feedback_replacement and (current_card.first_viewed_at is null or current_card.first_viewed_at+interval '24 hours'>as_of
   or s.last_replaced_at+interval '24 hours'>as_of or s.last_reassessed_day=today and s.last_reassessed_zone=zone) then return current_card.id;end if;
  current_score=private.home_score(current_card.id,owner_id,as_of);
 end if;
 select d.id,private.home_score(d.id,owner_id,as_of) into best,best_score from private.home_discoveries d
 where d.user_id=owner_id and d.status='verified' and d.id is distinct from current_card.id and private.home_candidate_valid(d.id,owner_id)
 order by private.home_score(d.id,owner_id,as_of) desc,d.validated_at desc,d.id limit 1;
 if current_score is not null and (best is null or best_score<current_score+8) then return current_card.id;end if;
 if current_card.id is not null then update private.home_discoveries set replaced_at=as_of where id=current_card.id;end if;
 update private.home_discovery_state set selected_id=best,last_replaced_at=case when best is distinct from s.selected_id then as_of else last_replaced_at end,last_reassessed_day=today,last_reassessed_zone=zone where user_id=owner_id;
 if best is not null then update private.home_discoveries set published_at=coalesce(published_at,as_of),selection_rationale=jsonb_build_object('score',best_score,'prior_score',current_score,'strategy',strategy,'evidence',evidence_strength,'usefulness',usefulness,'initial_heuristic',true,'replacement',case when feedback_replacement then 'feedback' when current_score is null then 'initial_or_invalid' else 'meaningful_improvement' end) where id=best;end if;
 return best;
end $$;
create function public.reassess_home_discovery(caller_id uuid) returns uuid language sql security invoker set search_path='' as $$select private.choose_home_discovery(caller_id)$$;

create function private.read_home_discovery(target_id uuid) returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='8s' as $$
declare owner_id uuid=auth.uid();target uuid;d private.home_discoveries;sources jsonb;pending boolean;
begin
 if owner_id is null then raise insufficient_privilege;end if;
 if not exists(select 1 from public.context_preferences where user_id=owner_id and enabled) then return jsonb_build_object('status','disabled','discovery',null);end if;
 target=case when target_id is null then private.choose_home_discovery(owner_id) else target_id end;
 if not private.home_candidate_valid(target,owner_id) then
  pending=exists(select 1 from private.home_discoveries where user_id=owner_id and status in('pending','processing'))
  or exists(select 1 from private.note_embeddings where user_id=owner_id and model='text-embedding-3-small' and input_version=1 and status in('pending','processing'));
  return jsonb_build_object('status',case when target_id is not null then 'unavailable' when pending then 'pending' else 'empty' end,'discovery',null);
 end if;
 select * into d from private.home_discoveries where id=target and user_id=owner_id;
 select jsonb_agg(jsonb_build_object('note_id',n.id,'title',coalesce(nullif(n.title,''),'Untitled thought'),'input_hash',s.input_hash,'source_version',s.source_updated_at,'captured_at',s.captured_at,'field',s.field,'quote',s.quote) order by s.captured_at nulls last,s.note_id) into sources
 from private.home_discovery_sources s join public.notes n on n.id=s.note_id and n.user_id=s.user_id where s.discovery_id=target and s.user_id=owner_id;
 return jsonb_build_object('status','ready','discovery',jsonb_build_object('id',d.id,'observation',d.observation,'explanation',d.explanation,
 'why_now',case when d.relevance_until>now() then d.why_now else null end,'uncertainty',d.uncertainty,'kind',d.kind,'sources',sources,'created_at',d.created_at,'validated_at',d.validated_at));
end $$;
create function public.read_home_discovery(target_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$ select private.read_home_discovery(target_id) $$;
create function private.respond_home_discovery(target_id uuid,action text) returns void
language plpgsql security definer set search_path='' as $$
declare owner_id uuid=auth.uid();d private.home_discoveries;
begin
 if owner_id is null then raise insufficient_privilege;end if;
 if action not in('shown','viewed','dismissed','not_useful') then raise invalid_parameter_value;end if;
 select * into d from private.home_discoveries where id=target_id and user_id=owner_id for update;
 if d.id is null or not private.home_candidate_valid(d.id,owner_id) then raise no_data_found;end if;
 if action='shown' then update private.home_discoveries set first_shown_at=coalesce(first_shown_at,now()) where id=d.id;
 elsif action='viewed' then update private.home_discoveries set first_shown_at=coalesce(first_shown_at,now()),first_viewed_at=coalesce(first_viewed_at,now()) where id=d.id;
 else
  update private.home_discoveries set feedback=action,feedback_at=now() where id=d.id;
  if exists(select 1 from private.home_discovery_state where user_id=owner_id and selected_id=d.id) then perform private.choose_home_discovery(owner_id,now(),true);end if;
 end if;
end $$;
create function public.respond_home_discovery(target_id uuid,action text) returns void language sql security invoker set search_path='' as $$select private.respond_home_discovery(target_id,action)$$;

create function private.home_source_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare target uuid;owner_id uuid;deleting boolean=false;
begin
 if tg_table_name='notes' then target=old.id;owner_id=old.user_id;deleting=tg_op='DELETE';
 elsif tg_table_name='note_embeddings' then target=new.note_id;owner_id=new.user_id;
 else target=case when tg_op='DELETE' then old.note_id else new.note_id end;owner_id=case when tg_op='DELETE' then old.user_id else new.user_id end;end if;
 update private.home_discoveries d set status='invalid',rejection_code='source_changed' where d.user_id=owner_id and d.status in('pending','processing','verified','failed')
 and exists(select 1 from private.home_discovery_sources s where s.discovery_id=d.id and s.note_id=target)
 and (deleting or not private.home_sources_current(d.id,owner_id));
 if not deleting then
  -- Restoring an exclusion/consent with unchanged inputs can reuse already
  -- verified evidence. Negative feedback remains separate and cannot be erased.
  update private.home_discoveries d set status='verified',rejection_code=null where d.user_id=owner_id and d.status='invalid' and d.observation is not null and d.verification is not null
  and exists(select 1 from private.home_discovery_sources s where s.discovery_id=d.id and s.note_id=target) and private.home_sources_current(d.id,owner_id);
  update private.note_embeddings set home_checked_hash=null where note_id=target and user_id=owner_id and home_checked_hash is not null
  and not exists(select 1 from private.home_discovery_sources s where s.note_id=target and s.user_id=owner_id and s.input_hash=private.home_fingerprint(target,owner_id));
 end if;
 if tg_table_name='notes' and deleting then return old;end if;return null;
end $$;
create trigger zz_home_note_changed after update of title,content,created_at,import_metadata on public.notes for each row execute function private.home_source_changed();
create trigger home_note_deleted before delete on public.notes for each row execute function private.home_source_changed();
create trigger zz_home_context_changed after update of user_context,answer on public.note_contexts for each row execute function private.home_source_changed();
create trigger zz_home_source_changed after update or delete on public.note_sources for each row execute function private.home_source_changed();
create trigger zz_home_exclusion_changed after insert or delete on public.flashback_exclusions for each row execute function private.home_source_changed();
create trigger zz_home_embedding_changed after update of input_hash,status on private.note_embeddings for each row execute function private.home_source_changed();
create function private.home_consent_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.enabled then update private.home_discoveries set status='invalid',rejection_code='consent' where user_id=new.user_id and status in('pending','processing','verified','failed');update private.home_discovery_state set selected_id=null where user_id=new.user_id;end if;return null;
end $$;
create trigger zz_home_consent_changed after update of enabled on public.context_preferences for each row execute function private.home_consent_changed();

-- Share the existing minute worker wake-up; daily publication reassessment is
-- read-only with respect to AI processing. At most four extra owners per wake.
create function public.home_discovery_backlog() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('user_id',user_id,'scope','all','home_only',true)),'[]') from(
 select s.user_id from private.home_discovery_state s join public.context_preferences c on c.user_id=s.user_id and c.enabled
 left join private.semantic_runs r on r.user_id=s.user_id
 where (r.user_id is null or r.status<>'processing' or r.started_at<now()-interval '2 minutes') and
 ((s.last_reassessed_day is distinct from (now() at time zone coalesce((select timezone from public.recall_preferences where user_id=s.user_id),'UTC'))::date)
 or public.home_discovery_budget(s.user_id) and (
  exists(select 1 from private.note_embeddings e where e.user_id=s.user_id and e.model='text-embedding-3-small' and e.input_version=1 and e.status='ready' and e.home_checked_hash is distinct from e.input_hash and private.home_note(e.note_id,s.user_id) is not null)
  or exists(select 1 from private.home_discoveries d where d.user_id=s.user_id and (d.status in('pending','failed') or d.status='processing' and d.started_at<now()-interval '2 minutes') and d.attempts<3 and d.available_at<=now() and private.home_sources_current(d.id,s.user_id))))
 order by s.last_investigated_at nulls first,s.user_id limit 4)x
$$;
-- Bookkeeping only: do not activate historical imports or change index consent.
insert into private.home_discovery_state(user_id) select distinct user_id from private.note_embeddings on conflict do nothing;
create function private.home_index_ready() returns trigger language plpgsql security definer set search_path='' as $$
begin if new.status='ready' then insert into private.home_discovery_state(user_id) values(new.user_id) on conflict do nothing;end if;return null;end $$;
create trigger home_index_ready after insert or update of status on private.note_embeddings for each row execute function private.home_index_ready();

-- Development inspection is off by default and additionally service-only. It
-- exposes categorical diagnostics and identifiers, never raw notes or excerpts.
create function public.home_discovery_debug(caller_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from private.home_discovery_state where user_id=caller_id and development_enabled) then raise insufficient_privilege using message='Development inspection is disabled.';end if;
 select jsonb_build_object('selected_id',s.selected_id,'investigation_turn',s.investigation_turn,'hourly_attempts',s.attempts,'window_start',s.window_start,
 'candidates',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'status',d.status,'strategy',d.strategy,'sources',d.source_count,'rejection',d.rejection_code,'rationale',d.selection_rationale,'diagnostics',d.diagnostics) order by d.created_at desc) from (select * from private.home_discoveries where user_id=caller_id order by created_at desc limit 20)d),'[]')) into result from private.home_discovery_state s where s.user_id=caller_id;
 return result;
end $$;

do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','private') and p.proname in
 ('home_fingerprint','home_note','home_sources_current','home_candidate_valid','home_discovery_budget','home_discovery_anchor','mark_home_discovery_anchor','enqueue_home_discovery','claim_home_discovery','finish_home_discovery','fail_home_discovery','home_score','choose_home_discovery','reassess_home_discovery','read_home_discovery','respond_home_discovery','home_source_changed','home_consent_changed','home_discovery_backlog','home_index_ready','home_discovery_debug') loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
grant execute on function private.read_home_discovery(uuid),public.read_home_discovery(uuid),private.respond_home_discovery(uuid,text),public.respond_home_discovery(uuid,text) to authenticated;
notify pgrst,'reload schema';
