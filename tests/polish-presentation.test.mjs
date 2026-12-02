import assert from 'node:assert/strict';
import test from 'node:test';
import { imageRows } from '../src/lib/attachment-presentation.ts';
test('photos pair in insertion order; a final single retains a half-width slot',()=>{
 for(let n=0;n<=10;n++){
  const photos=Array.from({length:n},(_,i)=>i),rows=imageRows(photos);
  assert.deepEqual(rows.flat(),photos);assert.equal(rows.length,Math.ceil(n/2));
  assert.ok(rows.every(row=>row.length<=2));
  if(n%2)assert.equal(rows.at(-1).length,1);
 }
});
