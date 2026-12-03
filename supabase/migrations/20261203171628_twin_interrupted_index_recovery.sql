create or replace function public.twin_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('ai_enabled',coalesce((select enabled from public.context_preferences where user_id=auth.uid()),false),
 'enabled',coalesce((select enabled from public.twin_preferences where user_id=auth.uid()),false),
 'history_enabled',coalesce((select history_enabled from public.twin_preferences where user_id=auth.uid()),false),
 'readable_notes',(select count(*) from public.notes where user_id=auth.uid() and concat_ws(' ',title,content)~'[[:alnum:]]'),
 'prepared_notes',(select count(distinct note_id) from private.semantic_passages where user_id=auth.uid()),
 'pending_passages',(select count(*) from private.semantic_passages where user_id=auth.uid() and status<>'ready' and attempts<5),
 'failed_passages',(select count(*) from private.semantic_passages where user_id=auth.uid() and (status='failed' or status='processing' and started_at<now()-interval '2 minutes') and attempts>=5))
$$;
create or replace function public.retry_twin_index() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.twin_preferences t join public.context_preferences c using(user_id) where t.user_id=auth.uid() and t.enabled and c.enabled) then raise insufficient_privilege;end if;
 update private.semantic_passages set status='pending',attempts=0,available_at=now(),token=null where user_id=auth.uid() and (status='failed' or status='processing' and started_at<now()-interval '2 minutes');
end $$;
