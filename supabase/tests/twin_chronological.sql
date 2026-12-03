-- Synthetic source/chronology checks; no provider calls and everything rolls back.
begin;
select set_config('test.owner',gen_random_uuid()::text,true),set_config('test.foreign',gen_random_uuid()::text,true),set_config('test.newest',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.owner')::uuid),(current_setting('test.foreign')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.owner')::uuid,true) on conflict(user_id) do update set enabled=true;
insert into public.twin_preferences(user_id,enabled,history_enabled) values(current_setting('test.owner')::uuid,true,true);
insert into public.notes(user_id,title,content,created_at) select current_setting('test.owner')::uuid,'Dream record '||i,'I had a dream about an old mountain observatory. Record '||i,'2020-01-01'::timestamptz+i*interval '1 day' from generate_series(1,120)i;
insert into public.notes(id,user_id,title,content,created_at) values(current_setting('test.newest')::uuid,current_setting('test.owner')::uuid,'A new dream','I dreamed about a quiet lakeside house.','2026-11-29T08:00:00Z');
insert into public.notes(user_id,title,content,import_metadata) values(current_setting('test.owner')::uuid,'Undated dream','I had a dream about a blue door.',jsonb_build_object('filename','unknown.txt','imported_at',now(),'date_basis','import'));
insert into public.notes(user_id,title,content,import_metadata) select current_setting('test.owner')::uuid,'Unrelated undated '||i,'A recipe for lentils.',jsonb_build_object('filename','recipe.txt','imported_at',now(),'date_basis','import') from generate_series(1,21)i;
set local role service_role;
do $$declare r jsonb;begin
 r=public.twin_retrieve(current_setting('test.owner')::uuid,'dream',null,null,null,null,null,null,0,'newest');
 if r->'passages'->0->>'note_id'<>current_setting('test.newest') then raise exception 'Newest relevant record lost beyond lexical top-96';end if;
 if(r->>'unknown_dates')::integer<>1 then raise exception 'Unrelated undated notes polluted date limitations: %',r->>'unknown_dates';end if;
 if jsonb_array_length(r->'passages')<>24 or not(r->>'has_more')::boolean then raise exception 'Bounded chronology pagination';end if;
 r=public.twin_retrieve(current_setting('test.owner')::uuid,'dream',null,null,null,null,null,null,0,'oldest');
 if r->'passages'->0->>'title'<>'Dream record 1' then raise exception 'Oldest order';end if;
 r=public.twin_retrieve(current_setting('test.owner')::uuid,'dream',null,null,'2026-01-01',null,null,null,0,'newest');
 if r->'passages'->0->>'note_id'<>current_setting('test.newest') or jsonb_array_length(r->'passages')<>1 then raise exception 'Date window';end if;
 begin perform public.twin_retrieve(current_setting('test.owner')::uuid,'dream',null,null,null,null,null,null,0,'random');raise exception 'Invalid order accepted';exception when raise_exception then if sqlerrm<>'INVALID_ORDER' then raise;end if;end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.foreign'),'role','authenticated')::text,true);
do $$begin begin perform public.twin_retrieve(current_setting('test.owner')::uuid,'dream',null,null,null,null,null,null,0,'newest');raise exception 'Privileged retrieval exposed to client';exception when insufficient_privilege then null;end;end $$;
reset role;
rollback;
