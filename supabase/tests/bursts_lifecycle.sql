-- Synthetic rollback-only lifecycle/rounds checks. No paid processing.
begin;
set local statement_timeout='45s';
select set_config('test.burst_life',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.burst_life')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.burst_life')::uuid,false);
insert into public.notes(user_id,title,content,created_at)
select current_setting('test.burst_life')::uuid,'Round fixture '||i,
'Sketching the landscape taught me to notice light '||i||E'.\n\nI am considering drawing a different building '||i||E'.\n\nA quiet observation about a garden path '||i||'.',now()-(i||' days')::interval from generate_series(1,50)i;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_life'),'role','authenticated')::text,true);
do $$declare s jsonb;seen uuid[]='{}';id uuid;round uuid;i integer;begin
 s=public.bursts_state();round=(s->>'round_id')::uuid;
 for i in 1..10 loop
  if s->>'status'<>'ready' or (s->>'position')::integer<>i then raise exception 'Round position incorrect at %',i;end if;
  id=(s->'card'->>'note_id')::uuid;
  if id=any(seen) then raise exception 'Repeated source within round';end if;seen=array_append(seen,id);
  s=public.bursts_state('pass',gen_random_uuid(),(s->'card'->>'id')::uuid,(s->>'revision')::bigint);
 end loop;
 if s->>'status'<>'paused' then raise exception 'Ten-card pause missing';end if;
 s=public.bursts_state('continue',gen_random_uuid());
 if s->>'status'<>'ready' or (s->>'round_id')::uuid<>round or (s->'card'->>'note_id')::uuid=any(seen) then raise exception 'Continuation recycled round history';end if;
 perform set_config('test.burst_current',(s->'card'->>'id'),true);
 perform set_config('test.burst_current_note',(s->'card'->>'note_id'),true);
end $$;
reset role;
update private.burst_accounts set last_active_at=now()-interval '5 minutes' where user_id=current_setting('test.burst_life')::uuid;
set local role authenticated;
do $$begin if public.bursts_state()->'card'->>'id'<>current_setting('test.burst_current') then raise exception 'Short return lost current card';end if;end $$;
reset role;
insert into public.notes(user_id,title,content) values(current_setting('test.burst_life')::uuid,'A new eligible thought','I made a different drawing from a quiet observation today.');
set local role authenticated;
do $$begin if public.bursts_state()->'card'->>'id'<>current_setting('test.burst_current') then raise exception 'New material interrupted current card';end if;end $$;
reset role;
update private.burst_accounts set last_active_at=now()-interval '2 days' where user_id=current_setting('test.burst_life')::uuid;
set local role authenticated;
do $$declare s jsonb;begin
 s=public.bursts_state();
 if s->>'status'<>'ready' or s->'card'->>'id'=current_setting('test.burst_current') then raise exception 'Long return did not reassess fresh availability';end if;
 s=public.bursts_state('save',gen_random_uuid(),(s->'card'->>'id')::uuid,(s->>'revision')::bigint);
 s=public.read_bursts_tray();
 perform set_config('test.burst_life_tray',s->'items'->0->>'id',true);
 perform set_config('test.burst_life_note',s->'items'->0->>'note_id',true);
 perform set_config('test.burst_life_excerpt',s->'items'->0->>'excerpt_id',true);
end $$;
reset role;
-- Retain a specific passage after an unrelated paragraph edit, without
-- substituting another passage. Then remove it: no stale revision can be shown.
update public.notes set content=content||E'\n\nAnother separate observation about shapes.' where id=current_setting('test.burst_life_note')::uuid;
set local role authenticated;
do $$declare t jsonb;begin
 t=public.read_bursts_tray();
 if (t->'items'->0->>'source_changed')::boolean then raise exception 'Unchanged original excerpt was not revalidated';end if;
 if t->'items'->0->>'excerpt_id'<>current_setting('test.burst_life_excerpt') then raise exception 'Tray silently substituted passage';end if;
end $$;
reset role;
update public.notes set content='A replacement thought about a completely different walk.' where id=current_setting('test.burst_life_note')::uuid;
set local role authenticated;
do $$declare t jsonb;begin t=public.read_bursts_tray();if not (t->'items'->0->>'source_changed')::boolean or t->'items'->0->'quote'<>'null'::jsonb then raise exception 'Stale selected passage exposed';end if;end $$;
reset role;
do $$begin if exists(select 1 from private.burst_excerpts where id=current_setting('test.burst_life_excerpt')::uuid and quote is not null) then raise exception 'Old revision retained';end if;end $$;
delete from public.notes where id=current_setting('test.burst_life_note')::uuid;
set local role authenticated;
do $$declare a uuid=gen_random_uuid();begin
 if public.read_bursts_tray()->>'total'<>'0' then raise exception 'Deleted original remains in tray';end if;
 perform public.bursts_state('finish',a);
 if public.bursts_state('finish',a)->>'finished'<>'true' then raise exception 'Finish replay opened another round';end if;
end $$;
reset role;
-- Legacy/concurrent multiple entries: clearing one must retain the source hold.
do $$declare u uuid=current_setting('test.burst_life')::uuid;n uuid;e uuid[];begin
 perform private.burst_prepare(u,16);
 select note_id into n from private.burst_excerpts where user_id=u and status='ready' group by note_id having count(*)>=3 and bool_and(passed_at is null and cleared_at is null) limit 1;
 select array_agg(id) into e from private.burst_excerpts where note_id=n and user_id=u;
 insert into private.burst_tray(user_id,note_id,excerpt_id) values(u,n,e[1]),(u,n,e[2]);
 perform set_config('test.burst_multi_note',n::text,true);perform set_config('test.burst_multi_third',e[3]::text,true);
end $$;
set local role authenticated;
select public.bursts_state('clear',gen_random_uuid(),(public.read_bursts_tray()->'items'->0->>'id')::uuid);
reset role;
do $$begin if private.burst_excerpt_valid(current_setting('test.burst_multi_third')::uuid,current_setting('test.burst_life')::uuid) then raise exception 'Second active tray entry lost hold';end if;end $$;
set local role authenticated;
select public.bursts_state('clear',gen_random_uuid(),(public.read_bursts_tray()->'items'->0->>'id')::uuid);
reset role;
do $$begin if not private.burst_excerpt_valid(current_setting('test.burst_multi_third')::uuid,current_setting('test.burst_life')::uuid) then raise exception 'Distinct unheld excerpt did not become eligible';end if;end $$;
-- Exact qualifiers and attribution; no stitched quotation or invented timeline.
do $$declare q text;p text;begin
 p=E'Morgan said:\n\nI might submit the essay, but I have not decided.';
 select quote into q from private.burst_passages(p);
 if q is distinct from p then raise exception 'Speaker/qualification lost: %',q;end if;
 if exists(select 1 from private.burst_passages('I only imagined this. '||repeat('More conditional detail. ',70))) then raise exception 'Qualified long paragraph detached';end if;
 select quote into q from private.burst_passages('I observed the light on the river. '||repeat('A separate background sentence. ',2000));
 if q is distinct from 'I observed the light on the river.' then raise exception 'Long-note deterministic fallback missing';end if;
end $$;
set constraints all immediate;
select 'PASS: ten-card pause, continuation, short/long resume, new material, stable tray identity, scrubbed stale text, deletion, legacy holds and faithful fallback' result;
rollback;
