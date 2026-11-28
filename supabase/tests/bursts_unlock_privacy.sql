-- Unlock is evaluated after the complete save, not intermediate note insertion.
begin;
select set_config('test.burst_privacy_owner',gen_random_uuid()::text,true),set_config('test.burst_privacy_other',gen_random_uuid()::text,true),set_config('test.burst_privacy_note',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.burst_privacy_owner')::uuid),(current_setting('test.burst_privacy_other')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.burst_privacy_owner')::uuid,false);
insert into public.notes(user_id,content) select current_setting('test.burst_privacy_owner')::uuid,'I observed a new arrangement of colours in sketch '||i||'.' from generate_series(1,49)i;
insert into public.notes(id,user_id,content) values(current_setting('test.burst_privacy_note')::uuid,current_setting('test.burst_privacy_owner')::uuid,'A thought about arranging the light for a drawing.');
-- Supabase creates the versioned context row as part of note saving.
update public.note_contexts set user_context='Confidential context.' where note_id=current_setting('test.burst_privacy_note')::uuid;
set constraints all immediate;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_privacy_owner'),'role','authenticated')::text,true);
do $$declare s jsonb;begin
 s=public.bursts_state();if s->>'status'<>'locked' or s->>'eligible_count'<>'49' then raise exception 'Intermediate insertion incorrectly earned permanent unlock';end if;
 if not exists(select 1 from public.burst_signals where user_id=auth.uid()) then raise exception 'Owner signal missing';end if;
 if exists(select 1 from public.burst_signals where user_id<>auth.uid()) then raise exception 'Another owner signal leaked';end if;
 begin update public.burst_signals set revision=100 where user_id=auth.uid();raise exception 'Client wrote signal';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_privacy_other'),'role','authenticated')::text,true);
do $$begin if exists(select 1 from public.burst_signals) then raise exception 'Foreign signal visible';end if;end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_privacy_owner'),'role','authenticated')::text,true);
update public.note_contexts set user_context='' where note_id=current_setting('test.burst_privacy_note')::uuid;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_privacy_owner'),'role','authenticated')::text,true);
do $$declare s jsonb;begin s=public.bursts_state();if s->>'status'<>'ready' or s->>'eligible_count'<>'50' then raise exception 'Final fifty eligible notes did not unlock';end if;end $$;
reset role;
select 'PASS: complete-save privacy, final fifty threshold and read-only owner-only Realtime signals' result;
rollback;
