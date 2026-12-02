import assert from 'node:assert/strict';
import test from 'node:test';
import { burstSwipe, isHorizontalDrag, burstLayout } from '../src/lib/burst-gesture.ts';
import { createBurstsRepository, parseBursts } from '../src/lib/bursts-repository.ts';
const id='11111111-1111-4111-8111-111111111111';
const card={id,note_id:id,excerpt_id:id,quote:'I might try a smaller sketchbook.',short_quote:null,title:'Sketches',captured_at:null,source:null,media:null};
const snapshot=()=>({status:'ready',eligible_count:50,threshold:50,round_id:id,revision:1,position:1,tray_count:0,card:{...card}});
test('swipes distinguish taps, vertical scrolling, incomplete drags and directional flicks',()=>{
 assert.equal(isHorizontalDrag(8,0),false);assert.equal(isHorizontalDrag(20,20),false);assert.equal(isHorizontalDrag(25,2,2),false);assert.equal(isHorizontalDrag(25,2),true);
 assert.equal(burstSwipe(5,0,1,360),null);assert.equal(burstSwipe(60,0,.2,360),null);assert.equal(burstSwipe(100,100,1,360),null);
 assert.equal(burstSwipe(-100,2,-.2,360),'pass');assert.equal(burstSwipe(100,2,.2,360),'save');
 assert.equal(burstSwipe(48,0,.65,360),'save');assert.equal(burstSwipe(-48,0,.65,360),null);
 for(const n of [NaN,Infinity,-Infinity]) assert.equal(burstSwipe(n,0,0,360),null);
 assert.equal(burstSwipe(100,0,1,0),null);
});
test('fixed layout depends on viewport and text settings, not excerpt length; large text receives scrolling space',()=>{
 for(const [w,h] of [[320,568],[360,800],[430,932],[768,1024]]) {
  const a=burstLayout(w,h,1),b=burstLayout(w,h,2),c=burstLayout(w,h,3);
  assert.deepEqual(a,burstLayout(w,h,1));assert.ok(a.cardHeight>=180);assert.ok(b.cardHeight<=a.cardHeight);assert.ok(c.cardHeight<=b.cardHeight);
  assert.ok(c.characters<=a.characters);assert.ok(c.characters>=40);
 }
});
test('server contract rejects fabricated display variants and malformed state, while preserving exact qualifications',()=>{
 assert.equal(parseBursts(snapshot()).card.quote,card.quote);
 for(const patch of [{threshold:49},{eligible_count:-1},{position:11},{status:'ready',card:null},{round_id:'another-user'}]) assert.throws(()=>parseBursts({...snapshot(),...patch}));
 for(const patch of [{short_quote:'I will try a smaller sketchbook.'},{quote:''},{captured_at:'unknown'},{media:'video'},{note_id:'foreign'}]) assert.throws(()=>parseBursts({...snapshot(),card:{...card,...patch}}));
 for(const status of ['locked','empty','paused','preparing']) assert.equal(parseBursts({...snapshot(),status,card:null}).status,status);
});
test('retry keeps the same action identity and source revision; clients never send an owner',async()=>{
 const calls=[],controller=new AbortController();let shouldFail=true;
 const client={rpc(name,args){calls.push([name,args]);return {abortSignal(signal){assert.equal(signal,controller.signal);return Promise.resolve({data:snapshot(),error:shouldFail?(shouldFail=false,{message:'network'}):null});}};}};
 const repo=createBurstsRepository(client),request={command:'save',actionId:id,targetId:id,revision:3};
 await assert.rejects(()=>repo.state(request,controller.signal));assert.equal((await repo.state(request,controller.signal)).status,'ready');
 assert.deepEqual(calls[0],calls[1]);assert.deepEqual(calls[0],['bursts_state',{command:'save',action_id:id,target_id:id,expected_revision:3}]);
 await assert.rejects(()=>repo.state({command:'pass',actionId:'bad'}));assert.equal(calls.length,2);
});
test('tray read preserves changed-source placeholders and rejects stale text; clearing has no deck response',async()=>{
 let payload={items:[{id,note_id:id,title:'Updated',quote:null,source_changed:true}],total:1};
 const client={rpc(){return Promise.resolve({data:payload,error:null});}};
 const repo=createBurstsRepository(client);assert.equal((await repo.saved()).items[0].quote,null);
 payload.items[0].quote='Stale quotation';await assert.rejects(()=>repo.saved());
 payload={updated:true,action_id:id};assert.equal((await repo.state({command:'clear',actionId:id,targetId:id})).updated,true);
});
test('upcoming cards are bounded, literal, distinct sources and never cross a ten-card pause',()=>{
 const next={...card,id:'22222222-2222-4222-8222-222222222222',note_id:'22222222-2222-4222-8222-222222222222'};
 assert.equal(parseBursts({...snapshot(),upcoming:[next]}).upcoming[0].id,next.id);
 for(const upcoming of [[next,next],[card],[{...next,short_quote:'Invented words'}],[{...next,source:{}}],[next,next,next]])assert.throws(()=>parseBursts({...snapshot(),upcoming}));
 assert.throws(()=>parseBursts({...snapshot(),position:10,upcoming:[next]}));
 assert.throws(()=>parseBursts({...snapshot(),status:'paused',card:null,upcoming:[next]}));
 assert.deepEqual(parseBursts({...snapshot(),position:10,upcoming:[]}).upcoming,[]);
 assert.equal(parseBursts(snapshot()).upcoming,undefined); // older server compatibility
});
