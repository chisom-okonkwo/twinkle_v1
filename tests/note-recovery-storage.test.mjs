import assert from 'node:assert/strict';
import test from 'node:test';
import { writeNoteRecovery, readNoteRecovery, clearNoteRecovery, listNoteRecoveries } from '../src/lib/note-recovery.web.ts';
const owner='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222';
const draft=()=>({userId:owner,id,title:'Drawing',content:'I might draw a landscape.',updatedAt:'2026-11-27T12:00:00Z',captureIds:[],removedIds:[],attachments:[],added:[],draft:null});
function storage() { Object.defineProperty(globalThis,'localStorage',{configurable:true,value:Object.create({getItem(k){return this[k]??null;},setItem(k,v){this[k]=v;},removeItem(k){delete this[k];}})}); }
test('confirming an older save cannot clear a newer private recovery; matching confirmation clears it',()=>{
 storage();const old=draft(),newer={...old,content:'A later thought.'};writeNoteRecovery(newer);clearNoteRecovery(owner,id,old);assert.equal(readNoteRecovery(owner,id).content,newer.content);
 assert.equal(listNoteRecoveries('another-owner').length,0);clearNoteRecovery(owner,id,newer);assert.equal(listNoteRecoveries(owner).length,0);
});
test('unreviewed media remains recoverable after the note text is confirmed',()=>{
 storage();const value={...draft(),draft:{asset:{id,uri:'file:///app-private/source.jpg',kind:'image',mime:'image/jpeg',size:100},processed:false,warnings:[]}};writeNoteRecovery(value);clearNoteRecovery(owner,id,value);assert.ok(readNoteRecovery(owner,id).draft);
 clearNoteRecovery(owner,id);assert.equal(readNoteRecovery(owner,id),null);
});
