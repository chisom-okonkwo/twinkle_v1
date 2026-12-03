-- Synthetic 500-note / 1,000-passage exact pgvector scan. No provider requests.
begin;
select set_config('test.owner',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.owner')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.owner')::uuid,true) on conflict(user_id) do update set enabled=true;
insert into public.twin_preferences(user_id,enabled,history_enabled) values(current_setting('test.owner')::uuid,true,true);
insert into public.notes(user_id,title,content) select current_setting('test.owner')::uuid,'Synthetic note '||i,'Gardening experiment '||i||': plant tomatoes in well-drained soil. '||case when i=321 then 'Equatorial telescope mount for the lunar project.' else 'Watch the seedlings over several weeks.' end from generate_series(1,500)i;
-- Deliberately equal vectors isolate bounded-query performance rather than pretend to test semantic accuracy.
update private.semantic_passages set embedding=array_prepend(1::real,array_fill(0::real,array[1535]))::extensions.vector(1536),status='ready' where user_id=current_setting('test.owner')::uuid;
set local role service_role;
do $$declare started timestamptz=clock_timestamp();r jsonb;begin
 r=public.twin_retrieve(current_setting('test.owner')::uuid,'equatorial telescope',array_prepend(1::real,array_fill(0::real,array[1535]))::extensions.vector(1536)::text);
 if jsonb_array_length(r->'passages')>24 or (r->>'eligible_notes')::integer<>500 or r->'passages'->0->>'title'<>'Synthetic note 321' then raise exception 'Bounded hybrid rank / count failure: first %, eligible %, passages %',r->'passages'->0->>'title',r->>'eligible_notes',jsonb_array_length(r->'passages');end if;
 perform set_config('test.elapsed_ms',(extract(epoch from clock_timestamp()-started)*1000)::text,true);
end $$;
reset role;
select round(current_setting('test.elapsed_ms')::numeric,1) as hybrid_500_note_latency_ms;
rollback;
