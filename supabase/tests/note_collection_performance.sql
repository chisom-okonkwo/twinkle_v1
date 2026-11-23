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
insert into public.notes(title,content) select 'Orchid thought '||i,'Orchid thought, plain text.' from generate_series(1,1000)i;
do $$ declare started timestamptz; timings jsonb = '{}'; result jsonb; kind text; elapsed numeric;
begin
 foreach kind in array array['all','text','image','audio'] loop
  started = clock_timestamp();
  result = public.read_note_collection(kind,'',0);
  elapsed = extract(epoch from clock_timestamp()-started)*1000;
  timings = timings || jsonb_build_object(kind || '_page_ms', round(elapsed,2));
  if result->>'total' <> '1001' then raise exception 'Incorrect collection count'; end if;
  if kind in ('image','audio') and jsonb_array_length(result->'items') <> 1 then raise exception 'Mixed attachment filter lost'; end if;
  if elapsed > 2000 then raise exception 'Collection % exceeded 2 seconds: % ms',kind,elapsed; end if;
 end loop;
 started = clock_timestamp();
 result = public.read_note_collection('text','orchid',200);
 elapsed = extract(epoch from clock_timestamp()-started)*1000;
 if jsonb_array_length(result->'items') <> 31 then raise exception 'Search continuation lost'; end if;
 if elapsed > 2000 then raise exception 'Filtered search exceeded 2 seconds: % ms',elapsed; end if;
 perform set_config('test.collection_metrics',(timings || jsonb_build_object('notes',1001,'text_search_page_200_ms',round(elapsed,2)))::text,true);
end $$;
select current_setting('test.collection_metrics')::jsonb as benchmark;
reset role; set constraints all immediate; rollback;
