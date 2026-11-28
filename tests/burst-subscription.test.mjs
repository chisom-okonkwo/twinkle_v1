import assert from 'node:assert/strict';
import test from 'node:test';
import { listenForBurstChanges } from '../src/lib/burst-subscription.ts';
test('returning before asynchronous channel cleanup uses a fresh lease and ignores callbacks from the old screen',async()=>{
 const topics=new Set(),channels=[],removes=[],events=[];
 const client={channel(topic){assert.ok(!topics.has(topic),'reused an already-subscribed topic');topics.add(topic);const channel={on(type,filter,callback){assert.equal(type,'postgres_changes');assert.equal(filter.filter,'user_id=eq.owner');this.callback=callback;return this;},subscribe(){return this;}};channels.push(channel);return channel;},async removeChannel(channel){removes.push(channel);await new Promise(r=>setImmediate(r));}};
 const first=listenForBurstChanges(client,'owner',v=>events.push(v));first();
 const second=listenForBurstChanges(client,'owner',v=>events.push(v));channels[0].callback({new:{current_card_id:'old'}});channels[1].callback({new:{current_card_id:'current'}});assert.deepEqual(events,[{current_card_id:'current'}]);second();second();assert.equal(removes.length,2);
});
test('subscription setup failure falls back without a render exception and cleans up its own channel',()=>{
 let removed=0;const client={channel(){return {on(){throw Error('transport');}};},async removeChannel(){removed++;}};
 const stop=listenForBurstChanges(client,'owner',()=>{});stop();assert.equal(removed,1);
});
