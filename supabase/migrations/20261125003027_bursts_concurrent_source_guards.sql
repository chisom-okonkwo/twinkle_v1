-- Lock sources before mutating derived records. NOWAIT lets a concurrent
-- deletion finish instead of creating account/excerpt/FK lock cycles.
create or replace function private.burst_source_available(note uuid,owner_id uuid) returns boolean language plpgsql volatile security invoker set search_path='' as $$
begin
 perform 1 from public.notes where id=note and user_id=owner_id for key share nowait;
 return found;
exception when lock_not_available then return false;
end $$;
revoke all on function private.burst_source_available(uuid,uuid) from public,anon,authenticated;
grant execute on function private.burst_source_available(uuid,uuid) to service_role;
create or replace function private.burst_snapshot(owner_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare a private.burst_accounts;c private.burst_cards;total integer;counted integer;pending integer;chosen uuid;target_note uuid;next_sequence integer;response_status text;needed integer;prepared integer;replan boolean;card_json jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text,7351));
 total=private.burst_unlock(owner_id);select * into a from private.burst_accounts where user_id=owner_id for update;
 if a.unlocked_at is null then return jsonb_build_object('status','locked','eligible_count',total,'threshold',50,'card',null,'revision',a.revision,'position',0,'round_id',a.round_id,'tray_count',0);end if;
 prepared=private.burst_prepare(owner_id,12);
 if a.closed then
  update private.burst_accounts set planned_at=null,round_id=gen_random_uuid(),current_card_id=null,segment_end=10,presented_total=0,closed=false,revision=revision+1 where user_id=owner_id returning * into a;
 end if;
 select * into c from private.burst_cards where id=a.current_card_id and user_id=owner_id;
 if c.id is not null and (c.state<>'current' or not private.burst_excerpt_valid(c.excerpt_id,owner_id)) then
  update private.burst_cards set state='invalid' where id=c.id;c=null;
  update private.burst_accounts set current_card_id=null,revision=revision+1 where user_id=owner_id returning * into a;
 end if;
 -- On a long return replace a valid current thought only if an unseen eligible
 -- source can take its place. No clock-based AI call or complete-deck rebuild.
 if c.id is not null and a.last_active_at<now()-interval '24 hours' then
  select x.excerpt_id into chosen from private.burst_cards x join private.burst_excerpts e on e.id=x.excerpt_id where x.user_id=owner_id and x.round_id=a.round_id and x.state='upcoming' and e.last_seen_at is null and private.burst_excerpt_valid(e.id,owner_id) order by x.sequence limit 1;
  chosen=coalesce(chosen,private.burst_pick(owner_id,a.round_id,0));
  if chosen is not null and (select last_seen_at is null from private.burst_excerpts where id=chosen) then
   update private.burst_cards set state='done' where id=c.id;c=null;
   update private.burst_accounts set current_card_id=null,revision=revision+1 where user_id=owner_id returning * into a;
  end if;
 end if;
 -- Only upcoming, never-presented reservations adapt. Undo/resume ordinals are retained.
 delete from private.burst_cards x where x.user_id=owner_id and x.round_id=a.round_id and x.state='upcoming' and x.presented_at is null and not private.burst_excerpt_valid(x.excerpt_id,owner_id);
 replan=a.planned_at is null or prepared>0 or a.last_active_at<now()-interval '24 hours'
 or exists(select 1 from public.burst_signals where user_id=owner_id and updated_at>a.planned_at)
 or exists(select 1 from private.burst_excerpts where user_id=owner_id and (passed_at+interval '7 days'>a.planned_at and passed_at+interval '7 days'<=now() or cleared_at+interval '30 days'>a.planned_at and cleared_at+interval '30 days'<=now()));
 if replan then delete from private.burst_cards where user_id=owner_id and round_id=a.round_id and state='upcoming' and presented_at is null;end if;
 counted=a.presented_total;
 needed=greatest(0,least(3,greatest(0,a.segment_end-counted))-(select count(*) from private.burst_cards where user_id=owner_id and round_id=a.round_id and state='upcoming'));
 for i in 1..needed loop
  chosen=private.burst_pick(owner_id,a.round_id,counted+i-1);exit when chosen is null;
  select note_id into target_note from private.burst_excerpts where id=chosen and user_id=owner_id;
  begin perform 1 from public.notes where id=target_note and user_id=owner_id for key share nowait;
  exception when lock_not_available then exit;end;
  select coalesce(max(sequence),0)+1 into next_sequence from private.burst_cards where user_id=owner_id and round_id=a.round_id;
  insert into private.burst_cards(user_id,round_id,note_id,excerpt_id,sequence) values(owner_id,a.round_id,target_note,chosen,next_sequence);
 end loop;
 if c.id is null then
  select * into c from private.burst_cards x where x.user_id=owner_id and x.round_id=a.round_id and x.state='upcoming' and private.burst_excerpt_valid(x.excerpt_id,owner_id) order by x.sequence limit 1;
  if c.id is not null and not private.burst_source_available(c.note_id,owner_id) then c=null;end if;
  if c.id is not null then
   update private.burst_cards set state='current',presented_at=coalesce(presented_at,now()) where id=c.id;
   update private.burst_excerpts set last_seen_at=now() where id=c.excerpt_id;
   update private.burst_accounts set current_card_id=c.id,revision=revision+1,presented_total=presented_total+case when c.presented_at is null then 1 else 0 end where user_id=owner_id returning * into a;
  end if;
 end if;
 counted=a.presented_total;
 select count(*) into pending from private.burst_work where user_id=owner_id and status='pending';
 response_status=case when c.id is not null then 'ready' when counted>=a.segment_end then 'paused' when pending>0 then 'preparing' else 'empty' end;
 card_json=case when c.id is not null then private.burst_card_json(c.id,owner_id) end;
 if c.id is not null and card_json is null then
  update private.burst_cards set state='invalid' where id=c.id;
  update private.burst_accounts set current_card_id=null,revision=revision+1 where user_id=owner_id returning * into a;
  response_status='preparing';
 end if;
 update private.burst_accounts set last_active_at=now(),planned_at=now() where user_id=owner_id;
 return jsonb_build_object('status',response_status,'eligible_count',total,'threshold',50,'unlocked_at',a.unlocked_at,'round_id',a.round_id,'revision',a.revision,
 'position',case when counted=0 then 0 else mod(counted-1,10)+1 end,'card',card_json,
 'tray_count',(select count(*) from private.burst_tray where user_id=owner_id and cleared_at is null),'pending',pending);
end $$;

create or replace function private.bursts_state(command text,action_id uuid,target_id uuid,expected_revision bigint) returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='12s' as $$
declare owner_id uuid=auth.uid();a private.burst_accounts;c private.burst_cards;e private.burst_excerpts;event private.burst_actions;t private.burst_tray;stamp timestamptz=now();prior jsonb='{}';response jsonb;feedback text;previous_action private.burst_actions;
begin
 if owner_id is null then raise insufficient_privilege;end if;
 if command not in('read','pass','save','forget','clear','restore','continue','finish','undo') then raise invalid_parameter_value;end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text,7351));
 perform private.burst_unlock(owner_id);select * into a from private.burst_accounts where user_id=owner_id for update;
 if command='read' then return private.burst_snapshot(owner_id);end if;
 if action_id is null then raise invalid_parameter_value;end if;
 select * into event from private.burst_actions where user_id=owner_id and id=action_id;
 if event.id is not null then
  if event.kind='finish' then return jsonb_build_object('finished',true,'replayed',true);end if;
  if event.kind in('clear','restore') or event.kind='undo' and exists(select 1 from private.burst_actions old where old.user_id=owner_id and old.id=event.target_id and old.kind='clear') then return jsonb_build_object('updated',true,'action_id',event.id,'replayed',true);end if;
  return private.burst_snapshot(owner_id)||jsonb_build_object('action_id',event.id,'undo_until',case when event.kind in('pass','save','forget','clear') and event.undone_at is null and a.last_action_id=event.id then event.undo_until end,'replayed',true);end if;
 if command in('pass','save','forget') then
  select * into c from private.burst_cards where id=target_id and user_id=owner_id and id=a.current_card_id and state='current';
  if c.id is null or expected_revision is distinct from a.revision or not private.burst_excerpt_valid(c.excerpt_id,owner_id) then return private.burst_snapshot(owner_id)||jsonb_build_object('conflict',true);end if;
  if not private.burst_source_available(c.note_id,owner_id) then return private.burst_snapshot(owner_id)||jsonb_build_object('conflict',true);end if;
  select * into e from private.burst_excerpts where id=c.excerpt_id and user_id=owner_id;
  prior=jsonb_build_object('passed_at',e.passed_at,'current_card_id',a.current_card_id);
  if command='pass' then update private.burst_excerpts set passed_at=stamp where id=e.id;
  elsif command='save' then
   if not exists(select 1 from private.burst_tray where user_id=owner_id and note_id=c.note_id and cleared_at is null) then
    insert into private.burst_tray(user_id,note_id,excerpt_id,saved_at) values(owner_id,c.note_id,c.excerpt_id,stamp) returning * into t;
   end if;
   prior=prior||jsonb_build_object('tray_id',t.id);
  else
   insert into private.burst_hidden(user_id,note_id,hidden_at) values(owner_id,c.note_id,stamp) on conflict do nothing;
  end if;
  update private.burst_cards set state='done' where id=c.id;
  update private.burst_accounts set current_card_id=null where user_id=owner_id;
 elsif command='clear' then
  select * into t from private.burst_tray where id=target_id and user_id=owner_id;
  if t.id is not null and not private.burst_source_available(t.note_id,owner_id) then raise lock_not_available;end if;
  select * into t from private.burst_tray where id=target_id and user_id=owner_id for update;
  if t.id is null then raise no_data_found;end if;
  if t.cleared_at is not null then return jsonb_build_object('updated',true,'already_done',true);end if;
  select * into e from private.burst_excerpts where id=t.excerpt_id and user_id=owner_id;
  prior=jsonb_build_object('tray_id',t.id,'cleared_at',e.cleared_at);
  update private.burst_tray set cleared_at=stamp where id=t.id;
  update private.burst_excerpts set cleared_at=stamp where id=t.excerpt_id;
 elsif command='restore' then
  if not private.burst_source_available(target_id,owner_id) then raise no_data_found;end if;
  delete from private.burst_hidden where user_id=owner_id and note_id=target_id;
  insert into private.burst_work(note_id,user_id,source_hash) select id,user_id,private.burst_hash(content) from public.notes where id=target_id and user_id=owner_id
  on conflict(note_id) do update set status='pending',touched_at=now();
 elsif command='continue' then
  if exists(select 1 from private.burst_cards where id=a.current_card_id and user_id=owner_id and state='current') or a.presented_total<a.segment_end then return private.burst_snapshot(owner_id);end if;
  update private.burst_accounts set segment_end=segment_end+10 where user_id=owner_id;
 elsif command='finish' then
  update private.burst_accounts set closed=true,current_card_id=null where user_id=owner_id;
 elsif command='undo' then
  select * into previous_action from private.burst_actions where user_id=owner_id and id=bursts_state.target_id;
  if previous_action.note_id is not null and not private.burst_source_available(previous_action.note_id,owner_id) then return private.burst_snapshot(owner_id)||jsonb_build_object('undo_expired',true);end if;
  select * into previous_action from private.burst_actions where user_id=owner_id and id=bursts_state.target_id for update;
  if previous_action.id is null or previous_action.id is distinct from a.last_action_id or previous_action.undone_at is not null or previous_action.undo_until<now()
   or previous_action.kind not in('pass','save','forget','clear') then return private.burst_snapshot(owner_id)||jsonb_build_object('undo_expired',true);end if;
  if previous_action.kind in('pass','save','forget') then
   select * into c from private.burst_cards where id=previous_action.card_id and user_id=owner_id;
   -- Undo cannot revive deleted/changed excerpts or override later decisions.
   if c.id is null then return private.burst_snapshot(owner_id)||jsonb_build_object('undo_expired',true);end if;
   if previous_action.kind='pass' then update private.burst_excerpts set passed_at=(previous_action.previous->>'passed_at')::timestamptz where id=c.excerpt_id and passed_at=previous_action.acted_at;
   elsif previous_action.kind='save' then delete from private.burst_tray where id=(previous_action.previous->>'tray_id')::uuid and user_id=owner_id and saved_at=previous_action.acted_at;
   else delete from private.burst_hidden where user_id=owner_id and note_id=c.note_id and hidden_at=previous_action.acted_at;end if;
   if private.burst_excerpt_valid(c.excerpt_id,owner_id) then
    update private.burst_cards set state='upcoming' where id=a.current_card_id and user_id=owner_id and state='current';
    update private.burst_cards set state='current' where id=c.id;
    update private.burst_accounts set current_card_id=c.id where user_id=owner_id;
   end if;
  else
   select * into t from private.burst_tray where id=(previous_action.previous->>'tray_id')::uuid and user_id=owner_id;
   if t.id is not null and t.cleared_at=previous_action.acted_at and not exists(select 1 from private.burst_tray where user_id=owner_id and excerpt_id=t.excerpt_id and cleared_at is null) then
    update private.burst_tray set cleared_at=null where id=t.id;
    update private.burst_excerpts set cleared_at=(previous_action.previous->>'cleared_at')::timestamptz where id=t.excerpt_id and cleared_at=previous_action.acted_at;
   end if;
  end if;
  update private.burst_actions set undone_at=now() where user_id=owner_id and id=previous_action.id;
 end if;
 insert into private.burst_actions(user_id,id,kind,target_id,round_id,card_id,excerpt_id,note_id,acted_at,previous)
 values(owner_id,action_id,command,target_id,a.round_id,c.id,coalesce(e.id,t.excerpt_id),coalesce(c.note_id,t.note_id,case when command='restore' then target_id end),stamp,prior);
 update private.burst_accounts set revision=revision+1,last_action_id=action_id where user_id=owner_id;
 if command='finish' then return jsonb_build_object('finished',true);end if;
 if command in('clear','restore') or command='undo' and previous_action.kind='clear' then return jsonb_build_object('updated',true,'action_id',action_id,'undo_until',case when command='clear' then stamp+interval '12 seconds' end);end if;
 response=private.burst_snapshot(owner_id);
 return response||jsonb_build_object('action_id',action_id,'undo_until',case when command in('pass','save','forget','clear') then stamp+interval '12 seconds' end);
end $$;

create or replace function private.burst_unlock(owner_id uuid) returns integer language plpgsql security invoker set search_path='' as $$
declare total integer;begin
 insert into private.burst_accounts(user_id) values(owner_id) on conflict do nothing;
 select count(*) into total from private.burst_readable_notes(owner_id);
 if total>=50 then update private.burst_accounts set unlocked_at=coalesce(unlocked_at,now()) where user_id=owner_id and unlocked_at is null;end if;
 return total;
end $$;
