import assert from 'node:assert/strict';
import test from 'node:test';
import { appearancePreferences, appearanceKey, parseAppearance } from '../src/lib/appearance-preference.ts';
import { pencilPaths, pencilRadius } from '../src/lib/pencil-path.ts';

test('appearance defaults safely and separates each account without changing unknown stored data',async()=>{
 const data=new Map(),storage={async getItem(k){return data.get(k)??null;},async setItem(k,v){data.set(k,v);}};
 const prefs=appearancePreferences(storage);
 assert.equal(await prefs.read('alice'),'current');
 await prefs.write('alice','pencil');assert.equal(await prefs.read('alice'),'pencil');assert.equal(await prefs.read('bob'),'current');
 data.set(appearanceKey('bob'),'{old or damaged preference}');assert.equal(await prefs.read('bob'),'current');
 assert.equal(data.get(appearanceKey('bob')),'{old or damaged preference}');
 for(const bad of [null,undefined,{},'dark','Pencil'])assert.equal(parseAppearance(bad),'current');
});
test('rapid choices serialize per owner and failure does not poison later writes',async()=>{
 const data=new Map(),calls=[],releases=[];
 let fail=true;
 const prefs=appearancePreferences({async getItem(k){return data.get(k)??null;},setItem(k,v){calls.push([k,v]);return new Promise((resolve,reject)=>releases.push(()=>{if(fail){fail=false;reject(new Error('offline'));}else{data.set(k,v);resolve();}}));}});
 const first=prefs.write('alice','pencil');const firstError=assert.rejects(first,/offline/);
 const second=prefs.write('alice','current');
 await new Promise(r=>setImmediate(r));assert.equal(calls.length,1);
 releases.shift()();await firstError;await new Promise(r=>setImmediate(r));assert.equal(calls.length,2);
 releases.shift()();await second;assert.equal(await prefs.read('alice'),'current');
});
test('an independent account is not held behind another account’s delayed write',async()=>{
 let release;const values=new Map();
 const prefs=appearancePreferences({async getItem(k){return values.get(k)??null;},async setItem(k,v){if(k===appearanceKey('alice'))await new Promise(r=>release=r);values.set(k,v);}});
 const a=prefs.write('alice','pencil');await prefs.write('bob','pencil');assert.equal(await prefs.read('bob'),'pencil');release();await a;
});
test('pencil contours remain stable, bounded and valid over measured card and control sizes',()=>{
 for(const [w,h,r] of [[8,8,3],[48,48,15],[350,48,10],[174,190,25],[174,700,25],[286,356,28],[350,250,32],[560,1300,28]]){
  const first=pencilPaths(w,h,r);assert.deepEqual(first,pencilPaths(w,h,r));assert.equal(first.length,2);assert.notEqual(first[0],first[1]);
  assert.ok(pencilRadius(w,h,r)<Math.min(w,h)/2);
  for(const path of first){assert.ok(path.endsWith('Z'));const numbers=path.match(/-?\d+(?:\.\d+)?/g).map(Number);for(let i=0;i<numbers.length;i+=2){assert.ok(numbers[i]>=0&&numbers[i]<=w,path);assert.ok(numbers[i+1]>=0&&numbers[i+1]<=h,path);}}
 }
 for(const [w,h] of [[0,200],[-2,20],[NaN,100],[100,Infinity]])assert.deepEqual(pencilPaths(w,h,25),[]);
 assert.notDeepEqual(pencilPaths(174,180,25),pencilPaths(174,300,25));
});

test('a stalled preference read cannot block access to the application',async()=>{
 const prefs=appearancePreferences({getItem:()=>new Promise(()=>{}),async setItem(){}},10);
 assert.equal(await prefs.read('alice'),'current');
});
