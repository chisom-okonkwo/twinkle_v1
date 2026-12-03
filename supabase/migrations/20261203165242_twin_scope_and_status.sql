create function public.twin_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('ai_enabled',coalesce((select enabled from public.context_preferences where user_id=auth.uid()),false),
 'enabled',coalesce((select enabled from public.twin_preferences where user_id=auth.uid()),false),
 'history_enabled',coalesce((select history_enabled from public.twin_preferences where user_id=auth.uid()),false),
 'readable_notes',(select count(*) from public.notes where user_id=auth.uid() and concat_ws(' ',title,content)~'[[:alnum:]]'),
 'prepared_notes',(select count(distinct note_id) from private.semantic_passages where user_id=auth.uid()),
 'pending_passages',(select count(*) from private.semantic_passages where user_id=auth.uid() and status<>'ready' and attempts<5),
 'failed_passages',(select count(*) from private.semantic_passages where user_id=auth.uid() and status='failed' and attempts>=5))
$$;
revoke all on function public.twin_status() from public,anon;grant execute on function public.twin_status() to authenticated;
create function public.twin_selected(caller_id uuid,passage_ids uuid[]) returns jsonb language plpgsql stable set search_path='' as $$
declare r jsonb;
begin
 if cardinality(passage_ids)>24 then raise exception 'INVALID_SELECTION';end if;
 if not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=caller_id and t.enabled and c.enabled) then raise exception 'TWIN_DISABLED';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'note_id',p.note_id,'field',p.field,'start',p.start_char,'text',p.text_content,'hash',p.source_hash,'title',n.title,'capture_method',n.capture_method,'date',private.semantic_captured_at(n),'updated_at',n.updated_at,'imported',n.import_metadata is not null,'score',0)),'[]') into r
 from private.semantic_passages p join public.notes n on n.id=p.note_id and n.user_id=p.user_id where p.user_id=caller_id and p.id=any(passage_ids) and p.source_hash=private.twin_hash(p.note_id,caller_id);return r;
end $$;
revoke all on function public.twin_selected(uuid,uuid[]) from public,anon,authenticated;grant execute on function public.twin_selected(uuid,uuid[]) to service_role;
