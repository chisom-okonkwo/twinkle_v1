import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoteSaveCoordinator } from '../src/lib/note-save-coordinator.ts';
import { createRecoveryAutosaver, hasNoteMaterial, untouchedFirstSave } from '../src/lib/recovery-autosave.ts';
import { createAutosaveQueue } from '../src/lib/autosave-queue.ts';
import { createAttachmentsRepository } from '../src/lib/attachments-repository.ts';
const id='11111111-1111-4111-8111-111111111111';
const draft=(patch={})=>({id,userId:'owner',title:'',content:'x',updatedAt:'2026-12-02T12:00:00Z',captureIds:[],removedIds:[],attachments:[],added:[],draft:null,...patch});
const saved=(v,patch={})=>({id:v.id,user_id:v.userId,title:v.title,content:v.content,created_at:'2026-12-02T12:00:00Z',updated_at:'2026-12-02T12:00:01Z',...patch});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(values,save){
 const storage=new Map(values.map(v=>[v.id,v])),publications=[],calls=[];
 const coordinator=createNoteSaveCoordinator();
 const resume=createRecoveryAutosaver({coordinator,list:()=>[...storage.values()],read:(_,id)=>storage.get(id)??null,write:v=>storage.set(v.id,v),clear:(_,id,v)=>{if(!storage.get(id)?.draft && (!v||storage.get(id).content===v.content))storage.delete(id);},save:async(v,previous)=>{calls.push([v,previous]);return save?save(v,previous):saved(v);},isConflict:e=>e.message==='conflict'});
 return {storage,publications,calls,coordinator,resume:()=>resume('owner',v=>publications.push(v))};
}
test('non-empty includes one letter, title-only and accepted media; whitespace and an unadded source are empty',()=>{
 for(const v of [draft(),draft({title:'A',content:''}),draft({content:'',captureIds:[id]})])assert.equal(hasNoteMaterial(v),true);
 for(const v of [draft({content:''}),draft({title:' \t',content:'\n'}),draft({content:'',draft:{asset:{id,kind:'image'}}})])assert.equal(hasNoteMaterial(v),false);
});
test('unconfirmed local writing is never published as a saved card; confirmation publishes one note and clears its copy',async()=>{
 const ready=deferred(),f=fixture([draft()],async(v)=>{await ready.promise;return saved(v);});
 const work=f.resume();await tick();assert.equal(f.publications.length,0);assert.equal(f.storage.size,1);
 ready.resolve();await work;assert.equal(f.publications.length,1);assert.equal(f.publications[0].content,'x');assert.equal(f.storage.size,0);
 await f.resume();assert.equal(f.calls.length,1);
});
test('a connection failure resumes automatically with the same note ID and does not require a UI retry',async()=>{
 let offline=true;const f=fixture([draft()],async v=>{if(offline)throw Error('offline');return saved(v);});
 await f.resume();assert.equal(f.publications.length,0);assert.equal(f.storage.size,1);
 offline=false;await f.resume();assert.equal(f.publications.length,1);assert.equal(f.calls[0][0].id,f.calls[1][0].id);assert.equal(f.storage.size,0);
});
test('empty new copies are removed; open editors, foreign owners and genuinely changed notes are protected',async()=>{
 const f=fixture([draft({id:'empty',content:''}),draft({id:'foreign',userId:'other'}),draft({id:'open'})]);
 const release=f.coordinator.hold('owner','open');await f.resume();assert.equal(f.calls.length,0);assert.equal(f.storage.has('empty'),false);assert.equal(f.storage.has('foreign'),true);release();await f.resume();assert.equal(f.calls.length,1);
 const conflicted=fixture([draft({previous:saved(draft())})],async()=>{throw Error('conflict');});
 // A real local change (not a fully acknowledged baseline).
 conflicted.storage.set(id,draft({content:'different',previous:saved(draft())}));
 await conflicted.resume();await conflicted.resume();assert.equal(conflicted.calls.length,1);assert.equal(conflicted.storage.size,1);assert.equal(conflicted.publications.length,0);
});
test('writers are serialized; reopen/deletion waits for background acknowledgment and new typing is preserved',async()=>{
 const gate=deferred(),f=fixture([draft()],async v=>{await gate.promise;return saved(v);});
 const syncing=f.resume();await tick();const release=f.coordinator.hold('owner',id);
 let opened=false;const opening=f.coordinator.wait('owner',id).then(()=>opened=true);
 f.storage.set(id,draft({content:'newer'}));await tick();assert.equal(opened,false);
 gate.resolve();await syncing;await opening;assert.equal(f.storage.get(id).content,'newer');assert.equal(f.storage.get(id).previous.content,'x');release();
 const c=createNoteSaveCoordinator(),first=deferred(),calls=[];
 const a=c.write('owner',id,async()=>{calls.push('a');await first.promise;});const b=c.write('owner',id,async()=>calls.push('b'));
 await tick();assert.deepEqual(calls,['a']);first.resolve();await Promise.all([a,b]);assert.deepEqual(calls,['a','b']);
});
test('automatic resumption is bounded and retained unadded media does not repeatedly save an unchanged note',async()=>{
 const f=fixture(Array.from({length:9},(_,i)=>draft({id:String(i)})));await f.resume();assert.equal(f.calls.length,4);await f.resume();assert.equal(f.calls.length,8);
 const v=draft({draft:{asset:{id}}});v.previous=saved(v);const retained=fixture([v]);await retained.resume();await retained.resume();assert.equal(retained.calls.length,0);assert.equal(retained.storage.size,1);
});
test('erasing an unsent new draft creates no note; an uncertain write still resolves before an empty note is removed',async()=>{
 let calls=0;const q=createAutosaveQueue({fingerprint:v=>v,save:async v=>{calls++;return v;},saved:()=>{}});
 q.stage('a');q.discardUnsent();await q.flush();assert.equal(calls,0);
 const gate=deferred(),confirmed=[];const writing=createAutosaveQueue({fingerprint:v=>v,save:async v=>{await gate.promise;return v;},saved:v=>confirmed.push(v)});
 writing.stage('a');const pending=writing.flush();writing.discardUnsent();gate.resolve();await pending;assert.deepEqual(confirmed,['a']);
});
test('title-only and one-letter bodies use the existing atomic persistence; blank notes never reach the API',async()=>{
 const calls=[];const repo=createAttachmentsRepository({rpc:(name,args)=>{calls.push([name,args]);return{single:async()=>({data:{id},error:null})};}});
 await repo.save(id,'',[],undefined,undefined,undefined,'T');await repo.save(id,'x',[],undefined,undefined,undefined,'');
 assert.equal(calls[0][1].body,'');assert.equal(calls[0][1].note_title,'T');assert.equal(calls[1][1].body,'x');
 await assert.rejects(()=>repo.save(id,' \n',[],undefined,undefined,undefined,' '));assert.equal(calls.length,2);
});

test('an uncertain new UUID may reconcile its untouched first write, but later edits, imports or another owner never qualify',()=>{
 const value=draft(),remote=saved(value,{updated_at:'2026-12-02T12:00:00Z'});
 assert.equal(untouchedFirstSave(value,remote),true);
 for(const patch of [{updated_at:'2026-12-02T13:00:00Z'},{user_id:'other'},{id:'other'},{import_metadata:{filename:'old.md'}}])assert.equal(untouchedFirstSave(value,{...remote,...patch}),false);
});

test('a confirmed cloud save is published even when local acknowledgment storage is temporarily unavailable',async()=>{
 let published=0;
 const resume=createRecoveryAutosaver({coordinator:createNoteSaveCoordinator(),list:()=>[draft()],read:()=>{throw Error('storage unavailable');},write:()=>{},clear:()=>{},save:async v=>saved(v),isConflict:()=>false});
 await resume('owner',()=>published++);assert.equal(published,1);
});
