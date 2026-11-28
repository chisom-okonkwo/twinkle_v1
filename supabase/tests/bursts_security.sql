-- Synthetic only; rollback. No provider calls.
begin;
set local statement_timeout='30s';
select set_config('test.burst_u',gen_random_uuid()::text,true),set_config('test.burst_v',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.burst_u')::uuid),(current_setting('test.burst_v')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.burst_u')::uuid,false),(current_setting('test.burst_v')::uuid,false);
insert into public.notes(user_id,title,content,created_at)
select current_setting('test.burst_u')::uuid,'Synthetic thought '||i,
'I kept an observation about creative project '||i||E' during a walk.\n\nI would like to revisit drawing '||i||E' after a short practice session.\n\nThe afternoon light made the colours of landscape '||i||' look different.',now()-(i||' days')::interval from generate_series(1,49)i;
insert into public.notes(user_id,title,content) values(current_setting('test.burst_v')::uuid,'Different owner','An ordinary thought belonging to someone else.');
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_u'),'role','authenticated')::text,true);
do $$declare s jsonb;begin
 s=public.bursts_state();if s->>'status'<>'locked' or s->>'eligible_count'<>'49' then raise exception 'Distinct threshold failed';end if;
 begin perform public.prepare_bursts_backlog();raise exception 'Client accessed preparation';exception when insufficient_privilege then null;end;
 begin perform * from private.burst_accounts;raise exception 'Client accessed private table';exception when insufficient_privilege then null;end;
end $$;
reset role;
insert into public.notes(user_id,title,content) values(current_setting('test.burst_u')::uuid,'Fiftieth thought','I noticed how a short practice session changes my approach to drawing.');
set local role authenticated;
do $$declare s jsonb;s2 jsonb;act uuid=gen_random_uuid();begin
 s=public.bursts_state();if s->>'status'<>'ready' or s->>'eligible_count'<>'50' then raise exception 'Exactly fifty did not unlock';end if;
 s2=public.bursts_state();if s2->'card'->>'id'<>s->'card'->>'id' then raise exception 'Reading advanced deck';end if;
 perform set_config('test.burst_first',s->'card'->>'id',true);perform set_config('test.burst_first_note',s->'card'->>'note_id',true);
 s2=public.bursts_state('pass',act,(s->'card'->>'id')::uuid,(s->>'revision')::bigint);
 if s2->'card'->>'note_id'=s->'card'->>'note_id' then raise exception 'Source repeated';end if;
 s2=public.bursts_state('undo',gen_random_uuid(),act);
 if s2->'card'->>'id'<>s->'card'->>'id' then raise exception 'Undo lost position';end if;
 act=gen_random_uuid();s2=public.bursts_state('pass',act,(s2->'card'->>'id')::uuid,(s2->>'revision')::bigint);
 perform set_config('test.burst_pass_action',act::text,true);
 s=public.bursts_state('save',gen_random_uuid(),(s2->'card'->>'id')::uuid,(s2->>'revision')::bigint);
 s2=public.read_bursts_tray();if s2->>'total'<>'1' then raise exception 'Tray save failed';end if;
 perform set_config('test.burst_tray_note',s2->'items'->0->>'note_id',true);perform set_config('test.burst_tray_entry',s2->'items'->0->>'id',true);
 if public.read_bursts_tray()->>'total'<>'1' then raise exception 'Opening tray cleared it';end if;
 s=public.bursts_state('forget',gen_random_uuid(),(s->'card'->>'id')::uuid,(s->>'revision')::bigint);
 s2=public.read_bursts_hidden();if s2->>'total'<>'1' then raise exception 'Forget failed';end if;
 perform set_config('test.burst_hidden_note',s2->'items'->0->>'note_id',true);
 s=public.bursts_state('restore',gen_random_uuid(),(s2->'items'->0->>'note_id')::uuid);
 if public.read_bursts_hidden()->>'total'<>'0' then raise exception 'Restore failed';end if;
 if (select count(*) from public.notes)<>50 then raise exception 'Originals changed';end if;
 s2=public.bursts_state('pass',gen_random_uuid(),current_setting('test.burst_first')::uuid,0);
 if s2->>'conflict'<>'true' then raise exception 'Stale competing action accepted';end if;
end $$;
reset role;
do $$declare u uuid=current_setting('test.burst_u')::uuid;hold uuid=current_setting('test.burst_tray_note')::uuid;e private.burst_excerpts;begin
 if (select count(*) from private.burst_excerpts where note_id=hold and status='ready')<2 then raise exception 'Distinct excerpts missing';end if;
 for e in select * from private.burst_excerpts where note_id=hold loop
  if private.burst_excerpt_valid(e.id,u) then raise exception 'Tray did not hold entire source';end if;
 end loop;
 if exists(select 1 from public.flashback_exclusions where user_id=u) then raise exception 'Forget changed shared exclusion';end if;
 update private.burst_excerpts set passed_at=now()-interval '3 days' where id=(select excerpt_id from private.burst_actions where user_id=u and id=current_setting('test.burst_pass_action')::uuid);
end $$;
set local role authenticated;
select public.bursts_state('pass',current_setting('test.burst_pass_action')::uuid,current_setting('test.burst_first')::uuid,0);
select public.bursts_state('clear',gen_random_uuid(),current_setting('test.burst_tray_entry')::uuid);
do $$begin if public.read_bursts_tray()->>'total'<>'0' or (select count(*) from public.notes)<>50 then raise exception 'Clear deleted original';end if;end $$;
reset role;
do $$declare u uuid=current_setting('test.burst_u')::uuid;passed private.burst_excerpts;cleared private.burst_excerpts;begin
 select e.* into passed from private.burst_excerpts e join private.burst_actions a on a.excerpt_id=e.id and a.user_id=e.user_id where a.id=current_setting('test.burst_pass_action')::uuid and a.user_id=u;
 if passed.passed_at<>now()-interval '3 days' then raise exception 'Replay restarted cooldown';end if;
 select e.* into cleared from private.burst_excerpts e join private.burst_tray t on t.excerpt_id=e.id and t.user_id=e.user_id where t.id=current_setting('test.burst_tray_entry')::uuid;
 if private.burst_excerpt_valid(cleared.id,u) then raise exception 'Cleared excerpt lacked cooldown';end if;
 update private.burst_excerpts set passed_at=now()-interval '7 days'+interval '1 millisecond' where id=passed.id;
 if private.burst_excerpt_valid(passed.id,u) then raise exception 'Pass cooldown ended early';end if;
 update private.burst_excerpts set passed_at=now()-interval '7 days' where id=passed.id;
 if not private.burst_excerpt_valid(passed.id,u) then raise exception 'Pass boundary did not expire';end if;
 update private.burst_excerpts set cleared_at=now()-interval '30 days'+interval '1 millisecond' where id=cleared.id;
 if private.burst_excerpt_valid(cleared.id,u) then raise exception 'Clear cooldown ended early';end if;
 update private.burst_excerpts set cleared_at=now()-interval '30 days' where id=cleared.id;
 if not private.burst_excerpt_valid(cleared.id,u) then raise exception 'Clear boundary did not expire';end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_v'),'role','authenticated')::text,true);
do $$begin
 if public.read_bursts_tray()->>'total'<>'0' then raise exception 'Foreign tray leaked';end if;
 begin perform public.bursts_state('clear',gen_random_uuid(),current_setting('test.burst_tray_entry')::uuid);raise exception 'Foreign clear accepted';exception when no_data_found then null;end;
 begin perform public.bursts_state('restore',gen_random_uuid(),current_setting('test.burst_hidden_note')::uuid);raise exception 'Foreign restore accepted';exception when no_data_found then null;end;
end $$;
reset role;
delete from public.notes where user_id=current_setting('test.burst_u')::uuid and id not in(current_setting('test.burst_first_note')::uuid,current_setting('test.burst_tray_note')::uuid);
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_u'),'role','authenticated')::text,true);
do $$declare s jsonb;begin s=public.bursts_state();if s->>'status'='locked' or s->>'eligible_count'<>'2' then raise exception 'Earned unlock revoked';end if;end $$;
set local role anon;select set_config('request.jwt.claims','{}',true);
do $$begin begin perform public.bursts_state();raise exception 'Anonymous access';exception when insufficient_privilege then null;end;end $$;
reset role;set constraints all immediate;
select 'PASS: unlock, permanence, first card, privacy, Undo, tray holds, cooldown boundaries, restore, variety and stale actions' result;
rollback;
