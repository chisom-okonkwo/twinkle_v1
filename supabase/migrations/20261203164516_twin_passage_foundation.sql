-- Shared semantic infrastructure extension: literal passages, not a second corpus.
create table public.twin_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false, history_enabled boolean not null default false,
 enabled_at timestamptz not null default now()
);
alter table public.twin_preferences enable row level security;
revoke all on public.twin_preferences from public,anon,authenticated;
grant select on public.twin_preferences to authenticated;
grant all on public.twin_preferences to service_role;
create policy "Read own Twin consent" on public.twin_preferences for select to authenticated using(user_id=(select auth.uid()));

create table private.semantic_passages (
 id uuid primary key default gen_random_uuid(), note_id uuid not null,user_id uuid not null,
 field text not null check(field in('title','content','user_context','answer','confirmed_source')),
 ordinal integer not null, start_char integer not null, text_content text not null check(char_length(text_content) between 1 and 1400),
 source_hash text not null, representation_version integer not null default 1 check(representation_version=1),
 model text not null default 'text-embedding-3-small' check(model='text-embedding-3-small'),
 dimensions integer not null default 1536 check(dimensions=1536),embedding extensions.vector(1536),
 search_vector tsvector generated always as(to_tsvector('english',text_content)) stored,
 status text not null default 'pending' check(status in('pending','processing','ready','failed')),
 token uuid,started_at timestamptz,available_at timestamptz not null default now(),attempts integer not null default 0,
 foreign key(note_id,user_id) references public.notes(id,user_id) on delete cascade,
 unique(note_id,field,ordinal)
);
create index semantic_passage_owner on private.semantic_passages(user_id,note_id);
create index semantic_passage_due on private.semantic_passages(available_at,user_id) where status<>'ready';
create index semantic_passage_terms on private.semantic_passages using gin(search_vector);
alter table private.semantic_passages enable row level security;
revoke all on private.semantic_passages from public,anon,authenticated;
grant all on private.semantic_passages to service_role;

-- Original field spelling/whitespace is retained. Generated context is never evidence.
create function private.twin_fields(target_id uuid,owner_id uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('title',coalesce(n.title,''),'content',n.content,'user_context',coalesce(c.user_context,''),'answer',coalesce(c.answer,''),
 'confirmed_source',case when s.source_type is null then '' else concat_ws(E'\n',s.source_type,s.name,s.url,s.description) end)
 from public.notes n left join public.note_contexts c on c.note_id=n.id and c.user_id=n.user_id
 left join public.note_sources s on s.note_id=n.id and s.user_id=n.user_id where n.id=target_id and n.user_id=owner_id
$$;
create function private.twin_hash(target_id uuid,owner_id uuid) returns text language sql stable set search_path='' as $$
 select encode(extensions.digest('twin-passages-v1:'||private.twin_fields(n.id,n.user_id)::text||coalesce(n.import_metadata::text,'')||n.created_at::text||n.capture_method,'sha256'),'hex') from public.notes n where n.id=target_id and n.user_id=owner_id
$$;
create function private.prepare_twin_note(target_id uuid,owner_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare fields jsonb; fingerprint text; f record; pos integer; cut integer; part text; boundary integer; ordinal integer;
begin
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=owner_id and t.enabled and c.enabled) then return;end if;
 fingerprint=private.twin_hash(target_id,owner_id);if fingerprint is null then return;end if;
 if exists(select 1 from private.semantic_passages where note_id=target_id and user_id=owner_id and source_hash=fingerprint) then return;end if;
 delete from private.semantic_passages where note_id=target_id and user_id=owner_id;
 fields=private.twin_fields(target_id,owner_id);
 for f in select key,value from jsonb_each_text(fields) loop
  pos=1;ordinal=0;
  while pos<=char_length(f.value) loop
   part=substr(f.value,pos,1400);cut=char_length(part);
   if pos+cut<=char_length(f.value) then
    -- Prefer paragraph/sentence boundaries in the latter half; never join fragments.
    select max(m[1]::integer) into boundary from regexp_matches((select string_agg(case when substr(part,i,2) in(E'\n\n','. ','? ','! ') then i::text||',' else '' end,'' order by i) from generate_series(700,1399)i),'([0-9]+),','g')m;
    if boundary is not null then cut=boundary;else
     select max(i) into boundary from generate_series(700,1399)i where substr(part,i,1)~'\s';
     if boundary is not null then cut=boundary;end if;
    end if;
   end if;
   part=substr(f.value,pos,cut);
   if part~'[[:alnum:]]' then insert into private.semantic_passages(note_id,user_id,field,ordinal,start_char,text_content,source_hash) values(target_id,owner_id,f.key,ordinal,pos-1,part,fingerprint);ordinal=ordinal+1;end if;
   pos=pos+cut;
  end loop;
 end loop;
end $$;
create function private.twin_source_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='notes' then perform private.prepare_twin_note(new.id,new.user_id);else perform private.prepare_twin_note(new.note_id,new.user_id);end if;return null;
end $$;
create trigger twin_note_changed after insert or update of title,content,capture_method,created_at,import_metadata on public.notes for each row execute function private.twin_source_changed();
create trigger twin_context_changed after insert or update of user_context,answer on public.note_contexts for each row execute function private.twin_source_changed();
create trigger twin_source_changed after insert or update on public.note_sources for each row execute function private.twin_source_changed();
-- Source-row removal is supported even if a future client uses DELETE rather than the current empty-row update.
create function private.twin_source_deleted() returns trigger language plpgsql security definer set search_path='' as $$begin perform private.prepare_twin_note(old.note_id,old.user_id);return null;end $$;
create trigger twin_source_deleted after delete on public.note_sources for each row execute function private.twin_source_deleted();

create function public.set_twin_consent(allow_twin boolean,include_history boolean default false) returns void language plpgsql security definer set search_path='' as $$
declare owner_id uuid=auth.uid(); n record;
begin
 if owner_id is null then raise insufficient_privilege;end if;
 if allow_twin and not exists(select 1 from public.context_preferences where user_id=owner_id and enabled) then raise exception 'CONTEXT_DISABLED';end if;
 insert into public.twin_preferences(user_id,enabled,history_enabled) values(owner_id,allow_twin,allow_twin and include_history)
 on conflict(user_id) do update set enabled=excluded.enabled,history_enabled=excluded.history_enabled;
 if not allow_twin then delete from private.semantic_passages where user_id=owner_id;return;end if;
 if include_history then for n in select id from public.notes where user_id=owner_id loop perform private.prepare_twin_note(n.id,owner_id);end loop;end if;
end $$;
create function private.twin_consent_changed() returns trigger language plpgsql security definer set search_path='' as $$begin
 if not new.enabled then update public.twin_preferences set enabled=false,history_enabled=false where user_id=new.user_id;delete from private.semantic_passages where user_id=new.user_id;end if;return null;end $$;
create trigger twin_consent_changed after update of enabled on public.context_preferences for each row execute function private.twin_consent_changed();

-- Shared owner lease/hourly embedding budget; no new queue or external worker.
create function public.twin_backlog() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(user_id),'[]') from(select distinct p.user_id from private.semantic_passages p join public.twin_preferences t using(user_id) join public.context_preferences c using(user_id) where t.enabled and c.enabled and p.status<>'ready' and p.attempts<5 and p.available_at<=now() and(p.status<>'processing' or p.started_at<now()-interval '2 minutes') limit 4)x
$$;
create function public.claim_twin_passages(caller_id uuid,run_token uuid) returns jsonb language plpgsql set search_path='' as $$
declare ids uuid[];remaining integer;result jsonb;
begin
 select greatest(0,512-embedding_attempts) into remaining from private.semantic_runs where user_id=caller_id and token=run_token and status='processing' for update;
 if remaining is null or not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then return '[]';end if;
 select array_agg(id) into ids from(select p.id from private.semantic_passages p where p.user_id=caller_id and p.attempts<5 and p.available_at<=now() and(p.status in('pending','failed') or p.status='processing' and p.started_at<now()-interval '2 minutes') and p.source_hash=private.twin_hash(p.note_id,caller_id) order by p.available_at,p.id limit least(16,remaining) for update skip locked)x;
 if coalesce(cardinality(ids),0)=0 then return '[]';end if;
 update private.semantic_passages set status='processing',token=gen_random_uuid(),started_at=now(),attempts=attempts+1 where id=any(ids);
 update private.semantic_runs set embedding_attempts=embedding_attempts+cardinality(ids) where user_id=caller_id and token=run_token;
 select jsonb_agg(jsonb_build_object('id',id,'token',token,'hash',source_hash,'input',text_content)) into result from private.semantic_passages where id=any(ids);return result;
end $$;
create function public.finish_twin_passages(caller_id uuid,results jsonb,failure boolean default false) returns integer language plpgsql set search_path='' as $$
declare r jsonb;count_changed integer=0;affected integer;
begin
 if jsonb_typeof(results)<>'array' or jsonb_array_length(results)>16 then raise exception 'INVALID_BATCH';end if;
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then return 0;end if;
 for r in select * from jsonb_array_elements(results) loop
  update private.semantic_passages p set embedding=case when failure then null else (r->>'embedding')::extensions.vector(1536) end,
   status=case when failure then 'failed' else 'ready' end,available_at=now()+power(2,attempts)*interval '1 minute'
  where user_id=caller_id and id=(r->>'id')::uuid and token=(r->>'token')::uuid and source_hash=r->>'hash' and status='processing' and source_hash=private.twin_hash(note_id,caller_id);
  get diagnostics affected=row_count;count_changed=count_changed+affected;
 end loop;return count_changed;
end $$;

-- A bounded hybrid candidate operation. Callers cannot execute this directly.
create function public.twin_retrieve(caller_id uuid,query_text text,query_vector text default null,target_id uuid default null,range_start timestamptz default null,range_end timestamptz default null,method text default null,source_name text default null,page_offset integer default 0) returns jsonb language plpgsql stable set search_path='' set statement_timeout='8s' as $$
declare result jsonb; q tsquery; v extensions.vector(1536);
begin
 if char_length(query_text) not between 1 and 600 or page_offset not between 0 and 480 or method is not null and method not in('text','image','audio') or range_start>=range_end then raise exception 'INVALID_QUERY';end if;
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then raise exception 'TWIN_DISABLED';end if;
 if target_id is not null and not exists(select 1 from public.notes where id=target_id and user_id=caller_id) then raise insufficient_privilege;end if;
 q=websearch_to_tsquery('english',query_text);v=query_vector::extensions.vector(1536);
 with owned as materialized(select p.*,n.title,n.capture_method,n.created_at,n.updated_at,n.import_metadata,private.semantic_captured_at(n) as captured_at
 from private.semantic_passages p join public.notes n on n.id=p.note_id and n.user_id=p.user_id
 where p.user_id=caller_id and p.source_hash=private.twin_hash(p.note_id,caller_id)
 and(target_id is null or p.note_id=target_id) and(method is null or n.capture_method=method or exists(select 1 from public.note_attachments a join public.note_captures cap on cap.id=a.capture_id and cap.user_id=a.user_id where a.note_id=n.id and a.user_id=caller_id and cap.kind=method))
 and(range_start is null or private.semantic_captured_at(n)>=range_start) and(range_end is null or private.semantic_captured_at(n)<range_end)
 and(source_name is null or exists(select 1 from public.note_sources s where s.note_id=n.id and s.user_id=caller_id and concat_ws(' ',s.name,s.url,s.description) ilike '%'||source_name||'%'))),
 lexical as(select id,row_number() over(order by ts_rank_cd(search_vector,q) desc,id) as rank from owned where search_vector@@q order by ts_rank_cd(search_vector,q) desc,id limit 96),
 semantic as(select id,row_number() over(order by embedding operator(extensions.<=>) v,id) as rank,1-(embedding operator(extensions.<=>) v) as similarity from owned where v is not null and status='ready' and embedding is not null order by embedding operator(extensions.<=>) v,id limit 96),
 ranked as(select o.*,coalesce(1.0/(30+l.rank),0)+coalesce(1.0/(30+s.rank),0) as score from owned o left join lexical l using(id) left join semantic s using(id) where l.id is not null or s.similarity>=0.30),
 diverse as(select *,row_number() over(partition by note_id order by score desc,id) as note_rank from ranked),
 selected as(select * from diverse where note_rank<=2 order by score desc,note_id,id offset page_offset limit 24)
 select jsonb_build_object('passages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'note_id',note_id,'field',field,'start',start_char,'text',text_content,'hash',source_hash,'title',title,'capture_method',capture_method,'date',captured_at,'updated_at',updated_at,'imported',import_metadata is not null,'score',score) order by score desc,note_id,id) from selected),'[]'),
 'eligible_notes',(select count(distinct note_id) from owned),'matched_notes',(select count(distinct note_id) from ranked),'pending_passages',(select count(*) from owned where status<>'ready'),'unknown_dates',(select count(distinct note_id) from owned where captured_at is null),'has_more',(select count(*)>page_offset+24 from diverse where note_rank<=2)) into result;return result;
end $$;
create function public.twin_validate(caller_id uuid,references_json jsonb) returns boolean language sql stable set search_path='' as $$
 select jsonb_typeof(references_json)='array' and jsonb_array_length(references_json)<=24 and exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled)
 and not exists(select 1 from jsonb_array_elements(references_json)r where not exists(select 1 from private.semantic_passages p where p.user_id=caller_id and p.id=(r->>'id')::uuid and p.source_hash=r->>'hash' and p.source_hash=private.twin_hash(p.note_id,caller_id) and p.text_content=r->>'text'))
$$;
-- Service RPCs require a verified caller derived at the authenticated Edge boundary.
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','private') and (p.proname like 'twin_%' or p.proname in('prepare_twin_note','claim_twin_passages','finish_twin_passages','set_twin_consent')) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);
 end loop;end $$;
grant execute on function public.set_twin_consent(boolean,boolean) to authenticated;
-- Extend the existing scheduled wake without changing its Home/Bursts work.
create or replace function private.run_semantic_schedule() returns void language plpgsql security definer set search_path='' as $$
declare endpoint text;credential text;home_pending boolean=false;
begin
 begin perform public.prepare_bursts_backlog();exception when others then null;end;
 if to_regprocedure('public.home_discovery_backlog()') is not null then execute 'select jsonb_array_length(public.home_discovery_backlog())>0' into home_pending;end if;
 if not exists(select 1 from private.semantic_scopes where needs_work and available_at<=now()) and not home_pending and jsonb_array_length(public.twin_backlog())=0 then return;end if;
 select project_url into endpoint from private.recall_config where id;if endpoint is null then return;end if;
 select decrypted_secret into credential from vault.decrypted_secrets where name='twinkle_semantic_worker';
 perform net.http_post(url:=endpoint||'/functions/v1/semantic-worker',headers:=jsonb_build_object('Content-Type','application/json','x-semantic-secret',credential),body:='{}',timeout_milliseconds:=10000);
exception when others then null;end $$;
notify pgrst,'reload schema';
