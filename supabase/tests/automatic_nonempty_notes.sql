-- Disposable rollback fixtures; AI consent is off throughout.
begin;
select set_config('test.quiet_owner',gen_random_uuid()::text,true),set_config('test.quiet_other',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.quiet_owner')::uuid),(current_setting('test.quiet_other')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.quiet_owner')::uuid,false),(current_setting('test.quiet_other')::uuid,false);
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.quiet_owner'),'role','authenticated')::text,true);
do $$declare n public.notes;r public.notes;i integer;body text;begin
 for i in 97..122 loop
  select * into n from public.save_note_with_attachments(gen_random_uuid(),chr(i),null,'{}',null,'');
  if n.content<>chr(i) or n.title<>'' then raise exception 'One-letter content was changed/rejected';end if;
 end loop;
 select * into n from public.save_note_with_attachments(gen_random_uuid(),'',null,'{}',null,'T');
 if n.title<>'T' or n.content<>'' then raise exception 'Title-only note failed';end if;
 select * into r from public.save_note_with_attachments(n.id,'',null,'{}',null,'T');
 if r.id<>n.id or r.updated_at<>n.updated_at then raise exception 'Retry duplicated a title-only note';end if;
 perform set_config('test.quiet_title_note',n.id::text,true);
 perform set_config('test.quiet_title_version',n.updated_at::text,true);
 foreach body in array array['',' ',chr(9),chr(10),chr(13),chr(9)||' '||chr(10)] loop
  begin
   perform * from public.save_note_with_attachments(gen_random_uuid(),body,null,'{}',null,'');
   raise exception 'Empty note accepted';
  exception when invalid_parameter_value then null;end;
 end loop;
 begin
  insert into public.notes(user_id,title,content) values(auth.uid(),'',' '||chr(10));
  raise exception 'Direct empty insert bypassed constraint';
 exception when check_violation then null;end;
 -- A deliberately emptied note can be removed with its confirmed version.
 delete from public.notes where id=n.id and user_id=auth.uid() and updated_at=n.updated_at;
 if not found then raise exception 'Confirmed deletion failed';end if;
 begin
  perform * from public.save_note_with_attachments(n.id,'late',n.updated_at,'{}',null,'T');
  raise exception 'Deleted title-only note resurrected';
 exception when raise_exception then if sqlerrm<>'NOTE_CONFLICT' then raise;end if;end;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.quiet_other'),'role','authenticated')::text,true);
do $$begin
 if exists(select 1 from public.notes where user_id=current_setting('test.quiet_owner')::uuid) then raise exception 'Foreign notes visible';end if;
 begin
  perform * from public.save_note_with_attachments(current_setting('test.quiet_title_note')::uuid,'',current_setting('test.quiet_title_version')::timestamptz,'{}',null,'Foreign');
  raise exception 'Foreign update allowed';
 exception when raise_exception then if sqlerrm<>'NOTE_CONFLICT' then raise;end if;end;
end $$;
reset role;
set constraints all immediate;
select 'PASS: single letters, title-only save/retry, whitespace rejection, deletion, ownership and no resurrection' as result;
rollback;
