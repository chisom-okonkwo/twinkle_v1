create table private.twin_usage (
 id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),status text not null default 'processing' check(status in('processing','completed','failed')),
 query_embedding_tokens integer not null default 0,input_tokens integer not null default 0,output_tokens integer not null default 0,
 calls integer not null default 0,elapsed_ms integer not null default 0,error_code text
);
create index twin_usage_owner_time on private.twin_usage(user_id,created_at desc);
alter table private.twin_usage enable row level security;revoke all on private.twin_usage from public,anon,authenticated;grant all on private.twin_usage to service_role;
create function public.claim_twin_request(caller_id uuid,request_id uuid) returns boolean language plpgsql set search_path='' as $$begin
 perform pg_advisory_xact_lock(hashtextextended(caller_id::text,1920));
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then raise exception 'TWIN_DISABLED';end if;
 if exists(select 1 from private.twin_usage where id=request_id) then return false;end if;
 if (select count(*) from private.twin_usage where user_id=caller_id and created_at>now()-interval '1 hour')>=30 then raise exception 'TWIN_BUDGET';end if;
 insert into private.twin_usage(id,user_id) values(request_id,caller_id);
 -- Bounded retention: metrics contain no question, source text, or answer.
 delete from private.twin_usage where user_id=caller_id and created_at<now()-interval '30 days';return true;
end $$;
create function public.finish_twin_request(caller_id uuid,request_id uuid,metrics jsonb) returns void language sql set search_path='' as $$
 update private.twin_usage set status=case when metrics->>'error' is null then 'completed' else 'failed' end,
 query_embedding_tokens=greatest(0,least(100000,(metrics->>'embedding_tokens')::integer)),input_tokens=greatest(0,least(100000,(metrics->>'input_tokens')::integer)),output_tokens=greatest(0,least(10000,(metrics->>'output_tokens')::integer)),calls=greatest(0,least(4,(metrics->>'calls')::integer)),elapsed_ms=greatest(0,least(120000,(metrics->>'elapsed_ms')::integer)),error_code=left(metrics->>'error',40)
 where id=request_id and user_id=caller_id
$$;
revoke all on function public.claim_twin_request(uuid,uuid),public.finish_twin_request(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.claim_twin_request(uuid,uuid),public.finish_twin_request(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';

create or replace function public.twin_retrieve(caller_id uuid,query_text text,query_vector text default null,target_id uuid default null,range_start timestamptz default null,range_end timestamptz default null,method text default null,source_name text default null,page_offset integer default 0) returns jsonb language plpgsql stable set search_path='' set statement_timeout='8s' as $$
declare result jsonb; q tsquery; loose tsquery; v extensions.vector(1536);
begin
 if char_length(query_text) not between 1 and 600 or page_offset not between 0 and 480 or method is not null and method not in('text','image','audio') or range_start>=range_end then raise exception 'INVALID_QUERY';end if;
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then raise exception 'TWIN_DISABLED';end if;
 if target_id is not null and not exists(select 1 from public.notes where id=target_id and user_id=caller_id) then raise insufficient_privilege;end if;
 q=websearch_to_tsquery('english',query_text);select string_agg(quote_literal(w)||':*',' | ')::tsquery into loose from unnest(tsvector_to_array(to_tsvector('english',query_text)))w where char_length(w)>=3;v=query_vector::extensions.vector(1536);
 with owned as materialized(select p.*,n.title,n.capture_method,n.created_at,n.updated_at,n.import_metadata,private.semantic_captured_at(n) as captured_at
 from private.semantic_passages p join public.notes n on n.id=p.note_id and n.user_id=p.user_id
 where p.user_id=caller_id and p.source_hash=private.twin_hash(p.note_id,caller_id)
 and(target_id is null or p.note_id=target_id) and(method is null or n.capture_method=method or exists(select 1 from public.note_attachments a join public.note_captures cap on cap.id=a.capture_id and cap.user_id=a.user_id where a.note_id=n.id and a.user_id=caller_id and cap.kind=method))
 and(range_start is null or private.semantic_captured_at(n)>=range_start) and(range_end is null or private.semantic_captured_at(n)<range_end)
 and(source_name is null or exists(select 1 from public.note_sources s where s.note_id=n.id and s.user_id=caller_id and concat_ws(' ',s.name,s.url,s.description) ilike '%'||source_name||'%'))),
 lexical as(select id,row_number() over(order by (ts_rank_cd(search_vector,q)*3+ts_rank_cd(search_vector,loose)) desc,id) as rank from owned where search_vector@@q or search_vector@@loose order by (ts_rank_cd(search_vector,q)*3+ts_rank_cd(search_vector,loose)) desc,id limit 96),
 semantic as(select id,row_number() over(order by embedding operator(extensions.<=>) v,id) as rank,1-(embedding operator(extensions.<=>) v) as similarity from owned where v is not null and status='ready' and embedding is not null order by embedding operator(extensions.<=>) v,id limit 96),
 ranked as(select o.*,coalesce(1.0/(30+l.rank),0)+coalesce(1.0/(30+s.rank),0) as score from owned o left join lexical l using(id) left join semantic s using(id) where target_id is not null or l.id is not null or s.similarity>=0.30 or exists(select 1 from public.note_search_documents d where d.note_id=o.note_id and d.user_id=caller_id and d.document@@q) and not exists(select 1 from owned direct where direct.note_id=o.note_id and(direct.search_vector@@q or direct.search_vector@@loose))),
 diverse as(select *,row_number() over(partition by note_id order by score desc,id) as note_rank from ranked),
 selected as(select * from diverse where note_rank<=2 order by score desc,note_id,id offset page_offset limit 24)
 select jsonb_build_object('passages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'note_id',note_id,'field',field,'start',start_char,'text',text_content,'hash',source_hash,'title',title,'capture_method',capture_method,'date',captured_at,'updated_at',updated_at,'imported',import_metadata is not null,'score',score) order by score desc,note_id,id) from selected),'[]'),
 'eligible_notes',(select count(distinct note_id) from owned),'matched_notes',(select count(distinct note_id) from ranked),'pending_passages',(select count(*) from owned where status<>'ready'),'unknown_dates',(select count(distinct note_id) from owned where captured_at is null),'has_more',(select count(*)>page_offset+24 from diverse where note_rank<=2)) into result;return result;
end $$;
