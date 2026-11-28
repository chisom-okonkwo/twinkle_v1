-- A concise personal line is independently grounded; long explanation and
-- caveats remain in the detail view. Existing dismissal/history is preserved.
alter table private.home_discoveries add column card_text text check(char_length(card_text) between 10 and 100);
alter table private.home_discoveries alter column prompt_version set default 2;
-- Upgrade uncompleted work and only previously qualified, non-dismissed cards.
-- These calls are necessary for the explicitly requested new card format.
update private.home_discoveries set prompt_version=2,status='pending',token=null,attempts=0,available_at=now()
where status in('pending','processing','failed') or status='verified' and feedback is null and not exists(
 select 1 from private.home_discoveries denied where denied.user_id=home_discoveries.user_id and denied.family_key=home_discoveries.family_key and denied.feedback is not null);
create or replace function public.claim_home_discovery(caller_id uuid,run_token uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare d private.home_discoveries;result jsonb;known jsonb;prior_ids uuid[];
begin
 perform pg_advisory_xact_lock(hashtextextended(caller_id::text,1921));
 if not exists(select 1 from private.semantic_runs where user_id=caller_id and token=run_token and status='processing' and started_at>now()-interval '2 minutes') or not public.home_discovery_budget(caller_id) then return null;end if;
 select * into d from private.home_discoveries x where x.user_id=caller_id and x.prompt_version=2
 and (x.status in('pending','failed') or x.status='processing' and x.started_at<now()-interval '2 minutes')
 and x.available_at<=now() and x.attempts<3 and private.home_sources_current(x.id,caller_id)
 order by case when x.strategy='recent_older' then 0 else 1 end,x.created_at,x.id limit 1 for update skip locked;
 if d.id is null then return null;end if;
 with recent_history as materialized (
 select old.* from private.home_discoveries old where old.user_id=caller_id and old.observation is not null and old.id<>d.id
 order by exists(select 1 from private.home_discovery_sources a join private.home_discovery_sources b on b.note_id=a.note_id and b.user_id=a.user_id where a.discovery_id=d.id and b.discovery_id=old.id) desc,
 (old.feedback is not null) desc,old.first_shown_at desc nulls last,old.validated_at desc limit 20), candidates as (select * from recent_history old where private.home_sources_current(old.id,caller_id))
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'observation',observation,'explanation',explanation,'facet',facet,'feedback',feedback)),'[]'),coalesce(array_agg(id),'{}') into known,prior_ids from candidates;
 update private.home_discoveries set status='processing',token=gen_random_uuid(),started_at=now(),attempts=attempts+1,known_ids=prior_ids where id=d.id returning * into d;
 insert into private.home_discovery_state(user_id,attempts) values(caller_id,1) on conflict(user_id) do update
 set attempts=case when private.home_discovery_state.window_start=date_trunc('hour',now()) then private.home_discovery_state.attempts+1 else 1 end,window_start=date_trunc('hour',now());
 update private.semantic_runs set validation_attempts=validation_attempts+2 where user_id=caller_id and token=run_token;
 select jsonb_agg(private.home_note(s.note_id,caller_id) order by s.note_id) into result from private.home_discovery_sources s where s.discovery_id=d.id;
 return jsonb_build_object('id',d.id,'token',d.token,'anchor_id',d.anchor_id,'strategy',d.strategy,'notes',result,'known',known);
end $$;

create or replace function public.finish_home_discovery(caller_id uuid,target_id uuid,claim_token uuid,result jsonb,diagnostics jsonb default '{}') returns boolean
language plpgsql security invoker set search_path='' as $$
declare d private.home_discoveries;o jsonb;v jsonb;q jsonb;payload jsonb;ids uuid[];prior private.home_discoveries;k text;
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
 if o->>'card_text' is null or char_length(o->>'card_text') not between 10 and 100 or o->>'kind' not in('connection','change','continuity','question') or char_length(o->>'observation') not between 15 and 320 or char_length(o->>'explanation') not between 15 and 420
 or o->>'facet' !~ '^[a-z][a-z0-9-]{4,99}$' or coalesce(char_length(o->>'why_now'),0)>180 or coalesce(char_length(o->>'uncertainty'),0)>240
 or jsonb_typeof(o->'evidence') is distinct from 'array' or jsonb_array_length(o->'evidence') not between 2 and 5 then raise invalid_parameter_value;end if;
 foreach k in array array['card_text_supported','observation_supported','evidence_supported','why_now_supported','chronology_supported','uncertainty_sufficient'] loop
  if v->k is distinct from 'true'::jsonb then raise invalid_parameter_value;end if;
 end loop;
 if v->>'evidence_strength' not in('explicit','qualified') or v->>'usefulness' not in('complementary_detail','documented_difference','specific_continuity','specific_question')
 or v->>'evidence_strength'='qualified' and nullif(o->>'uncertainty','') is null then raise invalid_parameter_value;end if;
 for q in select * from jsonb_array_elements(o->'evidence') loop
  if q->>'field' not in('title','content','user_context','answer','source_name','source_description') or char_length(q->>'quote') not between 2 and 400 then raise invalid_parameter_value;end if;
  payload=private.home_note((q->>'id')::uuid,caller_id);
  if payload is null or strpos(payload->>(q->>'field'),q->>'quote')=0 or not exists(select 1 from private.home_discovery_sources s where s.discovery_id=d.id and s.note_id=(q->>'id')::uuid) then raise invalid_parameter_value;end if;
 end loop;
 select array_agg(distinct(item->>'id')::uuid) into ids from jsonb_array_elements(o->'evidence')item;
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
 update private.home_discoveries set status='verified',source_count=cardinality(ids),kind=o->>'kind',card_text=o->>'card_text',observation=o->>'observation',explanation=o->>'explanation',why_now=o->>'why_now',
 relevance_until=case when o->>'why_now' is not null then (select max(greatest(private.semantic_captured_at(n),case when n.updated_at>coalesce((n.import_metadata->>'imported_at')::timestamptz,n.created_at)+interval '1 second' then n.updated_at end))+interval '7 days'
 from public.notes n where n.user_id=caller_id and n.id=any(ids) and (private.home_note(n.id,caller_id)->>'recent_activity')::boolean) end,uncertainty=o->>'uncertainty',facet=coalesce(prior.facet,o->>'facet'),
 family_key=coalesce(prior.family_key,d.family_key),evidence_strength=v->>'evidence_strength',usefulness=v->>'usefulness',verification=v,validated_at=now(),diagnostics=finish_home_discovery.diagnostics,rejection_code=null where id=d.id;
 if exists(select 1 from private.home_discoveries x where x.user_id=caller_id and x.family_key=coalesce(prior.family_key,d.family_key) and x.feedback is not null) then
  update private.home_discoveries set status='rejected',rejection_code='equivalent_feedback' where id=d.id;
 elsif prior.id is not null and private.home_candidate_valid(prior.id,caller_id) then
  update private.home_discoveries set status='rejected',rejection_code='equivalent_current_observation' where id=d.id;
 end if;
 return true;
end $$;create or replace function private.home_candidate_valid(target_id uuid,owner_id uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from private.home_discoveries d where d.id=target_id and d.user_id=owner_id and d.status='verified' and d.feedback is null
 and d.card_text is not null and d.observation is not null and d.explanation is not null and private.home_sources_current(d.id,owner_id)
 and not exists(select 1 from private.home_discoveries denied where denied.user_id=owner_id and denied.family_key=d.family_key and denied.feedback is not null))
$$;
create or replace function private.read_home_discovery(target_id uuid) returns jsonb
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
 return jsonb_build_object('status','ready','discovery',jsonb_build_object('id',d.id,'card_text',d.card_text,'observation',d.observation,'explanation',d.explanation,
 'why_now',case when d.relevance_until>now() then d.why_now else null end,'uncertainty',d.uncertainty,'kind',d.kind,'sources',sources,'created_at',d.created_at,'validated_at',d.validated_at));
end $$;
notify pgrst,'reload schema';
