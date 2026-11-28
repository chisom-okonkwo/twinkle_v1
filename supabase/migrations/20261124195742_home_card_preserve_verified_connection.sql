-- Preserve verified meaning during a presentation-only format refresh.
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
 return jsonb_build_object('id',d.id,'token',d.token,'anchor_id',d.anchor_id,'strategy',d.strategy,'notes',result,'known',known,'existing',case when d.observation is not null and d.verification is not null and d.verification->'observation_supported'='true'::jsonb and d.verification->'evidence_supported'='true'::jsonb and d.verification->'chronology_supported'='true'::jsonb and d.verification->'uncertainty_sufficient'='true'::jsonb and d.verification->'why_now_supported'='true'::jsonb then
 jsonb_build_object('kind',d.kind,'observation',d.observation,'explanation',d.explanation,'why_now',case when d.relevance_until>now() then d.why_now end,'uncertainty',d.uncertainty,'facet',d.facet,'verification',d.verification,
 'evidence',(select jsonb_agg(jsonb_build_object('id',s.note_id,'field',s.field,'quote',s.quote)) from private.home_discovery_sources s where s.discovery_id=d.id)) end);
end $$;
