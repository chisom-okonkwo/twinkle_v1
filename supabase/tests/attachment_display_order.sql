-- Same-transaction attachments retain add order without changing source identities.
begin;
select set_config('test.order_owner',gen_random_uuid()::text,true),set_config('test.order_other',gen_random_uuid()::text,true),set_config('test.order_note',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.order_owner')::uuid),(current_setting('test.order_other')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.order_owner')::uuid,false);
insert into public.note_captures(id,user_id,kind,mime_type,byte_size,storage_path,verified_at)
select id,current_setting('test.order_owner')::uuid,'image','image/jpeg',100,current_setting('test.order_owner')||'/'||id||'/source.jpg',now()
from (values('11111111-1111-4111-8111-111111111111'::uuid),('22222222-2222-4222-8222-222222222222'::uuid),('33333333-3333-4333-8333-333333333333'::uuid))v(id);
insert into storage.objects(bucket_id,name,metadata) select 'note-media',storage_path,'{"size":100}' from public.note_captures where user_id=current_setting('test.order_owner')::uuid;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.order_owner'),'role','authenticated')::text,true);
do $$declare n public.notes; ids uuid[]=array['33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222']::uuid[]; actual uuid[];before_version timestamptz;begin
 select * into n from public.save_note_with_attachments(current_setting('test.order_note')::uuid,'Faithful original text.',null,ids);
 select array_agg(capture_id) into actual from public.list_note_attachments(n.id);
 if actual<>ids then raise exception 'Same-save attachment order lost';end if;
 before_version=n.updated_at;
 perform public.save_note_with_attachments(n.id,'Faithful original text.',n.updated_at,ids);
 if (select updated_at from public.notes where id=n.id)<>before_version then raise exception 'Retry changed note version';end if;
 select * into n from public.save_note_with_attachments(n.id,'Updated original text.',n.updated_at,ids[1:2]);
 select array_agg(capture_id) into actual from public.list_note_attachments(n.id);
 if actual<>ids[1:2] then raise exception 'Removal reordered remaining sources';end if;
 begin update public.note_attachments set display_order=99 where note_id=n.id;raise exception 'Client can reorder attachment storage';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.order_other'),'role','authenticated')::text,true);
do $$begin if exists(select 1 from public.list_note_attachments(current_setting('test.order_note')::uuid)) then raise exception 'Cross-owner attachments visible';end if;end $$;
set local role anon;select set_config('request.jwt.claims','{}',true);
do $$begin begin perform public.list_note_attachments(current_setting('test.order_note')::uuid);raise exception 'Anonymous media available';exception when insufficient_privilege then null;end;end $$;
reset role;set constraints all immediate;rollback;
