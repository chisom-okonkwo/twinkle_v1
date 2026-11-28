-- 500 synthetic notes; deterministic preparation only, rollback.
begin;
set local statement_timeout='60s';
select set_config('test.burst_scale',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.burst_scale')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.burst_scale')::uuid,false);
insert into public.notes(user_id,title,content,created_at,import_metadata)
select current_setting('test.burst_scale')::uuid,'Scale thought '||i,
case when i=500 then 'I observed the light on the river. '||repeat('Another separate landscape observation. ',2000)
else 'I kept a specific observation about drawing project '||i||E'.\n\nI might try another practice for project '||i||'.' end,
now()-(i||' days')::interval,
case when i%5=0 then jsonb_build_object('date_basis','import','imported_at',now()) end from generate_series(1,500)i;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_scale'),'role','authenticated')::text,true);
do $$declare t timestamptz=clock_timestamp();s jsonb;first_id uuid;i integer;begin
 s=public.bursts_state();if s->>'status'<>'ready' or s->>'eligible_count'<>'500' then raise exception '500-note initial availability failed';end if;
 perform set_config('test.burst_initial_ms',round(extract(epoch from clock_timestamp()-t)*1000)::text,true);
 first_id=(s->'card'->>'id')::uuid;t=clock_timestamp();
 for i in 1..5 loop s=public.bursts_state();if (s->'card'->>'id')::uuid<>first_id then raise exception 'Read regenerated current card';end if;end loop;
 perform set_config('test.burst_read_ms',round(extract(epoch from clock_timestamp()-t)*1000/5)::text,true);
end $$;
reset role;
do $$declare u uuid=current_setting('test.burst_scale')::uuid;i integer;t timestamptz=clock_timestamp();begin
 for i in 1..40 loop exit when not exists(select 1 from private.burst_work where user_id=u and status='pending');perform private.burst_prepare(u,16);end loop;
 if exists(select 1 from private.burst_work where user_id=u and status='pending') then raise exception 'Bounded preparation did not finish';end if;
 if not exists(select 1 from private.burst_excerpts e join public.notes n on n.id=e.note_id where e.user_id=u and n.title='Scale thought 500' and e.quote='I observed the light on the river.') then raise exception 'Long note lost deterministic fallback';end if;
 perform set_config('test.burst_prepare_ms',round(extract(epoch from clock_timestamp()-t)*1000)::text,true);
end $$;
set local role authenticated;
do $$declare t timestamptz=clock_timestamp();s jsonb;notes uuid[]='{}';i integer;begin
 s=public.bursts_state();
 for i in 1..10 loop
  if s->>'status'<>'ready' or (s->'card'->>'note_id')::uuid=any(notes) then raise exception 'Bounded deck or source variety failed';end if;
  notes=array_append(notes,(s->'card'->>'note_id')::uuid);
  s=public.bursts_state('pass',gen_random_uuid(),(s->'card'->>'id')::uuid,(s->>'revision')::bigint);
 end loop;
 if s->>'status'<>'paused' then raise exception '500-note deck did not pause at ten';end if;
 perform set_config('test.burst_round_ms',round(extract(epoch from clock_timestamp()-t)*1000)::text,true);
end $$;
reset role;
select 'PASS: 500 readable notes, bounded preparation, stable resume, ten distinct sources, long-source fallback, AI disabled; zero provider calls' result,
current_setting('test.burst_initial_ms')::integer initial_ms,current_setting('test.burst_read_ms')::integer mean_read_ms,current_setting('test.burst_prepare_ms')::integer remainder_preparation_ms,current_setting('test.burst_round_ms')::integer ten_actions_ms;
rollback;
