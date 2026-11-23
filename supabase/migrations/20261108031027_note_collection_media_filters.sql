-- Home collection: existing search relevance, filters before paging, private media.
create function private.matches_note_media(note public.notes,media_filter text) returns boolean language sql stable security invoker set search_path='' as $$
 select case when media_filter='all' then true
 when media_filter='text' then note.capture_method='text' and not exists(
  select 1 from public.note_attachments a join public.note_captures c on c.id=a.capture_id and c.user_id=a.user_id where a.note_id=note.id and a.user_id=note.user_id)
 else note.capture_method=media_filter or exists(
  select 1 from public.note_attachments a join public.note_captures c on c.id=a.capture_id and c.user_id=a.user_id
  where a.note_id=note.id and a.user_id=note.user_id and c.kind=media_filter) end
$$;
create function private.note_card_media(note public.notes) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('has_photo',note.capture_method='image' or coalesce(bool_or(c.kind='image'),false),
 'has_audio',note.capture_method='audio' or coalesce(bool_or(c.kind='audio'),false),
 'photo_capture_id',(array_agg(c.id order by c.created_at,c.id) filter(where c.kind='image'))[1])
 from public.note_captures c where c.user_id=note.user_id and (c.id=note.source_capture_id or exists(
 select 1 from public.note_attachments a where a.capture_id=c.id and a.user_id=c.user_id and a.note_id=note.id))
$$;
CREATE OR REPLACE FUNCTION private.search_collection_notes(search_text text, media_filter text DEFAULT 'all', page_limit integer DEFAULT 21, page_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, title text, preview text, matched_context boolean, capture_method text, created_at timestamp with time zone, updated_at timestamp with time zone, rank real)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
declare clean text; quoted boolean; query tsquery; phrase tsquery; lexemes text[];
 last_word text; last_lexeme text; literal_only boolean=false; owner_id uuid=(select auth.uid());
begin
 if media_filter is null or media_filter not in ('all','text','image','audio') then raise invalid_parameter_value; end if;
 if owner_id is null then raise insufficient_privilege using message='Sign in to search your notes.'; end if;
 if page_limit is null or page_limit not between 1 and 31 or page_offset is null or page_offset not between 0 and 1000 then
   raise invalid_parameter_value using message='Choose a valid search page.';
 end if;
 if char_length(coalesce(search_text,''))>200 then raise invalid_parameter_value using message='Keep searches under 200 characters.'; end if;
 clean=btrim(regexp_replace(coalesce(search_text,''),'[[:space:]]+',' ','g'));
 quoted=left(clean,1)='"' and right(clean,1)='"' and char_length(clean)>=2;
 clean=btrim(replace(clean,'"',' '));
 if clean='' then return; end if;
 phrase=phraseto_tsquery('pg_catalog.simple',clean);
 if numnode(phrase)=0 then return; end if;
 lexemes=tsvector_to_array(to_tsvector('pg_catalog.english',clean));
 literal_only=quoted or cardinality(lexemes)=0;
 if literal_only then query=case when quoted then phrase else plainto_tsquery('pg_catalog.simple',clean) end;
 else
   -- Prefix only the last word (three or more characters). Raw user input is never tsquery syntax.
   last_word=(regexp_match(clean,'([[:alnum:]]+)$'))[1];
   last_lexeme=(tsvector_to_array(to_tsvector('pg_catalog.english',coalesce(last_word,''))))[1];
   select string_agg(quote_literal(word) || case when word=last_lexeme and length(last_word)>=3 then ':*' else '' end,' & ')
     into clean from unnest(lexemes) word;
   query=clean::tsquery;
 end if;
 return query
 with matches as materialized (
   select n.id,d.title,n.content,d.context_text,n.capture_method,n.created_at,n.updated_at,
     case when literal_only then (to_tsvector('pg_catalog.simple',n.content) @@ query or to_tsvector('pg_catalog.simple',d.title) @@ query) else d.content_vector @@ query end as direct,
     (to_tsvector('pg_catalog.simple',n.content) @@ phrase or to_tsvector('pg_catalog.simple',d.title) @@ phrase) as in_phrase,
     ts_rank_cd(case when literal_only then d.literal_document else d.document end,query,32) as relevance
   from public.note_search_documents d join public.notes n on n.id=d.note_id and n.user_id=d.user_id
   left join public.note_contexts c on quoted and c.note_id=n.id and c.user_id=n.user_id
   left join public.note_sources s on quoted and s.note_id=n.id and s.user_id=n.user_id
   where d.user_id=owner_id and n.user_id=owner_id and private.matches_note_media(n,media_filter)
     and ((not literal_only and d.document @@ query) or (literal_only and d.literal_document @@ query))
     and (not quoted or (to_tsvector('pg_catalog.simple',n.content) @@ phrase or to_tsvector('pg_catalog.simple',d.title) @@ phrase) or to_tsvector('pg_catalog.simple',coalesce(c.user_context,'')) @@ phrase or to_tsvector('pg_catalog.simple',coalesce(c.answer,'')) @@ phrase or to_tsvector('pg_catalog.simple',coalesce(s.name,'')) @@ phrase or to_tsvector('pg_catalog.simple',coalesce(s.url,'')) @@ phrase or to_tsvector('pg_catalog.simple',coalesce(s.description,'')) @@ phrase)
 ), page as (
   select m.* from matches m order by m.direct desc,m.in_phrase desc,m.relevance desc,m.updated_at desc,m.id desc limit page_limit offset page_offset
 )
 select p.id,p.title,left(ts_headline(case when literal_only then 'pg_catalog.simple'::regconfig else 'pg_catalog.english'::regconfig end,
     case when p.direct then p.content else p.context_text end,query,
     'StartSel="",StopSel="",MaxFragments=1,MaxWords=45,MinWords=15,ShortWord=1,FragmentDelimiter=" … "'),500),
   not p.direct,p.capture_method,p.created_at,p.updated_at,p.relevance from page p
 order by p.direct desc,p.in_phrase desc,p.relevance desc,p.updated_at desc,p.id desc;
end $function$;

create or replace function public.search_notes(search_text text,page_limit integer default 21,page_offset integer default 0)
returns table(id uuid,title text,preview text,matched_context boolean,capture_method text,created_at timestamptz,updated_at timestamptz,rank real)
language sql stable security invoker set search_path='' set statement_timeout='5s' as $$
 select * from private.search_collection_notes(search_text,'all',page_limit,page_offset)
$$;
create function public.read_note_collection(media_filter text default 'all',search_text text default '',page_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' set statement_timeout='5s' as $$
declare owner_id uuid=(select auth.uid()); items jsonb; total bigint;
begin
 if owner_id is null then raise insufficient_privilege;end if;
 if media_filter is null or media_filter not in ('all','text','image','audio') or page_offset is null or page_offset not between 0 and 100000 or char_length(coalesce(search_text,''))>200 then raise invalid_parameter_value;end if;
 select count(*) into total from public.notes n where n.user_id=owner_id;
 if btrim(coalesce(search_text,''))<>'' then
  select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',r.title,'content',left(n.content,1000),'preview',r.preview,'matched_context',r.matched_context,
   'capture_method',n.capture_method,'created_at',n.created_at,'updated_at',n.updated_at,'imported',n.import_metadata is not null)||private.note_card_media(n) order by r.ordinality),'[]') into items
  from private.search_collection_notes(search_text,media_filter,31,page_offset) with ordinality r join public.notes n on n.id=r.id and n.user_id=owner_id;
 else
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'content',left(p.content,1000),'preview',left(p.content,500),'matched_context',false,
   'capture_method',p.capture_method,'created_at',p.created_at,'updated_at',p.updated_at,'imported',p.import_metadata is not null)||private.note_card_media(p) order by p.updated_at desc,p.id desc),'[]') into items
  from (select n.* from public.notes n where n.user_id=owner_id and private.matches_note_media(n,media_filter) order by n.updated_at desc,n.id desc limit 31 offset page_offset)p;
 end if;
 return jsonb_build_object('items',items,'total',total);
end $$;
revoke all on function private.matches_note_media(public.notes,text),private.note_card_media(public.notes),private.search_collection_notes(text,text,integer,integer),public.read_note_collection(text,text,integer) from public,anon;
grant execute on function private.matches_note_media(public.notes,text),private.note_card_media(public.notes),private.search_collection_notes(text,text,integer,integer),public.read_note_collection(text,text,integer) to authenticated,service_role;
notify pgrst,'reload schema';
