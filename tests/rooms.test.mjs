import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, localStore } from '../apps/server/rooms.mjs';

test('invite expires, seats are exclusive and only members can signal', async () => {
  const store = localStore();
  const [[,invite]] = await handle(store,'a',{type:'create'},0);
  const room = invite.room;
  await assert.rejects(handle(store,'b',{type:'join',room},900),/expired/);
  const attempts = await Promise.allSettled(['b','c'].map(id=>handle(store,id,{type:'join',room},1)));
  assert.equal(attempts.filter(a=>a.status==='fulfilled').length,1);
  const guest = (await store.get(room)).guest;
  await assert.rejects(handle(store,'x',{type:'signal',room,data:{}},2),/member/);
  assert.equal((await handle(store,'a',{type:'signal',room,data:{}},2))[0][0],guest);
  await handle(store,'new',{type:'resume',room,token:invite.token},3);
  await assert.rejects(handle(store,'a',{type:'signal',room,data:{}},4),/member/);
  await handle(store,'new',{type:'leave',room},5);
  await assert.rejects(handle(store,'b',{type:'join',room},6),/expired/);
});

test('only the host of a paired room can request relay credentials', async () => {
  const store = localStore();
  const [[,invite]] = await handle(store,'a',{type:'create'},0);
  const request = {type:'relay', room:invite.room};
  await assert.rejects(handle(store,'a',request,1),/Invalid message/);
  const joined = await handle(store,'b',{type:'join',room:invite.room},2);
  assert.ok(joined.every(([,msg])=>!msg.iceServers));
  await assert.rejects(handle(store,'b',request,3),/Invalid message/);
  await assert.rejects(handle(store,'c',request,3),/Not a room member/);
  assert.deepEqual(await handle(store,'a',request,3),[['b',{type:'relay'}],['a',{type:'relay'}]]);
});

test('tutorial progress reaches the waiting host without accepting the invite', async () => {
  const store = localStore();
  const [[, {room, token}]] = await handle(store, 'host', {type:'create'}, 0);
  for (const progress of [1, 2, 3, 'complete']) {
    const update = {type:'tutorial', room, progress};
    assert.deepEqual(await handle(store, 'guest', update, 1), [['host', {type:'tutorial', progress}]]);
  }
  const [[, resumed]] = await handle(store, 'newHost', {type:'resume', room, token}, 2);
  assert.equal(resumed.progress, 'complete');
  assert.equal(resumed.paired, false);
  const update = {type:'tutorial', room, progress:'skipped'};
  await assert.rejects(handle(store, 'newHost', update, 3), /full/);
  await assert.rejects(handle(store, 'guest', {...update, progress:4}, 3), /Invalid/);
  await handle(store, 'guest', update, 4);
  assert.equal((await store.get(room)).progress, 'skipped');
  await handle(store, 'guest', {type:'join', room}, 5);
  await assert.rejects(handle(store, 'guest', update, 6), /full/);
});
