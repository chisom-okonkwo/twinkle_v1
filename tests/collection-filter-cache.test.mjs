import assert from 'node:assert/strict';
import test from 'node:test';
import { createCollectionFilterCache, collectionScope, collectionEmptyState, FILTER_CACHE_AGE } from '../src/lib/collection-filter-cache.ts';
const note=(id)=>({id,content:id,title:'',has_photo:false,has_audio:false});
const page=(ids,hasMore=false)=>({items:ids.map(note),total:ids.length,hasMore,nextOffset:ids.length});
const state=(patch={})=>collectionEmptyState({confirmed:false,loading:false,waiting:false,error:false,idle:false,...patch});

test('an uncached filter never shows empty while waiting, even if a quiet refresh or cancellation unset loading',()=>{
 assert.equal(state(),'loading');
 assert.equal(state({loading:true}),'loading');
 assert.equal(state({confirmed:true,loading:true}),'loading');
 assert.equal(state({confirmed:true,waiting:true}),'loading');
 assert.equal(state({confirmed:true}),'empty');
 assert.equal(state({error:true}),'error');
 assert.equal(state({idle:true}),'idle');
});
test('first visits miss; revisits restore each confirmed filter independently with its matching paging offset',()=>{
 const c=createCollectionFilterCache();assert.equal(c.read('owner',1,'all',100),undefined);
 c.remember('owner',1,'all',page(['text','photo','audio'],true),100);
 c.remember('owner',1,'audio',page(['audio']),101);
 const all=c.read('owner',1,'all',102),audio=c.read('owner',1,'audio',102);
 assert.deepEqual(all.page.items.map(n=>n.id),['text','photo','audio']);assert.equal(all.page.hasMore,true);assert.equal(all.page.nextOffset,3);
 assert.deepEqual(audio.page.items.map(n=>n.id),['audio']);assert.equal(audio.fresh,true);assert.equal(c.read('owner',1,'image',102),undefined);
});
test('a confirmed empty filter is reusable only while fresh; stale nonempty cards can remain during a quiet refresh',()=>{
 const c=createCollectionFilterCache();c.activate('owner',1);
 c.remember('owner',1,'image',page([]),100);c.remember('owner',1,'text',page(['thought']),100);
 assert.equal(c.read('owner',1,'image',100+FILTER_CACHE_AGE-1).fresh,true);
 assert.equal(c.read('owner',1,'image',100+FILTER_CACHE_AGE),undefined);
 assert.equal(c.read('owner',1,'text',100+FILTER_CACHE_AGE).fresh,false);
 assert.equal(c.read('owner',1,'image',99),undefined); // clock changes cannot keep empty results fresh forever
});
test('save, edit, import and delete revisions invalidate every filter; older responses cannot refill them',()=>{
 for(const operation of ['save','edit','import','delete']){
  const c=createCollectionFilterCache();c.activate('owner',7);
  for(const filter of ['all','text','image','audio'])c.remember('owner',7,filter,page([operation]),100);
  c.activate('owner',8);
  c.remember('owner',7,'all',page(['outdated']),101);
  for(const filter of ['all','text','image','audio'])assert.equal(c.read('owner',8,filter,102),undefined);
 }
});
test('account changes and teardown discard private cached notes and refuse delayed former-owner results',()=>{
 const c=createCollectionFilterCache();c.activate('alice',1);c.remember('alice',1,'all',page(['private']),100);
 assert.equal(c.read('bob',1,'all',101),undefined);c.remember('alice',1,'all',page(['late private']),102);
 assert.equal(c.read('bob',1,'all',103),undefined);c.remember('bob',1,'all',page(['bob']),104);c.clear();
 c.remember('bob',1,'all',page(['after unmount']),105);assert.equal(c.read('bob',1,'all',106),undefined);
});
test('cache is bounded to one first page per filter, preserving the next page boundary without gaps',()=>{
 const c=createCollectionFilterCache();c.activate('owner',1);
 const large=page(Array.from({length:100},(_,i)=>String(i)));
 c.remember('owner',1,'all',large,100);
 const restored=c.read('owner',1,'all',101).page;
 assert.equal(restored.items.length,30);assert.equal(restored.nextOffset,30);assert.equal(restored.hasMore,true);
 restored.items.pop();assert.equal(c.read('owner',1,'all',102).page.items.length,30);assert.equal(large.items.length,100);
});
test('scope confirmation cannot confuse account, revision, media filter or query during rapid switching',()=>{
 const a=collectionScope('owner',1,'all'),audio=collectionScope('owner',1,'audio');
 assert.notEqual(a,audio);assert.notEqual(a,collectionScope('other',1,'all'));
 assert.notEqual(a,collectionScope('owner',2,'all'));assert.notEqual(a,collectionScope('owner',1,'all','a query'));
 const current=audio;
 assert.equal(state({confirmed:a===current,loading:false}),'loading');
 assert.equal(state({confirmed:audio===current}),'empty');
});
