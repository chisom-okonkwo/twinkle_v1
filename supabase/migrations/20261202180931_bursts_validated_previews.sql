-- Expose only two owner-validated reservations, without presenting them.
-- Existing RPC, privacy filters, action UUIDs and optimistic revision checks remain.
create or replace function private.burst_snapshot(owner_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare a private.burst_accounts;c private.burst_cards;total integer;counted integer;pending integer;chosen uuid;target_note uuid;next_sequence integer;response_status text;needed integer;prepared integer;replan boolean;card_json jsonb;previews jsonb='[]';preview private.burst_cards;preview_json jsonb;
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
 -- Keep the two exposed reservations stable during an active session. New
 -- material can adapt the tail; long returns reassess all unseen reservations.
 if replan then delete from private.burst_cards x where x.user_id=owner_id and x.round_id=a.round_id and x.state='upcoming' and x.presented_at is null
 and (a.last_active_at<now()-interval '24 hours' or x.id not in(
 select h.id from private.burst_cards h where h.user_id=owner_id and h.round_id=a.round_id and h.state='upcoming' order by h.sequence limit 2));end if;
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
 -- Previewing is not presenting: never advance round counts or last_seen_at.
 if response_status='ready' then
  for preview in select * from private.burst_cards x where x.user_id=owner_id and x.round_id=a.round_id and x.state='upcoming'
   and private.burst_excerpt_valid(x.excerpt_id,owner_id) order by x.sequence limit least(2,greatest(0,a.segment_end-counted)) loop
   exit when not private.burst_source_available(preview.note_id,owner_id);
   preview_json=private.burst_card_json(preview.id,owner_id);
   exit when preview_json is null;
   previews=previews||jsonb_build_array(preview_json);
  end loop;
 end if;
 update private.burst_accounts set last_active_at=now(),planned_at=now() where user_id=owner_id;
 return jsonb_build_object('status',response_status,'eligible_count',total,'threshold',50,'unlocked_at',a.unlocked_at,'round_id',a.round_id,'revision',a.revision,
 'position',case when counted=0 then 0 else mod(counted-1,10)+1 end,'card',card_json,'upcoming',previews,
 'tray_count',(select count(*) from private.burst_tray where user_id=owner_id and cleared_at is null),'pending',pending);
end $$;
