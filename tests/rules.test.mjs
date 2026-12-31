import test from 'node:test';
import assert from 'node:assert/strict';
import { config, initial, step, replay, checksum, snapshot, restore, idle, TAP, SLAM } from '../packages/simulation/index.ts';
import { Controls } from '../apps/client/input.ts';

const none = idle();
const hold = held => ({ ...none, held });
const press = held => ({ ...hold(held), pressed: held });
const tap = hold(TAP), slam = hold(SLAM);
const run = (s, n, a, b = none) => replay(Array(n).fill([a,b]), s);
const start = (a,b = none) => step(initial(), [press(a),press(b)]);
const pin = () => run(start(SLAM,TAP),11,slam,tap);

test('tap scores on fourth tick, retreats and requires fresh command', () => {
  const s = run(start(TAP),2,tap);
  assert.equal(s.players[0].score,0);
  const landed = step(s,[tap,none]);
  assert.equal(landed.players[0].score,1);
  assert.equal(step(s,[none,none]).players[0].score,0);
  assert.equal(step(landed,[press(SLAM),none]).players[0].action,'lifting');
  assert.equal(run(landed,5,none).players[0].action,'raised');
  assert.equal(run(landed,10,tap).players[0].score,11);
});

test('slam commits through release, locks for 24 scoring ticks and extends on hold', () => {
  const s = run(start(SLAM),10,none);
  assert.equal(s.players[0].score,0);
  const locked = run(s,24,none);
  assert.equal(locked.players[0].score,24);
  assert.equal(step(locked,[none,none]).players[0].action,'lifting');
  const extended = run(start(SLAM),36,slam);
  assert.equal(extended.players[0].action,'slam');
  assert.equal(extended.players[0].score,26);
});

test('counter, clash, same-tick lift and early-release impact', () => {
  const counter = run(step(run(start(SLAM),2,slam),[slam,press(SLAM)]),11,slam,slam);
  assert.equal(counter.players[0].action,'pinned');
  const clash = run(start(SLAM,SLAM),11,slam,slam);
  assert.equal(clash.players[1].action,'clash');
  assert.equal(run(clash,10,slam,slam).players[0].action,'raised');
  const before = run(start(SLAM,TAP),10,none,tap);
  assert.equal(step(before,[none,none]).players[0].action,'locked');
  const hit = step(before,[none,tap]);
  assert.equal(hit.players[0].score,1);
  assert.equal(step(hit,[none,tap]).players[1].action,'reset');
});

test('pin freezes victim, escape beats victory and resets both', () => {
  const s = run(pin(),20,slam,tap);
  assert.deepEqual(s.players.map(p=>p.score),[21,8]);
  assert.equal(s.players[1].escape,0);
  const mash = {held:0,pressed:3,released:3};
  const ready = run(s,3,slam,mash);
  ready.players[0].score = 599;
  const escaped = step(ready,[slam,mash]);
  assert.equal(escaped.result,null);
  assert.equal(escaped.players[0].score,599);
  assert.equal(run(escaped,11,slam,tap).players[1].action,'raised');
  assert.equal(step(s,[none,tap]).players[0].action,'reset');
});

test('both players unlock the finish, clash, then either can win', () => {
  const s = run(start(TAP,TAP),602,tap,tap);
  assert.equal(s.result,null);
  assert.deepEqual(s.players.map(p=>p.score),[600,600]);
  const raised = run(s,5,none);
  const clash = run(step(raised,[press(SLAM),press(SLAM)]),11,slam,slam);
  assert.equal(clash.result,null);
  const reset = run(clash,10,none);
  for (const i of [0,1]) {
    const inputs = i ? [tap,slam] : [slam,tap];
    const windup = step(reset,inputs.map(input=>press(input.held)));
    const won = run(windup,11,...inputs);
    assert.equal(won.result,i ? 'p2' : 'p1');
    assert.deepEqual(step(won,[none,none]),won);
  }
  const miss = start(SLAM);
  miss.players[0].score = config.win;
  const locked = run(miss,11,slam);
  assert.equal(locked.result,null);
  assert.equal(locked.players[0].action,'locked');
  assert.equal(locked.players[0].score,config.win);
  const impact = start(SLAM,TAP);
  impact.players[0].score = 599;
  assert.equal(run(impact,11,slam,tap).result,null);
});

test('replay, independent snapshots and slot symmetry', () => {
  const history = [[press(TAP),press(SLAM)], ...Array(20).fill([tap,slam]), ...Array(15).fill([none,none])];
  const mid = replay(history.slice(0,10));
  const copy = restore(snapshot(mid));
  copy.players[0].score++;
  assert.notEqual(checksum(copy),checksum(mid));
  const end = replay(history);
  assert.equal(checksum(end), checksum(replay(history.slice(10),restore(mid))));
  assert.deepEqual(replay(history.map(([a,b])=>[b,a])).players,end.players.slice().reverse());
});

test('pointer ownership, swipe deadline, short presses, repeat and cleanup', () => {
  const c = new Controls();
  c.start(1,0,0,0);
  assert.equal(c.start(2,0,0,0),false);
  c.move(1,0,30,4);
  assert.deepEqual(c.sample(),press(TAP));
  c.end(1);
  c.sample();
  c.start(3,0,0,5);
  const s = run(step(initial(),[c.sample(),none]),2,tap);
  c.move(3,0,24,8);
  assert.equal(step(s,[c.sample(),none]).players[0].action,'slamming');
  c.clear();
  assert.equal(c.sample().held,0);
  c.key(TAP,true,true);
  assert.deepEqual(c.sample(),none);
  c.start(4,0,0,9);
  c.end(4);
  assert.deepEqual(c.sample(),{held:0,pressed:1,released:1});
});

import { practiceOpponent } from '../apps/client/practice.ts';

test('practice opponent stays grounded through the first slam windup', () => {
  const bot = practiceOpponent();
  let state = initial();
  for (let i = 0; i < 40; i++) state = step(state, [none, bot(state)]);
  state = step(state, [press(SLAM), bot(state)]);
  for (let i = 1; i < config.slam; i++) state = step(state, [slam, bot(state)]);
  assert.equal(state.players[1].action, 'pinned');
});

test('practice opponent punishes a held tap and escapes a sustained pin', () => {
  const bot = practiceOpponent();
  let state = initial();
  for (let i = 0; i < 36; i++) state = step(state, [i ? tap : press(TAP), bot(state)]);
  assert.equal(state.players[0].action, 'pinned');
  state = pin();
  const escape = practiceOpponent();
  for (let i = 0; i < 48; i++) state = step(state, [slam, escape(state)]);
  assert.equal(state.players[1].action, 'reset');
});

test('tutorial runs through the bot escape, pauses when pinned, and ends with a full round', async () => {
  const { tutorial, tutorialSpeed } = await import('../apps/client/tutorial.ts');
  const guide = tutorial(true);
  let state = initial();
  function play(held, ticks, previous = state.players[0].held) {
    let progress;
    for (let i = 0; i < ticks; i++) {

      state = step(state, [
        guide.playerInput({ held, pressed: held & ~previous, released: previous & ~held }),
        guide.opponent(state)
      ]);
      previous = held;
      progress = guide.advance(state);
    }
    return progress;
  }
  play(SLAM, 1);
  assert.equal(tutorialSpeed(state), 0.5);
  play(SLAM, config.slam + config.lock - 1);
  assert.match(guide.prompt(), /Missed slam/);
  play(0, config.lift + 1);
  play(TAP, config.tap + config.hz - 1);
  assert.equal(play(0, config.lift + 1), 'continue');
  assert.equal(play(TAP, config.tap + config.hz - 1), 'next');
  assert.deepEqual(guide.dialogue().map(line => line.focus), ['slam']);
  state = initial();
  play(TAP, config.tap);
  assert.equal(tutorialSpeed(state), 1);
  play(TAP, config.win - 1);
  state = initial();
  play(TAP, 1, TAP);
  assert.match(guide.prompt(), /try again/);
  play(0, 1);
  play(SLAM, config.slam);
  assert.equal(tutorialSpeed(state), 1);
  assert.equal(state.players[0].action, 'pinning');
  assert.equal(play(SLAM, config.hz - 1), 'continue');
  assert.equal(guide.fraction, .5);
  assert.equal(guide.progress(), 'Pin time 1.00 / 2 s');
  assert.equal(play(0, 2 * config.escape - 1), 'continue');
  assert.equal(state.players[0].action, 'reset');
  assert.equal(play(0, config.reset), 'continue');
  assert.deepEqual(state.players.map(player => player.action), ['raised', 'raised']);
  assert.equal(guide.fraction, .5);
  assert.match(guide.prompt(), /pin again/);
  play(0, config.tap);
  assert.equal(play(SLAM, config.slam + config.hz - 1), 'next');
  state = initial();
  play(TAP, config.tap + 1);
  play(0, config.slam + config.lock + config.lift);
  assert.equal(state.players[1].action, 'raised');
  assert.equal(play(TAP, config.tap + config.slam), 'pause');
  assert.equal(state.players[0].action, 'pinned');
  for (let i = 1; i < config.escape; i++) {
    play(0, 1);
    assert.equal(play(TAP, 1), 'continue');
  }
  play(0, 1);
  assert.equal(play(TAP, 1), 'continue');
  assert.equal(play(0, config.reset - 1), 'continue');
  assert.equal(state.players[0].action, 'reset');
  assert.equal(play(0, 1), 'next');
  assert.deepEqual(state.players.map(player => player.action), ['raised', 'raised']);
  assert.deepEqual(guide.dialogue().map(line => line.focus), ['score', 'race']);
  state = initial();
  for (let i = 0; i < 2; i++) {
    play(TAP, config.tap + config.hz - 1);
    assert.notEqual(state.players[1].action, 'slamming');
    play(TAP, 2);
    assert.equal(state.players[1].action, 'slamming');
    play(TAP, config.slam - 1);
    assert.equal(state.players[0].action, 'pinned');
    play(0, config.hz + config.reset);
    assert.equal(state.players[0].action, 'raised');
  }
  assert.equal(play(TAP, config.tap + config.win - state.players[0].score - 2), 'continue');
  assert.equal(play(TAP, 1), 'continue');
  play(0, config.lift + 1);
  const cycle = 4 * config.hz;
  play(0, cycle - state.tick % cycle + config.tap);
  assert.equal(play(SLAM, config.slam), 'complete');
  assert.equal(state.result, 'p1');
  assert.ok(state.players[1].score < config.win / 2);
});
