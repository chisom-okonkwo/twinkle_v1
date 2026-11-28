-- Card titles must reflect the saved title, not the search index fallback.
create or replace function public.read_note_collection(media_filter text default 'all',search_text text default '',page_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' set statement_timeout='5s' as $$
declare owner_id uuid=(select auth.uid()); items jsonb; total bigint;
begin
 if owner_id is null then raise insufficient_privilege;end if;
 if media_filter is null or media_filter not in ('all','text','image','audio') or page_offset is null or page_offset not between 0 and 100000 or char_length(coalesce(search_text,''))>200 then raise invalid_parameter_value;end if;
 select count(*) into total from public.notes n where n.user_id=owner_id;
 if btrim(coalesce(search_text,''))<>'' then
  select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'content',left(n.content,1000),'preview',r.preview,'matched_context',r.matched_context,
   'capture_method',n.capture_method,'created_at',n.created_at,'updated_at',n.updated_at,'imported',n.import_metadata is not null)||private.note_card_media(n) order by r.ordinality),'[]') into items
  from private.search_collection_notes(search_text,media_filter,31,page_offset) with ordinality r join public.notes n on n.id=r.id and n.user_id=owner_id;
 else
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'content',left(p.content,1000),'preview',left(p.content,500),'matched_context',false,
   'capture_method',p.capture_method,'created_at',p.created_at,'updated_at',p.updated_at,'imported',p.import_metadata is not null)||private.note_card_media(p) order by p.updated_at desc,p.id desc),'[]') into items
  from (select n.* from public.notes n where n.user_id=owner_id and (
     media_filter = 'all'
     or (media_filter = 'text' and n.capture_method = 'text' and not exists (
       select 1 from public.note_attachments a
       where a.note_id = n.id and a.user_id = owner_id
     ))
     or (media_filter in ('image','audio') and (n.capture_method = media_filter or exists (
       select 1 from public.note_attachments a
       join public.note_captures c on c.id = a.capture_id and c.user_id = a.user_id
       where a.note_id = n.id and a.user_id = owner_id and c.kind = media_filter
     )))
   ) order by n.updated_at desc,n.id desc limit 31 offset page_offset)p;
 end if;
 return jsonb_build_object('items',items,'total',total);
end $$;
