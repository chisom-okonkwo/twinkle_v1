import assert from 'node:assert/strict';
import test from 'node:test';
import { createAutosaveQueue } from '../src/lib/autosave-queue.ts';
import { recoveryKey, parseRecovery } from '../src/lib/note-recovery-types.ts';
import { deleteNoteSelection } from '../src/lib/bulk-note-actions.ts';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const uuid='11111111-1111-4111-8111-111111111111';
const draft=()=>({userId:uuid,id:uuid,title:'A thought',content:'I might try a new drawing practice.',updatedAt:'2026-11-27T12:00:00Z',captureIds:[],removedIds:[],attachments:[],added:[],draft:null});
test('autosave serializes writes, preserves newer typing and advances only confirmed versions',async()=>{
 const calls=[],saved=[];let finish;
 const queue=createAutosaveQueue({fingerprint:v=>v,save:async(v,previous)=>{calls.push([v,previous]);if(v==='first')await new Promise(r=>finish=r);return v+'-version';},saved:(...v)=>saved.push(v)});
 queue.stage('first');const running=queue.flush();queue.stage('newer');assert.equal(queue.flush(),running);assert.equal(calls.length,1);
 finish();await running;assert.deepEqual(calls,[['first',undefined],['newer','first-version']]);assert.equal(saved[0][2],false);assert.equal(saved[1][2],true);
 queue.stage('newer');await queue.flush();assert.equal(calls.length,2);
});
test('an uncertain first save retries the identical payload before newer edits, without choosing another note ID',async()=>{
 const calls=[];let fail=true;
 const queue=createAutosaveQueue({fingerprint:recoveryKey,save:async(value,previous)=>{calls.push([value,previous]);if(fail){fail=false;throw Error('lost response');}return {version:calls.length};},saved:()=>{}});
 const original=draft();queue.stage(original);await assert.rejects(()=>queue.flush());assert.equal(queue.hasPending(),true);queue.stage({...original,content:'A later thought.'});await queue.flush();
 assert.equal(calls[0][0],calls[1][0]);assert.equal(calls[2][0].id,original.id);assert.deepEqual(calls[2][1],{version:2});assert.equal(queue.hasPending(),false);
});
test('loading a confirmed baseline makes opening/back a no-op and explicit reload drops the failed pending write',async()=>{
 let calls=0;const queue=createAutosaveQueue({fingerprint:v=>v,save:async()=>{calls++;throw Error('conflict');},saved:()=>{}});
 queue.seed('version','original');queue.stage('original');await queue.flush();assert.equal(calls,0);
 queue.stage('changed');await assert.rejects(()=>queue.flush());queue.seed('fresh-version','fresh');queue.stage('fresh');await queue.flush();assert.equal(calls,1);
});
test('recovery validates ownership, note identity, size and previous-version ownership',()=>{
 const value=draft();assert.equal(parseRecovery(JSON.stringify(value),uuid).content,value.content);
 assert.equal(parseRecovery(JSON.stringify(value),'different-owner'),null);
 for(const patch of [{id:'../../other'},{captureIds:['bad']},{content:'a'.repeat(100001)},{previous:{id:uuid,user_id:'foreign',updated_at:'2026-11-27'}},{updatedAt:'unknown'},{added:[null]}])assert.equal(parseRecovery(JSON.stringify({...value,...patch}),uuid),null);
 assert.equal(parseRecovery('broken',uuid),null);
});
test('bulk deletion deduplicates IDs, bounds concurrency and retains individually failed/changed notes',async()=>{
 let active=0,peak=0;const seen=[];
 const result=await deleteNoteSelection([...Array.from({length:12},(_,i)=>({id:String(i)})),{id:'1'}],async note=>{active++;peak=Math.max(peak,active);await tick();active--;seen.push(note.id);if(note.id==='4')throw Error('conflict');});
 assert.equal(peak,3);assert.equal(seen.length,12);assert.deepEqual(result.failed,['4']);assert.equal(result.deleted.length,11);
 assert.deepEqual(await deleteNoteSelection([],async()=>{}),{deleted:[],failed:[]});
});
test('after an uncertain edit, reverting to the old text still resolves the pending write before restoring the intended text',async()=>{
 let fail=true;const calls=[];
 const queue=createAutosaveQueue({fingerprint:v=>v,save:async(v,prev)=>{calls.push([v,prev]);if(fail){fail=false;throw Error('uncertain');}return v+'-version';},saved:()=>{}});
 queue.seed('original-version','original');queue.stage('edit');await assert.rejects(()=>queue.flush());assert.ok(queue.hasPending());queue.stage('original');await queue.flush();
 assert.deepEqual(calls,[['edit','original-version'],['edit','original-version'],['original','edit-version']]);
});
test('autosave can bind its request to the original account token without sending a caller-chosen owner',async()=>{
 const { createAttachmentsRepository }=await import('../src/lib/attachments-repository.ts');const calls=[];
 const query={setHeader(name,value){calls.push([name,value]);return this;},async single(){return {data:{id:uuid,content:'Words',title:'Title'},error:null};}};
 const client={rpc(name,args){calls.push([name,args]);return query;}};
 await createAttachmentsRepository(client).save(uuid,'Words',[],undefined,undefined,undefined,'Title','synthetic-original-account-token');
 assert.deepEqual(calls[1],['Authorization','Bearer synthetic-original-account-token']);assert.ok(!('user_id' in calls[0][1]));
});
