-- Full Supabase fixture: imports, transcribed media and raw media; rollback.
begin;
set local statement_timeout='30s';
select set_config('test.burst_media_owner',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.burst_media_owner')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.burst_media_owner')::uuid,false);
insert into public.notes(user_id,title,content,created_at)
select current_setting('test.burst_media_owner')::uuid,'Drawing '||i,'I observed the colours around drawing number '||i||'.',now()-interval '60 days' from generate_series(1,47)i;
insert into public.note_captures(id,user_id,kind,mime_type,byte_size,storage_path,verified_at)
select gen_random_uuid(),current_setting('test.burst_media_owner')::uuid,kind,mime,100,current_setting('test.burst_media_owner')||'/'||gen_random_uuid()||'/source.'||ext,now()
from (values('image','image/jpeg','jpg'),('audio','audio/mp4','m4a'),('image','image/jpeg','jpg'))v(kind,mime,ext);
insert into storage.objects(bucket_id,name,metadata) select 'note-media',storage_path,'{"size":100}' from public.note_captures where user_id=current_setting('test.burst_media_owner')::uuid;
select set_config('test.burst_photo',(select id::text from public.note_captures where user_id=current_setting('test.burst_media_owner')::uuid and kind='image' order by id limit 1),true),
set_config('test.burst_audio',(select id::text from public.note_captures where user_id=current_setting('test.burst_media_owner')::uuid and kind='audio' limit 1),true),
set_config('test.burst_raw',(select id::text from public.note_captures where user_id=current_setting('test.burst_media_owner')::uuid and kind='image' order by id desc limit 1),true);
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_media_owner'),'role','authenticated')::text,true);
select public.save_note_with_attachments(gen_random_uuid(),'A photographed page describes a new approach to landscape drawing.',null,array[current_setting('test.burst_photo')::uuid],current_setting('test.burst_photo')::uuid);
select public.save_note_with_attachments(gen_random_uuid(),'I recorded an observation about arranging colours before starting a painting.',null,array[current_setting('test.burst_audio')::uuid],current_setting('test.burst_audio')::uuid);
select public.save_note_with_attachments(gen_random_uuid(),'',null,array[current_setting('test.burst_raw')::uuid],current_setting('test.burst_raw')::uuid);
do $$declare s jsonb;begin
 s=public.bursts_state();if s->>'status'<>'locked' or s->>'eligible_count'<>'49' then raise exception 'Transcriptions or media-only threshold incorrect';end if;
end $$;
select set_config('test.burst_import',(public.import_text_note('undated.md','A historical observation about preparing a sketchbook.')->>'id'),true);
do $$declare s jsonb;begin
 s=public.bursts_state();if s->>'status'<>'ready' or s->>'eligible_count'<>'50' then raise exception 'Imported readable note did not unlock';end if;
end $$;
reset role;
do $$declare u uuid=current_setting('test.burst_media_owner')::uuid;n public.notes;begin
 perform private.burst_prepare(u,16);
 select * into n from public.notes where id=current_setting('test.burst_import')::uuid;
 if private.semantic_captured_at(n) is not null then raise exception 'Import time claimed as writing date';end if;
 if (select count(*) from private.burst_readable_notes(u) where capture_method in('image','audio'))<>2 then raise exception 'Capture compatibility failed';end if;
 if exists(select 1 from private.burst_excerpts e join public.notes source_note on source_note.id=e.note_id where e.user_id=u and source_note.content='') then raise exception 'Media-only supplied excerpt';end if;
 -- Context and confirmed-source sensitivity are hard exclusions, independently of AI consent.
 update public.note_contexts set user_context='This is confidential.' where note_id=current_setting('test.burst_import')::uuid;
 if exists(select 1 from private.burst_readable_notes(u) where id=current_setting('test.burst_import')::uuid) then raise exception 'Sensitive context ignored';end if;
 update public.note_contexts set user_context='' where note_id=current_setting('test.burst_import')::uuid;
 insert into public.flashback_exclusions(user_id,note_id) values(u,current_setting('test.burst_import')::uuid);
 if exists(select 1 from private.burst_readable_notes(u) where id=current_setting('test.burst_import')::uuid) then raise exception 'Shared explicit exclusion ignored';end if;
end $$;
set local role authenticated;
do $$declare s jsonb;begin s=public.bursts_state();if s->>'status'='locked' or s->>'eligible_count'<>'49' then raise exception 'Privacy change revoked earned unlock';end if;end $$;
reset role;
set constraints all immediate;
select 'PASS: imported/photo/audio text count, raw media excluded, unknown dates, consent off, sensitivity and shared exclusions' result;
rollback;
