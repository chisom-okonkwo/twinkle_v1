import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreviewPool } from '../src/lib/preview-pool.ts';
import { attachmentPresentation, imageCellWidth } from '../src/lib/attachment-presentation.ts';
import { noteCardPreview } from '../src/lib/note-card-layout.ts';
import { homeParagraph, homeSnippet } from '../src/lib/home-snippet.ts';
import { burstLayout, positiveBurstWidth } from '../src/lib/burst-gesture.ts';

test('media grouping preserves insertion order within kind, deduplicates save acknowledgments and never expands odd photos',()=>{
 const saved=[{capture_id:'p1',kind:'image'},{capture_id:'a1',kind:'audio'},{capture_id:'p2',kind:'image'}];
 const added=[{asset:{id:'a2',kind:'audio',uri:'file:a2'}},{asset:{id:'p1',kind:'image',uri:'file:p1'}},{asset:{id:'p3',kind:'image',uri:'file:p3'}}];
 const g=attachmentPresentation(saved,added,[]);
 assert.deepEqual(g.audio.map(x=>x.id),['a1','a2']);assert.deepEqual(g.images.map(x=>x.id),['p1','p2','p3']);
 assert.deepEqual(attachmentPresentation(saved,added,['p2']).removed.map(x=>x.id),['p2']);
 assert.equal(imageCellWidth(350),169);assert.equal(imageCellWidth(280),134);assert.equal(imageCellWidth(0),0);
 assert.equal(saved.length,3);assert.equal(added.length,3);
});
test('tile budgets use whole text lines including media/checklist overhead',()=>{
 for(const title of [true,false])for(const photo of [true,false])for(const audio of [true,false])for(const checks of [0,1,9]){
  const b=noteCardPreview({title,photo,audio,checks});assert.ok(b.bodyLines>=1);assert.ok(b.checkLines<=3);
  const children=Number(title)+1+b.checkLines+Number(audio)+1;
  const height=32+b.titleLines*29+b.bodyLines*23+b.checkLines*23+(photo?100:0)+(audio?24:0)+20+(children-1)*8;
  assert.ok(height<=260,JSON.stringify({title,photo,audio,checks,height}));
 }
});
test('Home fallback uses complete literal paragraphs and rejects partial collection tails',()=>{
 const p='I am not sure whether this would be useful to anyone else.';
 assert.equal(homeParagraph(p+'\n\nA second thought.'),p);
 assert.equal(homeParagraph('x'.repeat(1000)),null);
 assert.equal(homeParagraph('```js\nprivate code'),null);
 assert.equal(homeParagraph('First thought.\n\n'+'x'.repeat(984)), 'First thought.');
 assert.equal(homeParagraph('- [ ] Buy milk'),null);
});
test('Home snippet honors existing eligibility, cooldowns, owner scope, retained identity, and fails closed',async()=>{
 const calls=[];let history=[],error=null;
 const chain={select(){return this;},eq(k,v){calls.push([k,v]);return this;},in(){return this;},gte(){return this;},order(){return this;},limit(){return this;},abortSignal(){return Promise.resolve({data:history,error});}};
 const client={from(name){calls.push(name);return chain;},rpc(name,args){calls.push([name,args]);return {abortSignal:async()=>({data:args.target_id!=='excluded',error:null})};}};
 const notes=['excluded','first','retained'].map(id=>({id,content:'I would like to make a small sketchbook.',updated_at:'2026-01-01'}));
 const signal=new AbortController().signal;
 assert.equal(await homeSnippet(client,'owner',[{id:'sensitive',title:'Medical questions',content:'I am considering the next step.',updated_at:'2026-01-01'}],signal),null);
 assert.equal((await homeSnippet(client,'owner',notes,signal,'retained')).id,'retained');
 history=[{note_id:'retained',dismissed:true,shown_at:new Date().toISOString()}];
 assert.equal((await homeSnippet(client,'owner',notes,signal,'retained')).id,'first');
 assert.ok(calls.some(x=>Array.isArray(x)&&x[0]==='user_id'&&x[1]==='owner'));
 assert.ok(calls.filter(x=>Array.isArray(x)&&x[0]==='rediscovery_eligible').every(x=>x[1].owner_id==='owner'));
 error=new Error('History unavailable');await assert.rejects(()=>homeSnippet(client,'owner',notes,signal));
});
test('Bursts reserves compact viewport space while retaining a fixed readable, internally scrollable card',()=>{
 for(const h of [568,667,844,932])for(const scale of [1,1.5,2,3]){
  const a=burstLayout(390,h,scale,h-150);assert.ok(a.cardHeight+160<=h-150);assert.ok(a.characters>=40);assert.equal(a.cardHeight,burstLayout(390,h,scale,h-150).cardHeight);
 }
});

test('transient zero/negative/nonfinite widths cannot reverse Animated interpolation ranges',()=>{
 for(const width of [-39,0,NaN,Infinity,350]){const safe=positiveBurstWidth(width);assert.ok(Number.isFinite(safe)&&safe>0);assert.ok(-safe<0&&safe>0);}
});

test('private thumbnail downloads are bounded and aborted queued work never starts',async()=>{
 const pool=createPreviewPool(2),signal=new AbortController().signal;let active=0,peak=0;const releases=[];
 const work=()=>new Promise(resolve=>{active++;peak=Math.max(peak,active);releases.push(()=>{active--;resolve('ok');});});
 const first=pool(work,signal),second=pool(work,signal),abort=new AbortController();let ran=false;
 const queued=pool(async()=>{ran=true;return 'bad';},abort.signal);abort.abort();await assert.rejects(queued,/stopped/);
 await new Promise(r=>setImmediate(r));assert.equal(peak,2);assert.equal(ran,false);releases.splice(0).forEach(release=>release());await Promise.all([first,second]);
 await assert.rejects(pool(async()=>{throw new Error('network');},signal),/network/);assert.equal(await pool(async()=>'recovered',signal),'recovered');
});
