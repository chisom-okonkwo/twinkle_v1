create or replace function private.burst_source_signal() returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid;target uuid;begin
 if tg_table_name='notes' then
  if tg_op='UPDATE' and (new.content,new.title,new.created_at,new.import_metadata) is not distinct from (old.content,old.title,old.created_at,old.import_metadata) then return null;end if;
  owner_id=case when tg_op='DELETE' then old.user_id else new.user_id end;
  target=case when tg_op='DELETE' then old.id else new.id end;
 else
  if tg_table_name='note_contexts' then
   if tg_op='UPDATE' then
    if (new.user_context,new.answer) is not distinct from (old.user_context,old.answer) then return null;end if;
   end if;
  end if;
  owner_id=case when tg_op='DELETE' then old.user_id else new.user_id end;
  target=case when tg_op='DELETE' then old.note_id else new.note_id end;
 end if;
 if exists(select 1 from auth.users where id=owner_id) then perform private.burst_emit(owner_id,target);end if;
 return null;
end $$;
