-- All user decisions remain in force across new rounds and time away.
begin;
set local statement_timeout='30s';
select set_config('test.burst_exhaust_owner',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.burst_exhaust_owner')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.burst_exhaust_owner')::uuid,false);
insert into public.notes(user_id,content,created_at)
select current_setting('test.burst_exhaust_owner')::uuid,'I observed a particular arrangement of colours in sketch '||i||'.',now()-interval '60 days' from generate_series(1,50)i;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_exhaust_owner'),'role','authenticated')::text,true);
do $$declare s jsonb;i integer;seen uuid[]='{}';begin
 s=public.bursts_state();
 for i in 1..50 loop
  if s->>'status'='paused' then s=public.bursts_state('continue',gen_random_uuid());end if;
  if s->>'status'<>'ready' or (s->'card'->>'note_id')::uuid=any(seen) then raise exception 'Continuation repeated or lost a source';end if;
  seen=array_append(seen,(s->'card'->>'note_id')::uuid);
  if i=1 then perform set_config('test.burst_expired_excerpt',s->'card'->>'excerpt_id',true);end if;
  s=public.bursts_state('pass',gen_random_uuid(),(s->'card'->>'id')::uuid,(s->>'revision')::bigint);
 end loop;
 perform public.bursts_state('finish',gen_random_uuid());s=public.bursts_state();
 if s->>'status'<>'empty' then raise exception 'Fresh round broke cooldowns to fill deck';end if;
end $$;
reset role;
update private.burst_excerpts set passed_at=now()-interval '8 days' where id=current_setting('test.burst_expired_excerpt')::uuid;
update private.burst_accounts set last_active_at=now()-interval '8 days' where user_id=current_setting('test.burst_exhaust_owner')::uuid;
insert into public.notes(user_id,title,content) values(current_setting('test.burst_exhaust_owner')::uuid,'New eligible thought','I have a new observation about the texture of the paper.');
set local role authenticated;
do $$declare s jsonb;begin
 s=public.bursts_state();if s->>'status'<>'ready' or s->'card'->>'title'<>'New eligible thought' then raise exception 'Eligible repeat outranked fresh material';end if;
 s=public.bursts_state('pass',gen_random_uuid(),(s->'card'->>'id')::uuid,(s->>'revision')::bigint);
 if s->>'status'<>'ready' or s->'card'->>'excerpt_id'<>current_setting('test.burst_expired_excerpt') then raise exception 'Elapsed cooldown while away was not respected';end if;
end $$;
reset role;set constraints all immediate;
select 'PASS: fifty unique sources across continuation, genuine exhaustion, cooldown expiry while away and fresh-before-repeat ordering' result;
rollback;
