-- Synthetic, rollback-only. No model calls or real-account decisions.
begin;
set local statement_timeout='45s';
select set_config('test.burst_preview_owner',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.burst_preview_owner')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.burst_preview_owner')::uuid,false);
insert into public.notes(user_id,title,content,created_at)
select current_setting('test.burst_preview_owner')::uuid,'Preview fixture '||i,
'I noticed a different pattern in the garden path '||i||E'.\n\nI might draw another building '||i||', but I have not decided.',now()-(i||' days')::interval from generate_series(1,50)i;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.burst_preview_owner'),'role','authenticated')::text,true);
do $$declare s jsonb;p jsonb;seen uuid[]='{}';i integer;begin
 s=public.bursts_state();
 if jsonb_array_length(s->'upcoming')<>2 then raise exception 'Two bounded previews missing';end if;
 for i in 1..10 loop
  if s->>'status'<>'ready' or (s->>'position')::integer<>i then raise exception 'Incorrect round position';end if;
  if (s->'card'->>'note_id')::uuid=any(seen) then raise exception 'Repeated source';end if;
  seen=array_append(seen,(s->'card'->>'note_id')::uuid);
  if jsonb_array_length(s->'upcoming')>least(2,10-i) then raise exception 'Preview crossed pause boundary';end if;
  if exists(select 1 from jsonb_array_elements(s->'upcoming') x where (x->>'note_id')::uuid=any(seen)) then raise exception 'Preview repeated presented source';end if;
  if exists(select 1 from jsonb_array_elements(s->'upcoming') x where not exists(select 1 from public.notes n where n.id=(x->>'note_id')::uuid and n.user_id=auth.uid())) then raise exception 'Preview exposed inaccessible source';end if;
  p=s->'upcoming'->0;
  s=public.bursts_state(case when i=3 then 'save' else 'pass' end,gen_random_uuid(),(s->'card'->>'id')::uuid,(s->>'revision')::bigint);
  if p is not null and p<>s->'card' then raise exception 'Promoted card differs from exposed preview';end if;
 end loop;
 if s->>'status'<>'paused' or s->'upcoming'<>'[]'::jsonb then raise exception 'Ten-card pause leaked upcoming content';end if;
 s=public.bursts_state('continue',gen_random_uuid());
 perform set_config('test.burst_preview_next',s->'upcoming'->0->>'note_id',true);
 perform set_config('test.burst_preview_first',s->'card'->>'id',true);
end $$;
reset role;
do $$declare u uuid=current_setting('test.burst_preview_owner')::uuid;begin
 if (select presented_total from private.burst_accounts where user_id=u)<>11 then raise exception 'Previews incremented round count';end if;
 if exists(select 1 from private.burst_cards c join private.burst_excerpts e on e.id=c.excerpt_id where c.user_id=u and c.state='upcoming' and c.presented_at is null and e.last_seen_at is not null) then raise exception 'Unseen preview marked as seen';end if;
 if exists(select 1 from private.burst_cards c where c.user_id=u and c.state='upcoming' and c.note_id in(select note_id from private.burst_tray where user_id=u and cleared_at is null)) then raise exception 'Saved source remains upcoming';end if;
end $$;
-- A new note can adapt the tail without replacing the next visible card.
insert into public.notes(user_id,title,content) values(current_setting('test.burst_preview_owner')::uuid,'New material','I observed a different curve in the river this morning.');
set local role authenticated;
do $$declare s jsonb;begin
 s=public.bursts_state();
 if s->'card'->>'id'<>current_setting('test.burst_preview_first') or s->'upcoming'->0->>'note_id'<>current_setting('test.burst_preview_next') then raise exception 'New material interrupted visible stack';end if;
end $$;
reset role;
update public.notes set content='The replacement is about an entirely different painting.' where id=current_setting('test.burst_preview_next')::uuid;
set local role authenticated;
do $$declare s jsonb;begin
 s=public.bursts_state();
 if exists(select 1 from jsonb_array_elements(s->'upcoming') x where x->>'note_id'=current_setting('test.burst_preview_next') and x->>'quote' like 'I noticed%') then raise exception 'Edited source leaked stale preview';end if;
 perform set_config('test.burst_preview_delete',s->'upcoming'->0->>'note_id',true);
end $$;
reset role;
delete from public.notes where id=current_setting('test.burst_preview_delete')::uuid;
set local role authenticated;
do $$declare s jsonb;begin
 s=public.bursts_state();
 if exists(select 1 from jsonb_array_elements(s->'upcoming') x where x->>'note_id'=current_setting('test.burst_preview_delete')) then raise exception 'Deleted source preview remains';end if;
end $$;
reset role;
set constraints all immediate;
rollback;
