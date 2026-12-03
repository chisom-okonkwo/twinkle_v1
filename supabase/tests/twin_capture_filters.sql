-- Run as database owner. Synthetic data only; all changes roll back, no AI or pushes.
begin;
select set_config('test.owner_a',gen_random_uuid()::text,true);
select set_config('test.owner_b',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.owner_a')::uuid),(current_setting('test.owner_b')::uuid);
select set_config('test.photo',gen_random_uuid()::text,true);
select set_config('test.audio',gen_random_uuid()::text,true);
insert into public.note_captures(id,user_id,kind,mime_type,byte_size,storage_path,status)
 select current_setting('test.photo')::uuid,current_setting('test.owner_a')::uuid,'image','image/jpeg',10,'search-test/'||current_setting('test.photo'),'ready'
 union all select current_setting('test.audio')::uuid,current_setting('test.owner_a')::uuid,'audio','audio/mp4',10,'search-test/'||current_setting('test.audio'),'ready';
insert into storage.objects(bucket_id,name) select 'note-media',storage_path from public.note_captures where id in(current_setting('test.photo')::uuid,current_setting('test.audio')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.owner_a')::uuid,true) on conflict(user_id) do update set enabled=true;
insert into public.twin_preferences(user_id,enabled,history_enabled) values(current_setting('test.owner_a')::uuid,true,true);
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.owner_a'),'role','authenticated')::text,true);
insert into public.notes(id,capture_method,source_capture_id,content) values
 (current_setting('test.photo')::uuid,'image',current_setting('test.photo')::uuid,E'Celestial artwork\nPaint stars and dreams in a midnight sketchbook.'),
 (current_setting('test.audio')::uuid,'audio',current_setting('test.audio')::uuid,E'Conversation with Priya\nWe discussed project Atlas and mentorship on Friday.');
with n as(insert into public.notes(content) values(E'Software engineering internship\nI am considering Northstar but want more portfolio experience.') returning id)
 select set_config('test.direct',id::text,true) from n;
with n as(insert into public.notes(content) values(E'A conversation to remember\nWe discussed an opportunity over coffee.') returning id)
 select set_config('test.context',id::text,true) from n;
update public.note_contexts set user_context='Software engineering internship at Northstar; Hawthorn workshop follow-up.' where note_id=current_setting('test.context')::uuid;
insert into public.notes(content) values('red blue'),('red bright blue'),('Buy milk tomorrow'),('Discipline from Deep Work: Daniel wants to practice consistently.'),('I am running along the riverside.'),('Café résumé ideas');
with n as(insert into public.notes(content) values(E'Observatory visit\n'||repeat('A quiet evening among trees. ',120)||'The meridian observatory opens on Saturday.') returning id)
 select set_config('test.deep',id::text,true) from n;

reset role;
set local role service_role;
do $$declare r jsonb;begin
 r=public.twin_retrieve(current_setting('test.owner_a')::uuid,'stars',method:='image');
 if jsonb_array_length(r->'passages')=0 or r->'passages'->0->>'capture_method'<>'image' then raise exception 'Photo text capture filter';end if;
 r=public.twin_retrieve(current_setting('test.owner_a')::uuid,'Atlas mentorship',method:='audio');
 if jsonb_array_length(r->'passages')=0 or r->'passages'->0->>'capture_method'<>'audio' then raise exception 'Audio transcript capture filter';end if;
 r=public.twin_retrieve(current_setting('test.owner_b')::uuid,'Atlas',method:='audio');
 -- Owner B has not granted Twin consent; this must reject rather than expose A.
 raise exception 'Disabled foreign owner was allowed';
exception when raise_exception then if sqlerrm not like '%TWIN_DISABLED%' then raise;end if;
end $$;
reset role;
rollback;
