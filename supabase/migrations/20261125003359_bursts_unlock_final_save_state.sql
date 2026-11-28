-- Permanent unlock uses the final transaction state.
create or replace function private.burst_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid;target uuid;body text;begin
 if tg_table_name='notes' then owner_id=new.user_id;target=new.id;body=new.content;
 else owner_id=case when tg_op='DELETE' then old.user_id else new.user_id end;target=case when tg_op='DELETE' then old.note_id else new.note_id end;select content into body from public.notes where id=target and user_id=owner_id;end if;
 if body is null then return null;end if;
 insert into private.burst_work(note_id,user_id,source_hash) values(target,owner_id,private.burst_hash(body))
 on conflict(note_id) do update set source_hash=excluded.source_hash,status='pending',touched_at=now();
 -- Readers always check the current body hash and privacy rules. Preparation
 -- scrubs invalid cached text; source writes never wait on a deck/account lock.
 return null;
end $$;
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
 if exists(select 1 from auth.users where id=owner_id) then
  -- Judge eligibility after the complete save/import, including source/context
  -- privacy fields, rather than an intermediate inserted note.
  if not exists(select 1 from private.burst_accounts where user_id=owner_id and unlocked_at is not null) then perform private.burst_unlock(owner_id);end if;
  perform private.burst_emit(owner_id,target);
 end if;
 return null;
end $$;
