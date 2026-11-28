-- Historical candidate windows may reveal a useful supported subset.
-- Recent/new-evidence strategies still require their originating anchor.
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
 if cardinality(ids)<>jsonb_array_length(o->'evidence') or (d.strategy<>'older_collection' and not d.anchor_id=any(ids)) then raise invalid_parameter_value;end if;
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
 update private.home_discoveries set status='verified',source_count=cardinality(ids),anchor_id=case when d.anchor_id=any(ids) then d.anchor_id else ids[1] end,kind=o->>'kind',card_text=o->>'card_text',observation=o->>'observation',explanation=o->>'explanation',why_now=o->>'why_now',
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
