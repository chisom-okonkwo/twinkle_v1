-- Cover cascading ownership FKs, and bound expensive publication rechecks.
create index home_discoveries_anchor_owner on private.home_discoveries(anchor_id,user_id);
create index home_sources_discovery_owner on private.home_discovery_sources(discovery_id,user_id);
create index home_state_selected_owner on private.home_discovery_state(selected_id,user_id);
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
 -- Published candidates were independently verified. Bound their final
 -- freshness recheck to the best 24 cached candidates; ranking never grants
 -- eligibility and a failed current-source check can never publish a card.
 with windowed as materialized (
  select d.id,private.home_score(d.id,owner_id,as_of) score,d.validated_at from private.home_discoveries d
  where d.user_id=owner_id and d.status='verified' and d.feedback is null and d.id is distinct from current_card.id
  and not exists(select 1 from private.home_discoveries denied where denied.user_id=owner_id and denied.family_key=d.family_key and denied.feedback is not null)
  and not exists(select 1 from private.home_discoveries seen where seen.user_id=owner_id and seen.family_key=d.family_key and seen.replaced_at>as_of-interval '7 days')
  order by score desc,d.validated_at desc,d.id limit 24)
 select w.id,w.score into best,best_score from windowed w where private.home_candidate_valid(w.id,owner_id) order by w.score desc,w.validated_at desc,w.id limit 1;
 if current_score is not null and (best is null or best_score<current_score+8) then return current_card.id;end if;
 if current_card.id is not null then update private.home_discoveries set replaced_at=as_of where id=current_card.id;end if;
 update private.home_discovery_state set selected_id=best,last_replaced_at=case when best is distinct from s.selected_id then as_of else last_replaced_at end,last_reassessed_day=today,last_reassessed_zone=zone where user_id=owner_id;
 if best is not null then update private.home_discoveries set published_at=coalesce(published_at,as_of),selection_rationale=jsonb_build_object('score',best_score,'prior_score',current_score,'strategy',strategy,'evidence',evidence_strength,'usefulness',usefulness,'initial_heuristic',true,'replacement',case when feedback_replacement then 'feedback' when current_score is null then 'initial_or_invalid' else 'meaningful_improvement' end) where id=best;end if;
 return best;
end $$;
