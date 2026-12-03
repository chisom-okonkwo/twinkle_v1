-- Reuse FR-22's existing user-authored response links; no second reflection system.
create function public.twin_linked_reflections(caller_id uuid,origin_ids uuid[],range_start timestamptz default null,range_end timestamptz default null,method text default null) returns jsonb language plpgsql stable set search_path='' as $$
declare ids uuid[];result jsonb;
begin
 if cardinality(origin_ids)>8 then raise exception 'INVALID_ORIGINS';end if;
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then raise exception 'TWIN_DISABLED';end if;
 select array_agg(id) into ids from(select p.id from public.note_reflections r join public.notes n on n.id=r.response_note_id and n.user_id=r.user_id join private.semantic_passages p on p.note_id=n.id and p.user_id=n.user_id
 where r.user_id=caller_id and r.original_note_id=any(origin_ids) and p.field='content' and p.ordinal=0 and p.source_hash=private.twin_hash(p.note_id,caller_id)
 and(range_start is null or private.semantic_captured_at(n)>=range_start) and(range_end is null or private.semantic_captured_at(n)<range_end) and(method is null or n.capture_method=method)
 order by n.created_at desc,p.id limit 8)x;
 result=public.twin_selected(caller_id,coalesce(ids,'{}'));
 select coalesce(jsonb_agg(p||jsonb_build_object('reflection',jsonb_build_object('original_note_id',r.original_note_id,'question',r.question,'created_at',r.created_at))),'[]') into result from jsonb_array_elements(result)p join public.note_reflections r on r.response_note_id=(p->>'note_id')::uuid and r.user_id=caller_id;
 return result;
end $$;
revoke all on function public.twin_linked_reflections(uuid,uuid[],timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.twin_linked_reflections(uuid,uuid[],timestamptz,timestamptz,text) to service_role;
notify pgrst,'reload schema';
