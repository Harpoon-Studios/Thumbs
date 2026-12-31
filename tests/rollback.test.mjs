import test from 'node:test';
import assert from 'node:assert/strict';
import { Rollback, delay } from '../packages/rollback/index.ts';
import { idle, replay, checksum } from '../packages/simulation/index.ts';

for (const latency of [0, 2, 3, 6]) {
  test(`converges with ${latency} ticks one-way latency, jitter, loss and duplication`, () => {
    const peers = [new Rollback(0), new Rollback(1)];
    const pending = [];
    const history = [[], []];
    let seed = 42;
    const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    for (let time = 0; time < 2000; time++) {
      for (const [i, peer] of peers.entries()) {
        for (let j = pending.length-1; j >= 0; j--) {
          const msg = pending[j];
          if (msg.to === i && msg.at <= time) {
            peer.receive(msg.packet);
            pending.splice(j,1);
          }
        }
        if (i && time%53 === 0) continue;
        const packet = peer.update(() => {
          const tick = history[i].length;
          const held = tick >= 900 ? (i ? 1 : 2) : tick >= 890 ? 0 : tick > 200 ? 1 : (tick+i*17)%65 < 35 ? 1 : (tick+i*17)%65 < 56 ? 2 : 0;
          const old = history[i].at(-1)?.held ?? 0;
          const input = {held,pressed:held & ~old,released:old & ~held};
          history[i].push(input);
          return input;
        });
        if (time%103 < 3 || random() < .08) continue;
        const at = time + latency + Math.floor(random()*3);
        pending.push({to:1-i,at,packet});
        if (random()<.15) pending.push({to:1-i,at:at+2,packet});
      }
      if (peers.every(p => p.state.result)) break;
    }
    const reference = replay(Array.from({length:peers[0].tick}, (_,i) =>
      history.map(h => h[i-delay] ?? idle())));
    assert.ok(reference.result);
    for (const peer of peers) {
      assert.equal(checksum(peer.state),checksum(reference));
      if (latency > 0) assert.ok(peer.rollbacks > 0);
    }
  });
}

test('stalls without consuming inputs and rejects conflicting frames', () => {
  const peer = new Rollback(0);
  for (let i=0;i<20;i++) peer.update(idle);
  assert.equal(peer.tick,8);
  peer.receive({first:0,inputs:[idle()],ack:0});
  assert.throws(()=>peer.receive({first:0,inputs:[{...idle(),held:1}],ack:0}));
});

test('late remote release reverses a speculative winning pin', () => {
  const peer = new Rollback(0);
  const winTick = delay + 3 + 600 + 5 + 12;
  for (let i=0;i<winTick;i++) {
    const tap = i===winTick-6;
    if (i<winTick-5) {
      peer.receive({first:i,inputs:[tap ? {held:1,pressed:1,released:0} : idle()],ack:i});
    }
    peer.update(()=>i<603 ? {held:1,pressed:i===0 ? 1 : 0,released:0} :
      i<608 ? idle() : {held:2,pressed:i===608 ? 2 : 0,released:0});
  }
  assert.equal(peer.state.result,null);
  assert.equal(peer.state.players[0].action,'pinning');
  peer.receive({first:winTick-5,inputs:Array(5).fill(idle()),ack:winTick-5});
  peer.update(idle);
  assert.equal(peer.state.result,null);
  assert.equal(peer.state.players[0].action,'locked');
});

test('an unconfirmed winning tick is published only after remote confirmation', () => {
  const peer = new Rollback(0);
  const winTick = delay + 3 + 600 + 5 + 12;
  for (let i=0;i<winTick;i++) {
    if (i<winTick-1) peer.receive({first:i,inputs:[i>=winTick-6 ? {held:1,pressed:i===winTick-6 ? 1 : 0,released:0} : idle()],ack:i});
    peer.update(()=>i<603 ? {held:1,pressed:i===0 ? 1 : 0,released:0} :
      i<608 ? idle() : {held:2,pressed:i===608 ? 2 : 0,released:0});
  }
  assert.equal(peer.state.result,null);
  peer.receive({first:winTick-1,inputs:[{held:1,pressed:0,released:0}],ack:winTick-1});
  peer.update(idle);
  assert.equal(peer.state.result,'p1');
});
