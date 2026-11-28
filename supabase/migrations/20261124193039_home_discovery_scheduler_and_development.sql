-- Home reuses current compatible vectors and FR-15 verified edges. Rank a
-- bounded retrieval window before expensive policy/payload checks; never build
-- the full private payload for all 500 collection members on each anchor scan.
create or replace function public.home_discovery_anchor(caller_id uuid) returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='10s' as $$
declare a record; p jsonb; nodes jsonb='[]'; edges jsonb; ids uuid[]='{}'; neighbor record; s private.home_discovery_state;
begin
 if not public.home_discovery_budget(caller_id) then return null;end if;
 insert into private.home_discovery_state(user_id) values(caller_id) on conflict do nothing;
 select * into s from private.home_discovery_state where user_id=caller_id;
 for a in
  with candidates as materialized (
   select n.id,n.updated_at,private.semantic_captured_at(n) captured,
   encode(extensions.digest(coalesce((select min(m.theme_id::text) from public.note_theme_members m where m.note_id=n.id and m.user_id=caller_id),'ungrouped')||':'||coalesce(to_char(private.semantic_captured_at(n) at time zone 'UTC','YYYY-MM'),'unknown'),'sha256'),'hex') bucket,
   coalesce(private.semantic_captured_at(n) between now()-interval '7 days' and now() or n.updated_at>coalesce((n.import_metadata->>'imported_at')::timestamptz,n.created_at)+interval '1 second' and n.updated_at between now()-interval '7 days' and now(),false) recent
   from private.note_embeddings e join public.notes n on n.id=e.note_id and n.user_id=e.user_id
   where e.user_id=caller_id and e.status='ready' and e.model='text-embedding-3-small' and e.input_version=1 and e.home_checked_hash is distinct from e.input_hash),
  ranked as(select c.*,row_number() over(partition by bucket order by captured nulls last,id) bucket_position from candidates c)
  select * from ranked order by case when mod(s.investigation_turn,4)<>3 and recent then 0 else 1 end,
  case when mod(s.investigation_turn,4)<>3 and recent then updated_at end desc nulls last,
  bucket_position,case when bucket>s.historical_cursor then 0 else 1 end,bucket,id limit 8
 loop
  p=private.home_note(a.id,caller_id);
  exit when p is not null;
  -- An ineligible source is checked without exposing it. Existing edit/index
  -- and exclusion triggers reset this marker when its eligibility changes.
  update private.note_embeddings set home_checked_hash=input_hash,home_checked_at=now() where note_id=a.id and user_id=caller_id;
 end loop;
 if p is null then return null;end if;
 nodes=jsonb_build_array(p); ids=array[a.id];
 -- Same cosine distance, compatible embeddings and pair dismissals as the
 -- existing semantic neighbour query. Cap the pre-policy window at 60 and
 -- return at most twelve eligible neighbours; no generative collection scan.
 for neighbor in
  with origin as materialized(select embedding from private.note_embeddings where note_id=a.id and user_id=caller_id and model='text-embedding-3-small' and input_version=1 and status='ready')
  select e.note_id from private.note_embeddings e cross join origin o
  where e.user_id=caller_id and e.status='ready' and e.model='text-embedding-3-small' and e.input_version=1 and e.note_id<>a.id
  and not exists(select 1 from public.related_note_dismissals d where d.user_id=caller_id and d.note_a=least(a.id,e.note_id) and d.note_b=greatest(a.id,e.note_id))
  order by e.embedding operator(extensions.<=>) o.embedding,e.note_id limit 60
 loop
  p=private.home_note(neighbor.note_id,caller_id);
  if p is not null then nodes=nodes||jsonb_build_array(p);ids=array_append(ids,neighbor.note_id);end if;
  exit when cardinality(ids)>=13;
 end loop;
 with owned as materialized(select e.* from private.note_embeddings e where e.user_id=caller_id and e.note_id=any(ids) and e.status='ready' and e.model='text-embedding-3-small' and e.input_version=1)
 select coalesce(jsonb_agg(jsonb_build_object('a',x.note_id,'b',y.note_id,'similarity',greatest(-1,least(1,1-(x.embedding operator(extensions.<=>) y.embedding))),
 'related',exists(select 1 from public.note_relations r join public.notes na on na.id=r.note_id and na.user_id=r.user_id join public.notes nb on nb.id=r.related_id and nb.user_id=r.user_id
 where r.user_id=caller_id and r.score>=85 and least(r.note_id,r.related_id)=x.note_id and greatest(r.note_id,r.related_id)=y.note_id
 and strpos(private.theme_text(na.content),private.theme_text(r.origin_quote))>0 and strpos(private.theme_text(nb.content),private.theme_text(r.related_quote))>0))),'[]') into edges from owned x join owned y on x.note_id<y.note_id;
 return jsonb_build_object('anchor_id',a.id,'hash',private.home_fingerprint(a.id,caller_id),'bucket',a.bucket,'nodes',nodes,'edges',edges);
end $$;

-- Keep the existing Cron, URL and Vault credential. Quiet Home work must also
-- wake the minute worker even when no theme scope currently needs processing.
create or replace function private.run_semantic_schedule() returns void language plpgsql security definer set search_path='' as $$
declare endpoint text;credential text;
begin
 if not exists(select 1 from private.semantic_scopes where needs_work and available_at<=now()) and jsonb_array_length(public.home_discovery_backlog())=0 then return;end if;
 select project_url into endpoint from private.recall_config where id;if endpoint is null then return;end if;
 select decrypted_secret into credential from vault.decrypted_secrets where name='twinkle_semantic_worker';
 perform net.http_post(url:=endpoint||'/functions/v1/semantic-worker',headers:=jsonb_build_object('Content-Type','application/json','x-semantic-secret',credential),body:='{}',timeout_milliseconds:=10000);
exception when others then null;
end $$;

-- No public debug HTTP endpoint. This service-only database operation is also
-- disabled per owner by default. It uses the existing protected worker request.
create function public.trigger_home_discovery_debug(caller_id uuid) returns bigint language plpgsql security invoker set search_path='' as $$
declare endpoint text;credential text;request_id bigint;
begin
 if not exists(select 1 from private.home_discovery_state where user_id=caller_id and development_enabled) then raise insufficient_privilege using message='Development inspection is disabled.';end if;
 select project_url into endpoint from private.recall_config where id;
 select decrypted_secret into credential from vault.decrypted_secrets where name='twinkle_semantic_worker';
 if endpoint is null or credential is null then raise exception 'Worker configuration unavailable';end if;
 select net.http_post(url:=endpoint||'/functions/v1/semantic-worker',headers:=jsonb_build_object('Content-Type','application/json','x-semantic-secret',credential),body:=jsonb_build_object('development_owner',caller_id),timeout_milliseconds:=10000) into request_id;
 return request_id;
end $$;
revoke all on function public.trigger_home_discovery_debug(uuid) from public,anon,authenticated;
grant execute on function public.trigger_home_discovery_debug(uuid) to service_role;
notify pgrst,'reload schema';
