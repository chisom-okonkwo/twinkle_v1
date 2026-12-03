alter table private.semantic_passages add column complete boolean not null default true;
create or replace function private.prepare_twin_note(target_id uuid,owner_id uuid) returns void language plpgsql security definer set search_path='' as $$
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
   if part~'[[:alnum:]]' then insert into private.semantic_passages(note_id,user_id,field,ordinal,start_char,text_content,source_hash,complete) values(target_id,owner_id,f.key,ordinal,pos-1,part,fingerprint,(pos=1 or rtrim(left(f.value,pos-1))~'[.!?]$' or substr(f.value,pos-1,1)=E'\n') and (pos+cut>char_length(f.value) or rtrim(part)~'[.!?]$' or right(part,1)=E'\n'));ordinal=ordinal+1;end if;
   pos=pos+cut;
  end loop;
 end loop;
end $$;
update private.semantic_passages p set complete=(start_char=0 or rtrim(left(private.twin_fields(note_id,user_id)->>field,start_char))~'[.!?]$' or substr(private.twin_fields(note_id,user_id)->>field,start_char,1)=E'\n') and(start_char+char_length(text_content)>=char_length(private.twin_fields(note_id,user_id)->>field) or rtrim(text_content)~'[.!?]$' or right(text_content,1)=E'\n');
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
 semantic_inputs as materialized(select o.id,coalesce(case when o.status='ready' then o.embedding else null end,e.embedding) as effective_embedding from owned o
 left join private.note_embeddings e on e.note_id=o.note_id and e.user_id=caller_id and e.status='ready' and e.model='text-embedding-3-small' and e.input_version=1
 and e.input_hash=encode(extensions.digest('text-embedding-3-small:1536:input-v1:'||private.semantic_document(o.note_id,caller_id)::text,'sha256'),'hex')),
 semantic as(select id,row_number() over(order by effective_embedding operator(extensions.<=>) v,id) as rank,1-(effective_embedding operator(extensions.<=>) v) as similarity from semantic_inputs where v is not null and effective_embedding is not null order by effective_embedding operator(extensions.<=>) v,id limit 96),
 ranked as(select o.*,coalesce(1.0/(30+l.rank),0)+coalesce(1.0/(30+s.rank),0) as score from owned o left join lexical l using(id) left join semantic s using(id) where target_id is not null or l.id is not null or s.similarity>=0.30 or exists(select 1 from public.note_search_documents d where d.note_id=o.note_id and d.user_id=caller_id and d.document@@q) and not exists(select 1 from owned direct where direct.note_id=o.note_id and(direct.search_vector@@q or direct.search_vector@@loose))),
 diverse as(select *,row_number() over(partition by note_id order by score desc,id) as note_rank from ranked),
 selected as(select * from diverse where note_rank<=2 order by score desc,note_id,id offset page_offset limit 24)
 select jsonb_build_object('passages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'note_id',note_id,'complete',complete,'field',field,'start',start_char,'text',text_content,'hash',source_hash,'title',title,'capture_method',capture_method,'date',captured_at,'updated_at',updated_at,'imported',import_metadata is not null,'score',score) order by score desc,note_id,id) from selected),'[]'),
 'unprepared_notes',(select count(*) from public.notes n where n.user_id=caller_id and concat_ws(' ',n.title,n.content)~'[[:alnum:]]' and not exists(select 1 from private.semantic_passages p where p.note_id=n.id and p.user_id=caller_id and p.source_hash=private.twin_hash(n.id,caller_id))),'eligible_notes',(select count(distinct note_id) from owned),'matched_notes',(select count(distinct note_id) from ranked),'pending_passages',(select count(*) from owned where status<>'ready'),'unknown_dates',(select count(*) from public.notes n where n.user_id=caller_id and (target_id is null or n.id=target_id) and concat_ws(' ',n.title,n.content)~'[[:alnum:]]' and private.semantic_captured_at(n) is null),'has_more',(select count(*)>page_offset+24 from diverse where note_rank<=2)) into result;return result;
end $$;
create or replace function public.twin_selected(caller_id uuid,passage_ids uuid[]) returns jsonb language plpgsql stable set search_path='' as $$
declare r jsonb;
begin
 if cardinality(passage_ids)>24 then raise exception 'INVALID_SELECTION';end if;
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then raise exception 'TWIN_DISABLED';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'note_id',p.note_id,'complete',p.complete,'field',p.field,'start',p.start_char,'text',p.text_content,'hash',p.source_hash,'title',n.title,'capture_method',n.capture_method,'date',private.semantic_captured_at(n),'updated_at',n.updated_at,'imported',n.import_metadata is not null,'score',0)),'[]') into r
 from private.semantic_passages p join public.notes n on n.id=p.note_id and n.user_id=p.user_id where p.user_id=caller_id and p.id=any(passage_ids) and p.source_hash=private.twin_hash(p.note_id,caller_id);return r;
end $$;

notify pgrst,'reload schema';
