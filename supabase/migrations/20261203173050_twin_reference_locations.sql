create or replace function public.twin_validate(caller_id uuid,references_json jsonb) returns boolean language sql stable set search_path='' as $$
 select jsonb_typeof(references_json)='array' and jsonb_array_length(references_json)<=24 and exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled)
 and not exists(select 1 from jsonb_array_elements(references_json)r where not exists(select 1 from private.semantic_passages p where p.user_id=caller_id and p.id=(r->>'id')::uuid and p.source_hash=r->>'hash' and p.source_hash=private.twin_hash(p.note_id,caller_id) and p.text_content=r->>'text' and p.note_id::text=r->>'note_id' and p.field=r->>'field' and p.start_char=(r->>'start')::integer))
$$;
