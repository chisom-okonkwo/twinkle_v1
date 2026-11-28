-- Synthetic rollback fixture. No AI/provider calls.
begin;
select set_config('test.autosave_owner',gen_random_uuid()::text,true),set_config('test.autosave_other',gen_random_uuid()::text,true),set_config('test.autosave_note',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.autosave_owner')::uuid),(current_setting('test.autosave_other')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.autosave_owner')::uuid,false),(current_setting('test.autosave_other')::uuid,false);
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.autosave_owner'),'role','authenticated')::text,true);
do $$declare first_note public.notes;replayed public.notes;later public.notes;deleted_count integer;begin
 select * into first_note from public.save_note_with_attachments(current_setting('test.autosave_note')::uuid,'A first observation about drawing.',null,'{}',null,'Drawing practice');
 select * into replayed from public.save_note_with_attachments(first_note.id,first_note.content,null,'{}',null,first_note.title);
 if replayed.updated_at<>first_note.updated_at or (select count(*) from public.notes where id=first_note.id)<>1 then raise exception 'Uncertain first-write retry duplicated or rewrote note';end if;
 select * into later from public.save_note_with_attachments(first_note.id,'A newer observation about drawing.',first_note.updated_at,'{}',null,'New title');
 if later.created_at<>first_note.created_at then raise exception 'Creation date changed';end if;
 begin perform * from public.save_note_with_attachments(first_note.id,first_note.content,null,'{}',null,first_note.title);raise exception 'Old first-write replaced newer text';exception when raise_exception then if sqlerrm<>'NOTE_CONFLICT' then raise;end if;end;
 perform set_config('test.autosave_version',later.updated_at::text,true);
 if exists(select 1 from public.note_contexts where note_id=later.id and status not in('disabled','pending')) then raise exception 'Autosave started processing';end if;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.autosave_other'),'role','authenticated')::text,true);
do $$begin
 if exists(select 1 from public.notes where id=current_setting('test.autosave_note')::uuid) then raise exception 'Foreign read';end if;
 begin perform * from public.save_note_with_attachments(current_setting('test.autosave_note')::uuid,'Foreign content',null,'{}');raise exception 'Foreign write';exception when raise_exception then if sqlerrm<>'NOTE_CONFLICT' then raise;end if;end;
 delete from public.notes where id=current_setting('test.autosave_note')::uuid;
 if found then raise exception 'Foreign bulk deletion';end if;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.autosave_owner'),'role','authenticated')::text,true);
delete from public.notes where id=current_setting('test.autosave_note')::uuid and updated_at=current_setting('test.autosave_version')::timestamptz;
do $$begin
 begin perform * from public.save_note_with_attachments(current_setting('test.autosave_note')::uuid,'Late editor update',current_setting('test.autosave_version')::timestamptz,'{}');raise exception 'Deleted note resurrected';exception when raise_exception then if sqlerrm<>'NOTE_CONFLICT' then raise;end if;end;
end $$;
reset role;set constraints all immediate;
select 'PASS: stable first-save retry, newer content protection, original dates, ownership, consent and no resurrection after a confirmed delete' result;
rollback;
