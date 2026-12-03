create function public.twin_retrieve(caller_id uuid,query_text text,query_vector text,target_id uuid,range_start timestamptz,range_end timestamptz,method text,source_name text,page_offset integer,selection_order text) returns jsonb language plpgsql stable set search_path='' set statement_timeout='8s' as $$
declare result jsonb; q tsquery; loose tsquery; v extensions.vector(1536);
begin
 if selection_order not in('relevance','newest','oldest') then raise exception 'INVALID_ORDER';end if;
 if char_length(query_text) not between 1 and 600 or page_offset not between 0 and 480 or method is not null and method not in('text','image','audio') or range_start>=range_end then raise exception 'INVALID_QUERY';end if;
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then raise exception 'TWIN_DISABLED';end if;
 if target_id is not null and not exists(select 1 from public.notes where id=target_id and user_id=caller_id) then raise insufficient_privilege;end if;
 q=websearch_to_tsquery('english',query_text);select string_agg(quote_literal(w)||':*',' | ')::tsquery into loose from unnest(tsvector_to_array(to_tsvector('english',query_text)))w where char_length(w)>=3;v=query_vector::extensions.vector(1536);
 with owned as materialized(select p.*,n.title,n.capture_method,n.created_at,n.updated_at,n.import_metadata,private.semantic_captured_at(n) as captured_at
 from private.semantic_passages p join public.notes n on n.id=p.note_id and n.user_id=p.user_id
 where p.user_id=caller_id and p.source_hash=private.twin_hash(p.note_id,caller_id)
 and(target_id is null or p.note_id=target_id) and(method is null or n.capture_method=method or exists(select 1 from public.note_attachments a join public.note_captures cap on cap.id=a.capture_id and cap.user_id=a.user_id where a.note_id=n.id and a.user_id=caller_id and cap.kind=method))
 and(range_start is null or private.semantic_captured_at(n)>=range_start) and(range_end is null or private.semantic_captured_at(n)<range_end)
 and(source_name is null or exists(select 1 from public.note_sources s where s.note_id=n.id and s.user_id=caller_id and strpos(lower(concat_ws(' ',s.name,s.url,s.description)),lower(source_name))>0))),
 lexical as(select id,row_number() over(order by (ts_rank_cd(search_vector,q)*3+ts_rank_cd(search_vector,loose)) desc,id) as rank from owned where search_vector@@q or search_vector@@loose order by (ts_rank_cd(search_vector,q)*3+ts_rank_cd(search_vector,loose)) desc,id limit 96),
 semantic_inputs as materialized(select o.id,coalesce(case when o.status='ready' then o.embedding else null end,e.embedding) as effective_embedding from owned o
 left join private.note_embeddings e on e.note_id=o.note_id and e.user_id=caller_id and e.status='ready' and e.model='text-embedding-3-small' and e.input_version=1
 and e.input_hash=encode(extensions.digest('text-embedding-3-small:1536:input-v1:'||private.semantic_document(o.note_id,caller_id)::text,'sha256'),'hex')),
 semantic as(select id,row_number() over(order by effective_embedding operator(extensions.<=>) v,id) as rank,1-(effective_embedding operator(extensions.<=>) v) as similarity from semantic_inputs where v is not null and effective_embedding is not null order by effective_embedding operator(extensions.<=>) v,id limit 96),
 ranked as(select o.*,coalesce(1.0/(30+l.rank),0)+coalesce(1.0/(30+s.rank),0)+case when o.search_vector@@q then 0.01 else 0 end as score from owned o left join lexical l using(id) left join semantic s using(id) where target_id is not null or (selection_order<>'relevance' and (o.search_vector@@q or o.search_vector@@loose)) or l.id is not null or s.similarity>=0.30 or exists(select 1 from public.note_search_documents d where d.note_id=o.note_id and d.user_id=caller_id and d.document@@q) and not exists(select 1 from owned direct where direct.note_id=o.note_id and(direct.search_vector@@q or direct.search_vector@@loose))),
 diverse as(select *,row_number() over(partition by note_id order by case when selection_order<>'relevance' and field='content' then 0 else 1 end,score desc,start_char,id) as note_rank from ranked),
 selected as(select * from diverse where note_rank<=case when selection_order='relevance' then 2 else 1 end order by case when selection_order='newest' then captured_at end desc nulls last,case when selection_order='oldest' then captured_at end asc nulls last,score desc,note_id,id offset page_offset limit 24)
 select jsonb_build_object('passages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'note_id',note_id,'direct_match',coalesce(search_vector@@q,false),'complete',complete,'field',field,'start',start_char,'text',text_content,'hash',source_hash,'title',title,'capture_method',capture_method,'date',captured_at,'updated_at',updated_at,'imported',import_metadata is not null,'score',score) order by case when selection_order='newest' then captured_at end desc nulls last,case when selection_order='oldest' then captured_at end asc nulls last,score desc,note_id,id) from selected),'[]'),
 'unprepared_notes',(select count(*) from public.notes n where n.user_id=caller_id and concat_ws(' ',n.title,n.content)~'[[:alnum:]]' and not exists(select 1 from private.semantic_passages p where p.note_id=n.id and p.user_id=caller_id and p.source_hash=private.twin_hash(n.id,caller_id))),'eligible_notes',(select count(distinct note_id) from owned),'matched_notes',(select count(distinct note_id) from ranked),'pending_passages',(select count(*) from owned where status<>'ready'),'unknown_dates',(select count(distinct note_id) from ranked where captured_at is null),'has_more',(select count(*)>page_offset+24 from diverse where note_rank<=case when selection_order='relevance' then 2 else 1 end)) into result;return result;
end $$;

-- Keep the existing RPC contract as a wrapper around the same retrieval engine.
create or replace function public.twin_retrieve(caller_id uuid,query_text text,query_vector text default null,target_id uuid default null,range_start timestamptz default null,range_end timestamptz default null,method text default null,source_name text default null,page_offset integer default 0) returns jsonb language sql stable set search_path='' as $$
 select public.twin_retrieve(caller_id,query_text,query_vector,target_id,range_start,range_end,method,source_name,page_offset,'relevance')
$$;
revoke all on function public.twin_retrieve(uuid,text,text,uuid,timestamptz,timestamptz,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.twin_retrieve(uuid,text,text,uuid,timestamptz,timestamptz,text,text,integer,text) to service_role;
alter table private.twin_usage add column diagnostics jsonb not null default '{}' check(jsonb_typeof(diagnostics)='object' and octet_length(diagnostics::text)<=2048);
create or replace function public.finish_twin_request(caller_id uuid,request_id uuid,metrics jsonb) returns void language sql set search_path='' as $$
 update private.twin_usage set status=case when metrics->>'error' is null then 'completed' else 'failed' end,
 query_embedding_tokens=greatest(0,least(100000,coalesce((metrics->>'embedding_tokens')::integer,0))),input_tokens=greatest(0,least(100000,coalesce((metrics->>'input_tokens')::integer,0))),output_tokens=greatest(0,least(10000,coalesce((metrics->>'output_tokens')::integer,0))),calls=greatest(0,least(4,coalesce((metrics->>'calls')::integer,0))),elapsed_ms=greatest(0,least(120000,coalesce((metrics->>'elapsed_ms')::integer,0))),error_code=left(metrics->>'error',40),diagnostics=coalesce(metrics->'diagnostics','{}')
 where id=request_id and user_id=caller_id
$$;
notify pgrst,'reload schema';
