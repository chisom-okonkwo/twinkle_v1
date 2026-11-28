// Emits SQL for an authenticated database operator, never a public/mobile API.
// No credentials are read or printed. Live evaluation is deliberately limited
// to eight synthetic pairs. Placeholder vectors isolate generation/verification
// quality; the 500-note rollback test covers actual retrieval/scheduling bounds.
import { readFileSync } from 'node:fs';
const fixture=JSON.parse(readFileSync(new URL('../tests/fixtures/home-discovery-evaluation.json',import.meta.url)));
const compact=process.argv[3]==='compact';
const cases=fixture.cases.filter(c=>c.older&&!['sensitive'].includes(c.key)&&(!compact||['documented-change','repeated-question','hypothetical-change','lexical-negative'].includes(c.key)));
const q=s=>"'"+s.replaceAll("'","''")+"'";
const marker='twinkle-home-discovery-v2';
const cohort=`select id from auth.users where raw_app_meta_data->>'synthetic_evaluation'=${q(marker)}`;
const mode=process.argv[2];
if(mode==='prepare-live') {
 console.log(`-- SYNTHETIC ONLY. Explicit opt-in for this disposable cohort.
begin;
do $$begin if exists(${cohort}) then raise exception 'Clean up the previous synthetic evaluation first';end if;end $$;
do $fixture$ declare u uuid;ids uuid[];fingerprints jsonb;begin
${cases.map(c=>`u=gen_random_uuid();
insert into auth.users(id,raw_app_meta_data) values(u,jsonb_build_object('synthetic_evaluation',${q(marker)},'case',${q(c.key)}));
insert into public.context_preferences(user_id,enabled) values(u,true);
insert into public.notes(user_id,title,content,created_at,import_metadata) values
(u,${q('Synthetic text A: '+c.key)},${q(c.older)},now()-interval '120 days',${c.key==='unknown-import-date'?"jsonb_build_object('imported_at',now(),'date_basis','import')":"jsonb_build_object('imported_at',now(),'date_basis','file')"}),
(u,${q('Synthetic text B: '+c.key)},${q(c.newer)},now()-interval '1 day',null);
update private.note_embeddings set status='ready',embedding=('[1,'||repeat('0,',1534)||'0]')::extensions.vector,completed_at=now(),home_checked_hash=input_hash where user_id=u;
-- Do not start the independent theme pipeline for this test cohort.
update private.semantic_scopes set needs_work=false where user_id=u;
update private.home_discovery_state set development_enabled=true where user_id=u;
select array_agg(id order by created_at),jsonb_object_agg(id,private.home_fingerprint(id,u)) into ids,fingerprints from public.notes where user_id=u;
perform public.enqueue_home_discovery(u,ids[2],'recent_older',ids,fingerprints);`).join('\n')}
end $fixture$;
select public.trigger_home_discovery_debug(id) request_id from auth.users where id in(${cohort});
commit;`);
} else if(mode==='inspect-live') {
 console.log(`select u.raw_app_meta_data->>'case' scenario,d.status,d.rejection_code,d.card_text,d.observation,d.explanation,d.uncertainty,d.why_now,d.verification,
 (select coalesce(sum(request_count),0) from private.semantic_usage where user_id=u.id) requests,
 (select coalesce(sum(input_tokens),0) from private.semantic_usage where user_id=u.id) input_tokens,
 (select coalesce(sum(output_tokens),0) from private.semantic_usage where user_id=u.id) output_tokens,
 d.diagnostics->>'elapsed_ms' elapsed_ms,
 (select jsonb_agg(jsonb_build_object('field',field,'quote',quote)) from private.home_discovery_sources where discovery_id=d.id) excerpts
from auth.users u left join private.home_discoveries d on d.user_id=u.id where u.id in(${cohort}) order by scenario;`);
} else if(mode==='cleanup-live') {
 console.log(`-- Deletes only the explicitly marked synthetic evaluation accounts.
delete from auth.users where id in(${cohort});`);
} else if(mode==='inspect' || mode==='trigger' || mode==='disable') {
 const id=process.argv[3];if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id??'')) throw new Error('Provide a development account UUID.');
 if(mode==='disable') console.log(`update private.home_discovery_state set development_enabled=false where user_id=${q(id)}::uuid;`);
 else {
 console.log(`-- Database-operator action only; never paste credentials into the app.
update private.home_discovery_state set development_enabled=true where user_id=${q(id)}::uuid;
select public.${mode==='inspect'?'home_discovery_debug':'trigger_home_discovery_debug'}(${q(id)}::uuid);
${mode==='inspect'?`update private.home_discovery_state set development_enabled=false where user_id=${q(id)}::uuid;`:`-- After worker acceptance, run: node scripts/home-discovery-dev.mjs disable ${id}`}`);
 }
} else {
 console.error('Usage: node scripts/home-discovery-dev.mjs prepare-live|inspect-live|cleanup-live|inspect <development-user-id>|trigger <development-user-id>|disable <development-user-id>');
 process.exitCode=1;
}
