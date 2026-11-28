-- Read-only makeover queries: ownership, mixed-media filtering, ranked paging.
begin;
select set_config('test.collection_a',gen_random_uuid()::text,true),set_config('test.collection_b',gen_random_uuid()::text,true),set_config('test.collection_photo',gen_random_uuid()::text,true),set_config('test.collection_audio',gen_random_uuid()::text,true),set_config('test.collection_note',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.collection_a')::uuid),(current_setting('test.collection_b')::uuid);
insert into public.note_captures(id,user_id,kind,mime_type,byte_size,storage_path,verified_at)
select id,current_setting('test.collection_a')::uuid,kind,mime,100,current_setting('test.collection_a')||'/'||id||'/source.'||ext,now() from (values(current_setting('test.collection_photo')::uuid,'image','image/jpeg','jpg'),(current_setting('test.collection_audio')::uuid,'audio','audio/mp4','m4a'))v(id,kind,mime,ext);
insert into storage.objects(bucket_id,name,metadata) select 'note-media',storage_path,'{"size":100}' from public.note_captures where id in(current_setting('test.collection_photo')::uuid,current_setting('test.collection_audio')::uuid);
insert into public.notes(user_id,title,content) values(current_setting('test.collection_b')::uuid,'Other owner','A confidential orchid thought.');
set local role authenticated;select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.collection_a'),'role','authenticated')::text,true);
select * from public.save_note_with_attachments(current_setting('test.collection_note')::uuid,'Orchid ideas with both a photo and a recording.',null,array[current_setting('test.collection_photo')::uuid,current_setting('test.collection_audio')::uuid],null,'Orchid mixed note');
insert into public.notes(title,content) select 'Orchid thought '||i,'Orchid thought, plain text.' from generate_series(1,35)i;
do $$declare page jsonb;next_page jsonb;found_note jsonb;begin
 page=public.read_note_collection('all','',0);
 if page->>'total'<>'36' or jsonb_array_length(page->'items')<>31 then raise exception 'Collection count/page incorrect';end if;
 page=public.read_note_collection('text','',0);
 if jsonb_array_length(page->'items')<>31 then raise exception 'Text first page incorrect';end if;
 next_page=public.read_note_collection('text','',30);
 if jsonb_array_length(next_page->'items')<>5 then raise exception 'Text continuation missing';end if;
 page=public.read_note_collection('image','',0);
 if jsonb_array_length(page->'items')<>1 then raise exception 'Photo mixed note not filtered before paging';end if;
 found_note=page->'items'->0;
 if found_note->>'id'<>current_setting('test.collection_note') or found_note->>'has_photo'<>'true' or found_note->>'has_audio'<>'true' or found_note->>'photo_capture_id'<>current_setting('test.collection_photo') then raise exception 'Media flags/thumbnail owner incorrect';end if;
 page=public.read_note_collection('audio','orchid',0);
 if jsonb_array_length(page->'items')<>1 or page->'items'->0->>'id'<>current_setting('test.collection_note') then raise exception 'Audio search lost a match beyond first plain-text page';end if;
 page=public.read_note_collection('image','"orchid ideas"',0);
 if jsonb_array_length(page->'items')<>1 then raise exception 'Phrase matching changed';end if;
 if (select count(*) from public.search_notes('orchid',31,0))<>31 then raise exception 'Existing search compatibility lost';end if;
 if jsonb_array_length(public.read_note_collection('all','!@#$%^',0)->'items')<>0 then raise exception 'Punctuation search returned arbitrary notes';end if;
 begin perform public.read_note_collection('invalid','',0);raise exception 'Invalid filter accepted';exception when invalid_parameter_value then null;end;
 update public.notes set content='Changed idea about tulips.' where id=current_setting('test.collection_note')::uuid;
 if jsonb_array_length(public.read_note_collection('image','orchid',0)->'items')<>1 then raise exception 'Title search lost after body change';end if;
 delete from public.notes where id=current_setting('test.collection_note')::uuid;
 if jsonb_array_length(public.read_note_collection('image','',0)->'items')<>0 then raise exception 'Deleted note remained in photo filter';end if;
end $$;
-- Card headings use only editable saved titles, including ranked search results.
do $$declare note_id uuid;page jsonb;item jsonb;query text;expected text;begin
 insert into public.notes(content) values('Violetwatercolour is the first sentence. Keep the full body.') returning id into note_id;
 foreach expected in array array['','A separate saved heading',''] loop
  update public.notes set title=expected where id=note_id;
  foreach query in array array['','violetwatercolour'] loop
   page=public.read_note_collection('all',query,0);
   select value into item from jsonb_array_elements(page->'items') where value->>'id'=note_id::text;
   if item is null or item->>'title' is distinct from expected then raise exception 'Collection invented or lost a saved heading';end if;
   if item->>'content'<>'Violetwatercolour is the first sentence. Keep the full body.' then raise exception 'Title change altered body preview';end if;
  end loop;
 end loop;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.collection_b'),'role','authenticated')::text,true);
do $$declare page jsonb;begin
 page=public.read_note_collection('all','',0);
 if page->>'total'<>'1' or jsonb_array_length(page->'items')<>1 then raise exception 'Another owner can see collection rows/counts';end if;
 if jsonb_array_length(public.read_note_collection('audio','orchid',0)->'items')<>0 then raise exception 'Another owner can infer private attached media';end if;
end $$;
set local role anon;select set_config('request.jwt.claims','{}',true);
do $$begin begin perform public.read_note_collection('all','',0);raise exception 'Anonymous collection accessible';exception when insufficient_privilege then null;end;end $$;
reset role;set constraints all immediate;rollback;
