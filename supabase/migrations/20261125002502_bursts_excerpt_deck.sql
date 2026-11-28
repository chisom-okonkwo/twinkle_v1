-- Bursts: literal excerpts, durable account unlock, rounds, tray and decisions.
-- No provider calls, no historical revision archive, no Home-table writes.
create table private.burst_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 unlocked_at timestamptz, round_id uuid not null default gen_random_uuid(),
 current_card_id uuid, segment_end integer not null default 10,
 revision bigint not null default 0, presented_total integer not null default 0, last_active_at timestamptz,
 closed boolean not null default false,last_action_id uuid,planned_at timestamptz
);
-- Owner-only invalidation signal; contains no notes or excerpts.
create table public.burst_signals(user_id uuid primary key references auth.users(id) on delete cascade,revision bigint not null default 0,current_card_id uuid,updated_at timestamptz not null default now());
alter table public.burst_signals enable row level security;
revoke all on public.burst_signals from public,anon,authenticated;
grant select on public.burst_signals to authenticated;
grant all on public.burst_signals to service_role;
create policy burst_signal_owner on public.burst_signals for select to authenticated using((select auth.uid())=user_id);
create function private.burst_emit(owner_id uuid,invalidated_note uuid default null) returns void language plpgsql security definer set search_path='' as $$
begin
 insert into public.burst_signals(user_id,revision,current_card_id) values(owner_id,1,
 (select c.id from private.burst_accounts a join private.burst_cards c on c.id=a.current_card_id and c.user_id=a.user_id join private.burst_excerpts e on e.id=c.excerpt_id and e.user_id=c.user_id
 where a.user_id=owner_id and c.state='current' and e.status='ready' and c.note_id is distinct from invalidated_note
 and not exists(select 1 from private.burst_tray t where t.user_id=owner_id and t.note_id=c.note_id and t.cleared_at is null)
 and not exists(select 1 from private.burst_hidden h where h.user_id=owner_id and h.note_id=c.note_id)))
 on conflict(user_id) do update set revision=burst_signals.revision+1,current_card_id=excluded.current_card_id,updated_at=now();
end $$;
create function private.burst_signal_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.revision=old.revision then return null;end if;
 perform private.burst_emit(new.user_id);return null;
end $$;
create constraint trigger burst_account_signal after insert or update on private.burst_accounts deferrable initially deferred for each row execute function private.burst_signal_changed();
do $$begin if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='burst_signals') then alter publication supabase_realtime add table public.burst_signals;end if;end $$;
create table private.burst_work (
 note_id uuid primary key,user_id uuid not null,source_hash text not null,
 status text not null default 'pending' check(status in('pending','ready','unreadable')),
 touched_at timestamptz not null default now(),prepared_at timestamptz,
 foreign key(note_id,user_id) references public.notes(id,user_id) on delete cascade
);
create index burst_work_due on private.burst_work(user_id,touched_at) where status='pending';
create table private.burst_excerpts (
 id uuid primary key default gen_random_uuid(),user_id uuid not null,note_id uuid not null,
 thought_key text not null,quote text,short_quote text,source_hash text not null,
 source_version timestamptz not null,ordinal integer not null,
 status text not null check(status in('ready','changed')),
 passed_at timestamptz,cleared_at timestamptz,last_seen_at timestamptz,
 unique(note_id,thought_key),unique(id,note_id,user_id),
 foreign key(note_id,user_id) references public.notes(id,user_id) on delete cascade,
 check(status<>'ready' or quote is not null),check(char_length(quote)<=1200)
);
create index burst_excerpt_owner on private.burst_excerpts(user_id,note_id,status);
create table private.burst_hidden (
 user_id uuid not null,note_id uuid not null,hidden_at timestamptz not null default now(),
 primary key(user_id,note_id),foreign key(note_id,user_id) references public.notes(id,user_id) on delete cascade
);
create table private.burst_tray (
 id uuid primary key default gen_random_uuid(),user_id uuid not null,note_id uuid not null,excerpt_id uuid not null,
 saved_at timestamptz not null default now(),cleared_at timestamptz,
 foreign key(excerpt_id,note_id,user_id) references private.burst_excerpts(id,note_id,user_id) on delete cascade,
 foreign key(note_id,user_id) references public.notes(id,user_id) on delete cascade
);
create unique index burst_tray_active_excerpt on private.burst_tray(user_id,excerpt_id) where cleared_at is null;
create index burst_tray_source_hold on private.burst_tray(user_id,note_id) where cleared_at is null;
create index burst_tray_excerpt_fk on private.burst_tray(excerpt_id,note_id,user_id);
create index burst_tray_note_fk on private.burst_tray(note_id,user_id);
create table private.burst_cards (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references private.burst_accounts(user_id) on delete cascade,
 round_id uuid not null,note_id uuid not null,excerpt_id uuid not null,sequence integer not null,
 state text not null default 'upcoming' check(state in('upcoming','current','done','invalid')),
 presented_at timestamptz,unique(user_id,round_id,note_id),unique(user_id,round_id,sequence),unique(id,user_id),
 foreign key(excerpt_id,note_id,user_id) references private.burst_excerpts(id,note_id,user_id) on delete cascade,
 foreign key(note_id,user_id) references public.notes(id,user_id) on delete cascade
);
create index burst_card_excerpt_fk on private.burst_cards(excerpt_id,note_id,user_id);
create index burst_card_note_fk on private.burst_cards(note_id,user_id);
create index burst_card_round on private.burst_cards(user_id,round_id,state,sequence);
alter table private.burst_accounts add foreign key(current_card_id,user_id) references private.burst_cards(id,user_id) on delete set null(current_card_id);
create index burst_account_current_fk on private.burst_accounts(current_card_id,user_id);
create table private.burst_actions (
 user_id uuid not null references auth.users(id) on delete cascade,id uuid not null,
 kind text not null check(kind in('pass','save','forget','clear','restore','continue','finish','undo')),
 target_id uuid,round_id uuid not null,card_id uuid,excerpt_id uuid,note_id uuid,
 acted_at timestamptz not null default now(),undo_until timestamptz not null default now()+interval '12 seconds',undone_at timestamptz,
 previous jsonb not null default '{}',primary key(user_id,id),
 foreign key(note_id,user_id) references public.notes(id,user_id) on delete cascade
);
create index burst_actions_note_fk on private.burst_actions(note_id,user_id);
-- Client access is exclusively through owner-derived RPCs. RLS is also deny-all.
do $$declare t text;begin foreach t in array array['burst_accounts','burst_work','burst_excerpts','burst_hidden','burst_tray','burst_cards','burst_actions'] loop
 execute format('alter table private.%I enable row level security',t);
 execute format('revoke all on private.%I from public,anon,authenticated',t);
 execute format('grant all on private.%I to service_role',t);
end loop;end $$;

create function private.burst_hash(body text) returns text language sql immutable security invoker set search_path='' as $$
 select encode(extensions.digest(coalesce(body,''),'sha256'),'hex')
$$;
create function private.burst_readable_notes(owner_id uuid) returns setof public.notes language sql stable security invoker set search_path='' as $$
 select n.* from public.notes n
 left join public.note_contexts c on c.note_id=n.id and c.user_id=n.user_id
 left join public.note_sources s on s.note_id=n.id and s.user_id=n.user_id
 where n.user_id=owner_id and btrim(n.content)<>'' and n.content ~ '[[:alnum:]]'
 and not private.semantic_sensitive(concat_ws(' ',n.title,n.content,c.user_context,c.answer,s.name,s.url,s.description))
 and not exists(select 1 from public.flashback_exclusions x where x.note_id=n.id and x.user_id=owner_id)
 and not exists(select 1 from private.burst_hidden x where x.note_id=n.id and x.user_id=owner_id)
$$;
create function private.burst_unlock(owner_id uuid) returns integer language plpgsql security invoker set search_path='' as $$
declare total integer;begin
 insert into private.burst_accounts(user_id) values(owner_id) on conflict do nothing;
 select count(*) into total from private.burst_readable_notes(owner_id);
 if total>=50 then update private.burst_accounts set unlocked_at=coalesce(unlocked_at,now()) where user_id=owner_id;end if;
 return total;
end $$;

-- Select disjoint literal paragraphs. Long unqualified paragraphs may supply
-- their first complete sentence. Never splice fragments or detach reported/
-- conditional/negated passages from their qualifying paragraph.
create function private.burst_passages(body text) returns table(quote text,short_quote text,ordinal integer)
language plpgsql immutable security invoker set search_path='' as $$
declare blocks text[];p text;first_sentence text;words integer;i integer;used text[]='{}';key text;intro text;joined text;start_at integer;end_at integer;
begin
 blocks=regexp_split_to_array(body,E'\n[\t \r]*\n');
 intro=btrim(blocks[1],E' \t\r\n');
 if cardinality(blocks)>1 and (intro ~ ':$' or (cardinality(regexp_split_to_array(intro,'[[:space:]]+'))<=12 and intro ~* '\m(said|told|asked|quote|fiction|dream|according|excerpt|conversation)\M')) then
  start_at=strpos(body,intro);end_at=start_at+char_length(intro)+strpos(substr(body,start_at+char_length(intro)),btrim(blocks[2],E' \t\r\n'))-2+char_length(btrim(blocks[2],E' \t\r\n'));
  joined=substr(body,start_at,end_at-start_at+1);
  if cardinality(regexp_split_to_array(joined,'[[:space:]]+'))<=55 and char_length(joined)<=1200 then quote=joined;short_quote=null;ordinal=1;return next;end if;
  return;
 end if;
 for i in 1..least(coalesce(cardinality(blocks),0),64) loop
  if i>1 and intro ~* '\m(said|told|asked|according|fiction|quote|excerpt)\M' then exit;end if;
  p=btrim(blocks[i],E' \t\r\n');if p='' or p !~ '[[:alnum:]]' then continue;end if;
  if p ~ '^(\s*```|\s*<[^>]+>|\s*!\[)' then continue;end if;
  words=cardinality(regexp_split_to_array(p,'[[:space:]]+'));
  first_sentence=(regexp_split_to_array(p,'(?<=[.!?])[[:space:]]+'))[1];
  if words>55 or char_length(p)>1200 then
   if p ~* '\m(if|unless|said|told|asked|according|quote|fiction|dream|not|never|might|maybe|could|would|should|hypothetical|imagined|pretend)\M|n[''’]t\M' then continue;end if;
   if first_sentence=p or first_sentence !~ '[.!?]$' or cardinality(regexp_split_to_array(first_sentence,'[[:space:]]+')) not between 3 and 55 then continue;end if;
   p=first_sentence;
  end if;
  if char_length(p)>1200 or p ~* '^(it|this|that|they|he|she|these|those|because|and|but|so)[[:space:],:]' then continue;end if;
  key=lower(regexp_replace(p,'[[:space:]]+',' ','g'));
  if key=any(used) then continue;end if;
  if exists(select 1 from unnest(used) old_text where (old_text ~* '\m(not|never)\M|n[''’]t\M')=(key ~* '\m(not|never)\M|n[''’]t\M')
   and (select count(*)::numeric from (select distinct word from regexp_split_to_table(old_text,'[^[:alnum:]]+') word intersect select distinct word from regexp_split_to_table(key,'[^[:alnum:]]+') word)common)
    / greatest(1,(select count(distinct word) from regexp_split_to_table(old_text,'[^[:alnum:]]+') word),(select count(distinct word) from regexp_split_to_table(key,'[^[:alnum:]]+') word))>=0.85) then continue;end if;
  used=array_append(used,key);quote=p;short_quote=null;ordinal=i;
  -- Shortening is a display variant of the SAME thought identity/cooldown.
  if first_sentence<>p and strpos(p,first_sentence)=1 and first_sentence ~ '[.!?]$'
   and cardinality(regexp_split_to_array(first_sentence,'[[:space:]]+')) between 3 and 30
   and p !~* '\m(if|unless|said|told|asked|according|quote|fiction|dream|not|never|might|maybe|could|would|should|hypothetical|imagined|pretend)\M|n[''’]t\M'
  then short_quote=first_sentence;end if;
  return next;exit when cardinality(used)>=3;
 end loop;
end $$;

create function private.burst_prepare(owner_id uuid,max_notes integer default 12) returns integer language plpgsql security invoker set search_path='' as $$
declare n public.notes;w record;p record;hash text;counted integer=0;
begin
 if max_notes not between 1 and 16 then raise invalid_parameter_value;end if;
 for w in with eligible as materialized(select * from private.burst_readable_notes(owner_id))
 select b.note_id,to_jsonb(e) note from private.burst_work b left join eligible e on e.id=b.note_id
 where b.user_id=owner_id and b.status='pending' order by (e.id is not null) desc,b.touched_at desc,b.note_id limit max_notes for update of b skip locked
 loop
  n=jsonb_populate_record(null::public.notes,w.note);
  if n.id is not null then
   begin perform 1 from public.notes where id=n.id and user_id=owner_id for key share nowait;
   exception when lock_not_available then continue;end;
  end if;
  update private.burst_excerpts set quote=null,short_quote=null,status='changed' where user_id=owner_id and note_id=w.note_id;
  if n.id is not null then
   hash=private.burst_hash(n.content);
   for p in select * from private.burst_passages(n.content) loop
    insert into private.burst_excerpts(user_id,note_id,thought_key,quote,short_quote,source_hash,source_version,ordinal,status)
    values(owner_id,n.id,private.burst_hash(lower(regexp_replace(p.quote,'[[:space:]]+',' ','g'))),p.quote,p.short_quote,hash,n.updated_at,p.ordinal,'ready')
    on conflict(note_id,thought_key) do update set quote=excluded.quote,short_quote=excluded.short_quote,source_hash=excluded.source_hash,source_version=excluded.source_version,ordinal=excluded.ordinal,status='ready';
   end loop;
  end if;
  update private.burst_work set status=case when exists(select 1 from private.burst_excerpts where note_id=w.note_id and user_id=owner_id and status='ready') then 'ready' else 'unreadable' end,prepared_at=now() where note_id=w.note_id and user_id=owner_id;
  counted=counted+1;
 end loop;return counted;
end $$;
create function public.prepare_bursts_backlog() returns integer language plpgsql security invoker set search_path='' as $$
declare u uuid;total integer=0;processed integer;begin
 for u in select user_id from private.burst_work where status='pending' group by user_id order by min(touched_at) limit 4 loop
  if pg_try_advisory_xact_lock(hashtextextended(u::text,7351)) then
   processed=private.burst_prepare(u,16);total=total+processed;if processed>0 then perform private.burst_emit(u);end if;end if;
 end loop;return total;
end $$;

create function private.burst_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid;target uuid;body text;begin
 if tg_table_name='notes' then owner_id=new.user_id;target=new.id;body=new.content;
 else owner_id=case when tg_op='DELETE' then old.user_id else new.user_id end;target=case when tg_op='DELETE' then old.note_id else new.note_id end;select content into body from public.notes where id=target and user_id=owner_id;end if;
 if body is null then return null;end if;
 insert into private.burst_work(note_id,user_id,source_hash) values(target,owner_id,private.burst_hash(body))
 on conflict(note_id) do update set source_hash=excluded.source_hash,status='pending',touched_at=now();
 -- Readers always check the current body hash and privacy rules. Preparation
 -- scrubs invalid cached text; source writes never wait on a deck/account lock.
 if not exists(select 1 from private.burst_accounts where user_id=owner_id and unlocked_at is not null) then perform private.burst_unlock(owner_id);end if;
 return null;
end $$;
-- Source signals run at commit, after FK cascades. They must not take the
-- signal-row lock before a deletion waits for an in-flight deck action.
create function private.burst_source_signal() returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid;target uuid;begin
 if tg_table_name='notes' then
  if tg_op='UPDATE' and (new.content,new.title,new.created_at,new.import_metadata) is not distinct from (old.content,old.title,old.created_at,old.import_metadata) then return null;end if;
  owner_id=case when tg_op='DELETE' then old.user_id else new.user_id end;
  target=case when tg_op='DELETE' then old.id else new.id end;
 else
  if tg_table_name='note_contexts' and tg_op='UPDATE' and (new.user_context,new.answer) is not distinct from (old.user_context,old.answer) then return null;end if;
  owner_id=case when tg_op='DELETE' then old.user_id else new.user_id end;
  target=case when tg_op='DELETE' then old.note_id else new.note_id end;
 end if;
 if exists(select 1 from auth.users where id=owner_id) then perform private.burst_emit(owner_id,target);end if;
 return null;
end $$;
create constraint trigger burst_source_signal after insert or update or delete on public.notes deferrable initially deferred for each row execute function private.burst_source_signal();
create constraint trigger burst_context_signal after insert or update or delete on public.note_contexts deferrable initially deferred for each row execute function private.burst_source_signal();
create constraint trigger burst_attribution_signal after insert or update or delete on public.note_sources deferrable initially deferred for each row execute function private.burst_source_signal();
create constraint trigger burst_exclusion_signal after insert or update or delete on public.flashback_exclusions deferrable initially deferred for each row execute function private.burst_source_signal();
create trigger burst_note_changed after insert or update of content,title,created_at,import_metadata on public.notes for each row execute function private.burst_changed();
create trigger burst_context_changed after update of user_context,answer on public.note_contexts for each row execute function private.burst_changed();
create trigger burst_source_changed after insert or update or delete on public.note_sources for each row execute function private.burst_changed();
create trigger burst_shared_exclusion_changed after insert or delete on public.flashback_exclusions for each row execute function private.burst_changed();
insert into private.burst_work(note_id,user_id,source_hash) select id,user_id,private.burst_hash(content) from public.notes;
insert into private.burst_accounts(user_id) select distinct user_id from public.notes on conflict do nothing;
do $$declare u uuid;begin for u in select user_id from private.burst_accounts loop perform private.burst_unlock(u);end loop;end $$;

create function private.burst_excerpt_valid(excerpt uuid,owner_id uuid,deck boolean default true) returns boolean language plpgsql stable security invoker set search_path='' as $$
declare valid boolean;begin
 -- Validate the one source by primary key. Do not expand the whole eligible
 -- collection for every reserved card (that produces quadratic query plans).
 select e.status='ready' and e.quote is not null and e.source_hash=private.burst_hash(n.content) and strpos(n.content,e.quote)>0
 and not private.semantic_sensitive(concat_ws(' ',n.title,n.content,c.user_context,c.answer,s.name,s.url,s.description))
 and (not deck or (
  not exists(select 1 from public.flashback_exclusions x where x.note_id=n.id and x.user_id=owner_id)
  and not exists(select 1 from private.burst_hidden x where x.note_id=n.id and x.user_id=owner_id)
  and not exists(select 1 from private.burst_tray t where t.user_id=owner_id and t.note_id=n.id and t.cleared_at is null)
  and (e.passed_at is null or e.passed_at+interval '7 days'<=now()) and (e.cleared_at is null or e.cleared_at+interval '30 days'<=now()))) into valid
 from private.burst_excerpts e join public.notes n on n.id=e.note_id and n.user_id=e.user_id
 left join public.note_contexts c on c.note_id=n.id and c.user_id=n.user_id
 left join public.note_sources s on s.note_id=n.id and s.user_id=n.user_id
 where e.id=excerpt and e.user_id=owner_id;
 return coalesce(valid,false);
end $$;

-- Heuristic ordering, never a probability: fresh thoughts first, recent-source
-- repetition penalty, then alternating recent semantic links / older / varied.
create function private.burst_pick(owner_id uuid,round uuid,slot integer) returns uuid language plpgsql stable security invoker set search_path='' as $$
declare result uuid;begin
 with eligible as materialized(select * from private.burst_readable_notes(owner_id)),
 recent as materialized(select n.id from eligible n where private.semantic_captured_at(n) between now()-interval '14 days' and now()
 or n.updated_at>coalesce((n.import_metadata->>'imported_at')::timestamptz,n.created_at)+interval '1 second' and n.updated_at between now()-interval '14 days' and now() order by n.updated_at desc limit 12),
 links as materialized(
 select case when r.note_a in(select id from recent) then r.note_b else r.note_a end note_id,max(r.similarity) similarity
 from private.semantic_relations r join private.note_embeddings a on a.note_id=r.note_a and a.user_id=r.user_id and a.input_hash=r.hash_a and a.status='ready' and a.model=r.model and a.input_version=r.input_version
 join private.note_embeddings b on b.note_id=r.note_b and b.user_id=r.user_id and b.input_hash=r.hash_b and b.status='ready' and b.model=r.model and b.input_version=r.input_version
 where r.user_id=owner_id and exists(select 1 from public.context_preferences where user_id=owner_id and enabled)
 and (r.note_a in(select id from recent) or r.note_b in(select id from recent)) group by 1 order by max(r.similarity) desc limit 240),
 pool as materialized(
 select e.id,e.note_id,e.last_seen_at,e.ordinal,private.semantic_captured_at(n) captured,
 (select max(x.last_seen_at) from private.burst_excerpts x where x.user_id=owner_id and x.note_id=e.note_id) source_seen,
 coalesce(l.similarity,0) relevance,row_number() over(partition by e.note_id order by (e.last_seen_at is not null),e.last_seen_at nulls first,e.ordinal,e.id) within_note
 from private.burst_excerpts e join eligible n on n.id=e.note_id left join links l on l.note_id=e.note_id
 where e.user_id=owner_id and e.status='ready' and e.source_hash=private.burst_hash(n.content)
 and (e.passed_at is null or e.passed_at+interval '7 days'<=now()) and (e.cleared_at is null or e.cleared_at+interval '30 days'<=now())
 and not exists(select 1 from private.burst_tray t where t.user_id=owner_id and t.note_id=e.note_id and t.cleared_at is null)
 and not exists(select 1 from private.burst_cards c where c.user_id=owner_id and c.round_id=round and c.note_id=e.note_id))
 select p.id into result from pool p where within_note=1 order by
 (p.last_seen_at is not null),(p.source_seen>now()-interval '7 days') nulls first,
 case when mod(slot,3)=0 then p.relevance end desc nulls last,
 case when mod(slot,3)=1 then p.captured end asc nulls last,
 md5(round::text||p.note_id::text),p.id limit 1;
 return result;
end $$;

create function private.burst_card_json(target uuid,owner_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',c.id,'note_id',n.id,'excerpt_id',e.id,'quote',e.quote,'short_quote',e.short_quote,'title',coalesce(nullif(n.title,''),'Untitled thought'),
 'captured_at',private.semantic_captured_at(n),'source',coalesce(nullif(s.name,''),case when n.import_metadata is not null then n.import_metadata->>'filename' end),
 'media',case when exists(select 1 from public.note_attachments x join public.note_captures m on m.id=x.capture_id and m.user_id=x.user_id where x.note_id=n.id and x.user_id=owner_id and m.kind='image') then 'photo'
 when exists(select 1 from public.note_attachments x join public.note_captures m on m.id=x.capture_id and m.user_id=x.user_id where x.note_id=n.id and x.user_id=owner_id and m.kind='audio') then 'audio' end)
 from private.burst_cards c join private.burst_excerpts e on e.id=c.excerpt_id and e.user_id=c.user_id join public.notes n on n.id=c.note_id and n.user_id=c.user_id
 left join public.note_sources s on s.note_id=n.id and s.user_id=n.user_id where c.id=target and c.user_id=owner_id and private.burst_excerpt_valid(e.id,owner_id)
$$;

create function private.burst_snapshot(owner_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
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

create function private.bursts_state(command text,action_id uuid,target_id uuid,expected_revision bigint) returns jsonb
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
  select * into t from private.burst_tray where id=target_id and user_id=owner_id for update;
  if t.id is null then raise no_data_found;end if;
  if t.cleared_at is not null then return jsonb_build_object('updated',true,'already_done',true);end if;
  select * into e from private.burst_excerpts where id=t.excerpt_id and user_id=owner_id;
  prior=jsonb_build_object('tray_id',t.id,'cleared_at',e.cleared_at);
  update private.burst_tray set cleared_at=stamp where id=t.id;
  update private.burst_excerpts set cleared_at=stamp where id=t.excerpt_id;
 elsif command='restore' then
  if not exists(select 1 from public.notes where id=target_id and user_id=owner_id) then raise no_data_found;end if;
  delete from private.burst_hidden where user_id=owner_id and note_id=target_id;
  insert into private.burst_work(note_id,user_id,source_hash) select id,user_id,private.burst_hash(content) from public.notes where id=target_id and user_id=owner_id
  on conflict(note_id) do update set status='pending',touched_at=now();
 elsif command='continue' then
  if exists(select 1 from private.burst_cards where id=a.current_card_id and user_id=owner_id and state='current') or a.presented_total<a.segment_end then return private.burst_snapshot(owner_id);end if;
  update private.burst_accounts set segment_end=segment_end+10 where user_id=owner_id;
 elsif command='finish' then
  update private.burst_accounts set closed=true,current_card_id=null where user_id=owner_id;
 elsif command='undo' then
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
create function public.bursts_state(command text default 'read',action_id uuid default null,target_id uuid default null,expected_revision bigint default null) returns jsonb language sql security invoker set search_path='' as $$
 select private.bursts_state(command,action_id,target_id,expected_revision)
$$;

create function private.burst_saved(hidden boolean,offset_count integer) returns jsonb language plpgsql security definer set search_path='' set statement_timeout='10s' as $$
declare owner_id uuid=auth.uid();items jsonb;total integer;begin
 if owner_id is null then raise insufficient_privilege;end if;
 if offset_count not between 0 and 100000 then raise invalid_parameter_value;end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text,7351));
 perform private.burst_prepare(owner_id,12);
 update private.burst_accounts set last_active_at=now() where user_id=owner_id;
 if hidden then
  select count(*) into total from private.burst_hidden where user_id=owner_id;
  select coalesce(jsonb_agg(jsonb_build_object('id',x.note_id,'note_id',x.note_id,'title',coalesce(nullif(n.title,''),'Untitled thought'),'hidden_at',x.hidden_at) order by x.hidden_at desc,x.note_id),'[]') into items
  from(select * from private.burst_hidden where user_id=owner_id order by hidden_at desc,note_id offset offset_count limit 20)x join public.notes n on n.id=x.note_id and n.user_id=owner_id;
 else
  select count(*) into total from private.burst_tray where user_id=owner_id and cleared_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'note_id',x.note_id,'excerpt_id',x.excerpt_id,'title',coalesce(nullif(n.title,''),'Untitled thought'),'saved_at',x.saved_at,'captured_at',private.semantic_captured_at(n),
  'source_changed',not private.burst_excerpt_valid(x.excerpt_id,owner_id,false),'quote',case when private.burst_excerpt_valid(x.excerpt_id,owner_id,false) then e.quote end) order by x.saved_at desc,x.id),'[]') into items
  from(select * from private.burst_tray where user_id=owner_id and cleared_at is null order by saved_at desc,id offset offset_count limit 20)x
  join public.notes n on n.id=x.note_id and n.user_id=owner_id join private.burst_excerpts e on e.id=x.excerpt_id and e.user_id=owner_id;
 end if;
 return jsonb_build_object('items',items,'total',total);
end $$;
create function public.read_bursts_tray(page_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$select private.burst_saved(false,page_offset)$$;
create function public.read_bursts_hidden(page_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$select private.burst_saved(true,page_offset)$$;

-- Reuse the existing minute Cron. Deterministic preparation is isolated so its
-- failure cannot prevent Home/theme scheduling, and never dispatches AI work.
create or replace function private.run_semantic_schedule() returns void language plpgsql security definer set search_path='' as $$
declare endpoint text;credential text;
begin
 begin perform public.prepare_bursts_backlog();exception when others then null;end;
 if not exists(select 1 from private.semantic_scopes where needs_work and available_at<=now()) and jsonb_array_length(public.home_discovery_backlog())=0 then return;end if;
 select project_url into endpoint from private.recall_config where id;if endpoint is null then return;end if;
 select decrypted_secret into credential from vault.decrypted_secrets where name='twinkle_semantic_worker';
 perform net.http_post(url:=endpoint||'/functions/v1/semantic-worker',headers:=jsonb_build_object('Content-Type','application/json','x-semantic-secret',credential),body:='{}',timeout_milliseconds:=10000);
exception when others then null;
end $$;

do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('private','public') and (p.proname like 'burst\_%' escape '\' or p.proname in('bursts_state','read_bursts_tray','read_bursts_hidden','prepare_bursts_backlog')) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
grant execute on function private.bursts_state(text,uuid,uuid,bigint),public.bursts_state(text,uuid,uuid,bigint),private.burst_saved(boolean,integer),public.read_bursts_tray(integer),public.read_bursts_hidden(integer) to authenticated;
notify pgrst,'reload schema';
