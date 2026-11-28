-- 500 synthetic notes; deterministic placeholder vectors exercise retrieval,
-- scheduler bounds and consent, NOT embedding quality. Rollback hides the
-- fixture from scheduled workers and sends zero notes to any paid provider.
begin;
set local statement_timeout='90s';
select set_config('test.home_scale',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.home_scale')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.home_scale')::uuid,true);
insert into public.notes(user_id,title,content,created_at)
select current_setting('test.home_scale')::uuid,'Synthetic thought '||i,
  case mod(i,5) when 0 then 'I collect observations on walks to develop material for essays. '
  when 1 then 'I use short morning sessions to draft an essay from observed details. '
  when 2 then 'I plan bicycle repairs and check tyre pressure. '
  when 3 then 'I compare a recipe for soup with lentils and herbs. '
  else 'I need to replace a leaking garden hose. ' end || 'Fixture item '||i,
  now()-(i::text||' days')::interval from generate_series(1,500)i;
update private.note_embeddings set status='ready',embedding=('[1,'||repeat('0,',1534)||'0]')::extensions.vector,completed_at=now()
where user_id=current_setting('test.home_scale')::uuid;
set local role service_role;
do $$
declare u uuid=current_setting('test.home_scale')::uuid;g jsonb;t timestamptz;elapsed numeric;seen uuid[]='{}';buckets text[]='{}';all_ids uuid[];candidate_id uuid;i integer;
begin
 t=clock_timestamp();
 for i in 1..8 loop
  g=public.home_discovery_anchor(u);
  if g is null or jsonb_array_length(g->'nodes')>13 then raise exception 'Candidate bound failed at 500 notes';end if;
  if (g->>'anchor_id')::uuid=any(seen) then raise exception 'Repeated checked anchor instead of distributed investigation';end if;
  seen=array_append(seen,(g->>'anchor_id')::uuid);
  buckets=array_append(buckets,g->>'bucket');
  perform public.mark_home_discovery_anchor(u,(g->>'anchor_id')::uuid,g->>'hash',g->>'bucket');
 end loop;
 elapsed=extract(epoch from clock_timestamp()-t)*1000;
 perform set_config('test.home_scale_ms',round(elapsed)::text,true);
 if elapsed>30000 then raise exception 'Eight bounded retrieval passes too slow: % ms',elapsed;end if;
 if (select count(distinct b) from unnest(buckets)b)<4 then raise exception 'Historical work did not rotate across date buckets';end if;
 if jsonb_array_length(public.home_discovery_backlog())>4 then raise exception 'Home scheduler owner bound exceeded';end if;
 if exists(select 1 from private.semantic_usage where user_id=u) then raise exception 'Scale fixture caused paid processing';end if;
 -- Once representations are investigated, a new day only reassesses saved
 -- candidates. It must not reset checks or create model work.
 update private.note_embeddings set home_checked_hash=input_hash where user_id=u;
 perform private.choose_home_discovery(u,now()+interval '1 day');
 if public.home_discovery_anchor(u) is not null then raise exception 'Day change re-enqueued unchanged collection';end if;
 if exists(select 1 from private.home_discoveries where user_id=u) then raise exception 'Cheap reassessment manufactured AI work';end if;
 -- Mock 200 already-verified records solely to exercise saved-candidate ranking
 -- cost. These do NOT measure model grounding or conceptual quality.
 select array_agg(id order by id) into all_ids from public.notes where user_id=u;
 for i in 1..200 loop
  insert into private.home_discoveries(user_id,input_key,anchor_id,strategy,status,source_count,kind,card_text,observation,explanation,facet,evidence_strength,usefulness,validated_at)
  values(u,'scale-mock-'||i,all_ids[i*2-1],'older_collection','verified',2,'connection','You wrote a synthetic fixture.','Synthetic candidate fixture.','Mocked verification for persistence cost only.','scale-fixture-'||i,'explicit','complementary_detail',now()) returning id into candidate_id;
  insert into private.home_discovery_sources(discovery_id,user_id,note_id,input_hash,source_updated_at,captured_at,field,quote)
  select candidate_id,u,n.id,private.home_fingerprint(n.id,u),n.updated_at,private.semantic_captured_at(n),'content',n.content from public.notes n where n.user_id=u and n.id=any(array[all_ids[i*2-1],all_ids[i*2]]);
 end loop;
 t=clock_timestamp();
 if private.choose_home_discovery(u) is null then raise exception 'Saved candidate selection failed';end if;
 elapsed=extract(epoch from clock_timestamp()-t)*1000;
 perform set_config('test.home_selection_ms',round(elapsed)::text,true);
 if elapsed>5000 then raise exception 'Cached selection too slow: % ms',elapsed;end if;
end $$;
reset role;
select 'PASS: 500 notes, eight distinct bounded anchors/date buckets, 200 cached candidates, scheduler <=4 Home owners, no time-triggered AI work, zero provider calls' as result,current_setting('test.home_scale_ms')::integer as eight_retrievals_ms,current_setting('test.home_selection_ms')::integer as selection_ms;
rollback;
