-- Fix claim variables and suppress recently replaced observation families.
create or replace function public.claim_home_discovery(caller_id uuid,run_token uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare d private.home_discoveries;result jsonb;known jsonb;prior_ids uuid[];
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
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'observation',observation,'explanation',explanation,'facet',facet,'feedback',feedback)),'[]'),coalesce(array_agg(id),'{}') into known,prior_ids from candidates;
 update private.home_discoveries set status='processing',token=gen_random_uuid(),started_at=now(),attempts=attempts+1,known_ids=prior_ids where id=d.id returning * into d;
 insert into private.home_discovery_state(user_id,attempts) values(caller_id,1) on conflict(user_id) do update
 set attempts=case when private.home_discovery_state.window_start=date_trunc('hour',now()) then private.home_discovery_state.attempts+1 else 1 end,window_start=date_trunc('hour',now());
 update private.semantic_runs set validation_attempts=validation_attempts+2 where user_id=caller_id and token=run_token;
 select jsonb_agg(private.home_note(s.note_id,caller_id) order by s.note_id) into result from private.home_discovery_sources s where s.discovery_id=d.id;
 return jsonb_build_object('id',d.id,'token',d.token,'anchor_id',d.anchor_id,'strategy',d.strategy,'notes',result,'known',known);
end $$;

create or replace function private.choose_home_discovery(owner_id uuid,as_of timestamptz default now(),feedback_replacement boolean default false) returns uuid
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
 and not exists(select 1 from private.home_discoveries seen where seen.user_id=owner_id and seen.family_key=d.family_key and seen.replaced_at>as_of-interval '7 days')
 order by private.home_score(d.id,owner_id,as_of) desc,d.validated_at desc,d.id limit 1;
 if current_score is not null and (best is null or best_score<current_score+8) then return current_card.id;end if;
 if current_card.id is not null then update private.home_discoveries set replaced_at=as_of where id=current_card.id;end if;
 update private.home_discovery_state set selected_id=best,last_replaced_at=case when best is distinct from s.selected_id then as_of else last_replaced_at end,last_reassessed_day=today,last_reassessed_zone=zone where user_id=owner_id;
 if best is not null then update private.home_discoveries set published_at=coalesce(published_at,as_of),selection_rationale=jsonb_build_object('score',best_score,'prior_score',current_score,'strategy',strategy,'evidence',evidence_strength,'usefulness',usefulness,'initial_heuristic',true,'replacement',case when feedback_replacement then 'feedback' when current_score is null then 'initial_or_invalid' else 'meaningful_improvement' end) where id=best;end if;
 return best;
end $$;
