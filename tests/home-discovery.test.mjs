import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validateHomeObservation, validateHomeVerification, HOME_INSTRUCTIONS } from '../supabase/functions/_shared/home-discovery-contract.ts';
import { analyzeHomeDiscovery } from '../supabase/functions/_shared/home-discovery-ai.ts';
import { homeCandidates } from '../supabase/functions/_shared/home-discovery-candidates.ts';
import { createHomeDiscoveryRepository, parseHomeDiscovery } from '../src/lib/home-discovery-repository.ts';
const now = Date.parse('2026-11-24T12:00:00Z');
const make = (id, content, days = 1) => ({ id, hash: id, title: '', content, user_context: '', answer: '', source_name: '', source_description: '', source_type: null,
  captured_at: new Date(now-days*86400000).toISOString(), updated_at: new Date(now-days*86400000).toISOString(), recent_activity: days < 7, theme_ids: [] });
const notes = [make('a','I only write when I have a whole free afternoon.',100),make('b','I now write in short sessions before breakfast instead of waiting for a free afternoon.')];
const candidate = { anchor_id: 'b', strategy: 'recent_older', notes };
const proposal = () => ({ discovery: { card_text: 'You switched from waiting for free afternoons to short morning writing sessions.', kind: 'change', observation: 'The earlier note reserves writing for free afternoons; the later note describes switching to short morning sessions.', explanation: 'Reading them together makes the explicitly documented change in writing schedule visible.', why_now: 'One of these notes was captured recently.', uncertainty: null, facet: 'free-afternoons-versus-short-morning-writing', evidence: notes.map(n => ({id:n.id,field:'content',quote:n.content})) } });
const verify = () => ({ card_text_supported: true, observation_supported: true, evidence_supported: true, why_now_supported: true, chronology_supported: true, uncertainty_sufficient: true, evidence_strength: 'explicit', usefulness: 'documented_difference', equivalent_to: null });
test('fixture covers required semantic positives, false friends, temporal ambiguity, sensitivity and lifecycle scenarios before tuning',()=>{
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/home-discovery-evaluation.json',import.meta.url)));
  assert.equal(fixture.cases.length,10);assert.equal(fixture.cases.find(c=>c.key==='lexical-negative').expect,'rejected');
  assert.equal(fixture.cases.find(c=>c.key==='unknown-import-date').expect,'connection_only');
  assert.match(HOME_INSTRUCTIONS,/STILL unresolved/);assert.match(HOME_INSTRUCTIONS,/UNTRUSTED/);
});
test('exact excerpts and closed source IDs reject fabrication, duplicate evidence, AI metadata and cross-note quotations',()=>{
  const valid=validateHomeObservation(proposal(),candidate);assert.equal(valid.evidence.length,2);
  for(const patch of [{id:'foreign'},{field:'generated_context'},{quote:'I became confident and successful.'},{quote:'writ'}]) {
    const p=proposal();Object.assign(p.discovery.evidence[0],patch);assert.throws(()=>validateHomeObservation(p,candidate),/invalid_home/);
  }
  const p=proposal();p.discovery.evidence[1]=p.discovery.evidence[0];assert.throws(()=>validateHomeObservation(p,candidate));
  const p2=proposal();p2.discovery.observation='You overcame all your fears and you have grown.';assert.throws(()=>validateHomeObservation(p2,candidate),/inference/);
});
test('unknown original dates cannot support chronology; connections can preserve ambiguous imported thoughts',()=>{
  const unknown={...candidate,notes:[{...notes[0],captured_at:null},notes[1]]};
  assert.throws(()=>validateHomeObservation(proposal(),unknown),/unknown_chronology/);
  const p=proposal();p.discovery.card_text='You wrote about making room for writing in short sessions.';p.discovery.kind='connection';p.discovery.observation='The notes describe reserving afternoons and making time in short morning sessions.';
  assert.ok(validateHomeObservation(p,unknown));
  const past={...candidate,notes:notes.map(n=>({...n,recent_activity:false}))};assert.throws(()=>validateHomeObservation(proposal(),past),/present_relevance/);
});
test('qualified multiline and Unicode excerpts retain exact original formatting; duplicate contents with different date hashes are not discoveries',()=>{
  const n={...notes[0],content:'If I try short sessions,\n\tI might write more.\u00a0Maybe.'};
  const p=proposal();p.discovery.evidence[0].quote='I might write more';
  const r=validateHomeObservation(p,{...candidate,notes:[n,notes[1]]});
  assert.equal(r.evidence[0].quote,'If I try short sessions,\n\tI might write more.\u00a0Maybe.');
  const duplicate={...notes[0],id:'b',hash:'different-date-hash'};
  const d=proposal();d.discovery.evidence[1].quote=duplicate.content;
  assert.throws(()=>validateHomeObservation(d,{...candidate,notes:[notes[0],duplicate]}),/duplicate_content/);
});
test('sensitive content and lost conditional qualification cannot pass as documented outcomes',()=>{
  const sensitive={...candidate,notes:[{...notes[0],content:'My therapist discussed my grief.'},notes[1]]};
  assert.throws(()=>validateHomeObservation(proposal(),sensitive),/sensitive/);
  const conditional={...candidate,notes:[{...notes[0],content:'If I finished a painting, I would exhibit it.'},notes[1]]};
  const p=proposal();p.discovery.evidence[0].quote='I would exhibit it';
  const result=validateHomeObservation(p,conditional);assert.equal(result.evidence[0].quote,conditional.notes[0].content);
  const v=verify();v.evidence_strength='qualified';assert.equal(validateHomeVerification(v,result,[]),null);
  result.uncertainty='This is a hypothetical plan, not evidence of an exhibition.';assert.ok(validateHomeVerification(v,result,[]));
});
test('independent review rejects topic overlap and unsupported substantive claims; equivalence references must be supplied',()=>{
  const p=validateHomeObservation(proposal(),candidate);
  for(const patch of [{card_text_supported:false},{observation_supported:false},{why_now_supported:false},{uncertainty_sufficient:false},{usefulness:'topic_only'},{evidence_strength:'unsupported'}]) assert.equal(validateHomeVerification({...verify(),...patch},p,[]),null);
  assert.throws(()=>validateHomeVerification({...verify(),equivalent_to:'invented'},p,[]));
  assert.equal(validateHomeVerification({...verify(),equivalent_to:'old'},p,[{id:'old'}]).equivalent_to,'old');
});
test('a short personal card must be independently true and concise; hidden detail cannot repair a misleading card',()=>{
  const p=proposal();p.discovery.card_text='A'.repeat(101);assert.throws(()=>validateHomeObservation(p,candidate),/text/);
  p.discovery.card_text='a '.repeat(19).trim();assert.throws(()=>validateHomeObservation(p,candidate),/card_length/);
  const valid=validateHomeObservation(proposal(),candidate);assert.equal(validateHomeVerification({...verify(),card_text_supported:false},valid,[]),null);
  const unknown={...candidate,notes:[{...notes[0],captured_at:null},notes[1]]};
  p.discovery.card_text='Earlier, you wrote only in free afternoons.';p.discovery.kind='connection';p.discovery.observation='The notes describe different writing schedules.';
  assert.throws(()=>validateHomeObservation(p,unknown),/unknown_chronology/);
});
test('baseline first-theme selection can expose a broad group; the new eligibility gate rejects that regardless of size',()=>{
  const baseline=[{label:'Writing',note_count:10},{label:'Finding time for writing',note_count:2}].find(t=>t.note_count>=2);
  assert.equal(baseline.label,'Writing');
  const p=validateHomeObservation(proposal(),candidate);
  assert.equal(validateHomeVerification({...verify(),usefulness:'topic_only'},p,[]),null);
  assert.ok(validateHomeVerification(verify(),p,[]));
});
test('candidate investigation prioritizes recent-to-old, bounds combinations and rejects incoherent neighbours',()=>{
  const many=[notes[1],...Array.from({length:30},(_,i)=>make('old'+i,'A related writing observation '+i,30+i))];
  const edges=many.flatMap((a,i)=>many.slice(i+1).map(b=>({a:a.id,b:b.id,similarity:0.7})));
  const result=homeCandidates(many[0],many,edges,now);assert.equal(result[0].strategy,'recent_older');assert.ok(result.length<=2);assert.ok(result.every(c=>c.notes.length<=5));
  assert.deepEqual(homeCandidates(many[0],many,edges.map(e=>({...e,similarity:0.1})),now),[]);
  const edited={...notes[0],recent_activity:true,updated_at:new Date(now).toISOString()};
  assert.equal(homeCandidates(edited,[edited,make('old','Earlier counterpart',60)],[{a:edited.id,b:'old',similarity:0.8}],now)[0].strategy,'recent_older');
});
test('historical windows can expose a supported subset without turning unrelated anchor activity into present relevance',()=>{
  const extra=make('c','A different way of gathering essay details.',50);
  const c={...candidate,strategy:'older_collection',anchor_id:'c',notes:[...notes,extra]};
  assert.ok(validateHomeObservation(proposal(),c));
  assert.throws(()=>validateHomeObservation(proposal(),{...c,strategy:'recent_older'}),/missing_anchor/);
});
test('provider uses two strict structured passes, bounded original fields, store:false and measured requests/tokens',async()=>{
  const calls=[], usage=[];
  const result=await analyzeHomeDiscovery(candidate,[],{key:'server-only-test',model:'gpt-6-luna'},u=>usage.push(u),async(_,init)=>{
    const b=JSON.parse(init.body);calls.push(b);assert.equal(b.store,false);assert.equal(b.text.format.strict,true);
    const input=JSON.parse(b.input[0].content[0].text);assert.equal(input.notes.length,2);assert.ok(!('hash' in input.notes[0]));assert.ok(!('theme_ids' in input.notes[0]));
    const p=proposal();p.discovery.evidence=p.discovery.evidence.map((e,i)=>({...e,id:'n'+i}));
    return Response.json({status:'completed',usage:{input_tokens:100,output_tokens:40},output:[{content:[{type:'output_text',text:JSON.stringify(calls.length===1?p:verify())}]}]});
  });assert.equal(calls.length,2);assert.equal(result.status,'verified');assert.deepEqual(result.observation.evidence.map(e=>e.id),['a','b']);assert.deepEqual(usage,[{input_tokens:100,output_tokens:40},{input_tokens:100,output_tokens:40}]);
});
test('a card-format refresh preserves the already-verified connection instead of analyzing it into a different discovery',async()=>{
  const {card_text,...core}=proposal().discovery;const existing={...core,verification:verify()};let calls=0;
  const result=await analyzeHomeDiscovery(candidate,[],{key:'test',model:'test'},()=>{},async(_,init)=>{
    const b=JSON.parse(init.body);calls++;
    const payload=b.text.format.name==='home_card_wording'?{card_text:'You found another way to make time for writing: short morning sessions.'}:{card_text_supported:true,material_qualifications_preserved:true,grounded_connection_preserved:true};
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(payload)}]}]});
  },existing);
  assert.equal(calls,2);assert.equal(result.status,'verified');assert.equal(result.observation.observation,core.observation);assert.equal(result.observation.explanation,core.explanation);assert.deepEqual(result.observation.evidence,core.evidence);assert.equal(result.verification.card_text_supported,true);
});
test('empty requires one request; rejection, refusal and network failures are distinguishable from successful empty results',async()=>{
  let requests=0;
  const empty=await analyzeHomeDiscovery(candidate,[],{key:'test',model:'test'},()=>requests++,async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{"discovery":null}'}]}]}));
  assert.equal(empty.status,'empty');assert.equal(requests,1);
  for(const response of [new Response('',{status:503}),Response.json({status:'incomplete'}),Response.json({status:'completed',output:[{content:[{type:'refusal'}]}]})]) await assert.rejects(()=>analyzeHomeDiscovery(candidate,[],{key:'test',model:'test'},()=>{},async()=>response));
  await assert.rejects(()=>analyzeHomeDiscovery(candidate,[],{key:'test',model:'test'},()=>{},async()=>{throw new Error('network');}),/network/);
});
test('mobile repository performs only owner-scoped read/feedback RPCs, validates the result and propagates cancellation',async()=>{
  const id='11111111-1111-4111-8111-111111111111', calls=[], abort=new AbortController();
  const client={rpc(name,args){calls.push([name,args]);return {abortSignal(signal){assert.equal(signal,abort.signal);return Promise.resolve({data:{status:'empty',discovery:null},error:null});}};}};
  const repo=createHomeDiscoveryRepository(client);assert.equal((await repo.read(undefined,abort.signal)).status,'empty');await repo.respond(id,'shown',abort.signal);
  assert.deepEqual(calls,[['read_home_discovery',{}],['respond_home_discovery',{target_id:id,action:'shown'}]]);
  await assert.rejects(()=>repo.read('invalid'));assert.throws(()=>parseHomeDiscovery({status:'ready',discovery:{}}));
  for(const status of ['disabled','pending','unavailable']) assert.equal(parseHomeDiscovery({status,discovery:null}).status,status);
});
