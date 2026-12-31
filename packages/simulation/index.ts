export const config = {
  version: 3, hz: 60, win: 600, tap: 4, slam: 12, lock: 24,
  lift: 4, clash: 10, escape: 4, reset: 10, swipe: 24
};
export const TAP = 1, SLAM = 2;
export type Input = { held: number; pressed: number; released: number };
export type Pair = [Input, Input];
export const idle = (): Input => ({ held: 0, pressed: 0, released: 0 });

type Action = 'raised' | 'tapping' | 'tap' | 'slamming' | 'locked' | 'slam' |
  'lifting' | 'clash' | 'pinning' | 'pinned' | 'reset';

function player() {
  return { action: 'raised' as Action, remaining: 0, score: 0, escape: 0, held: 0, queued: false };
}
type Player = ReturnType<typeof player>;
export function initial() {
  return {
    tick: 0, players: [player(), player()] as [Player, Player],
    result: null as null | 'p1' | 'p2' | 'draw'
  };
}
export type State = ReturnType<typeof initial>;
export const snapshot = (s: State) => structuredClone(s);
export const restore = snapshot;

export function checksum(s: State) {
  const data = JSON.stringify([config, s.tick, s.result, s.players.map(p =>
    [p.action, p.remaining, p.score, p.escape, p.held, p.queued])]);
  let hash = 2166136261;
  for (const char of data) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function enter(p: Player, action: Action, remaining = 0) {
  p.action = action;
  p.remaining = remaining;
  p.escape = 0;
  p.queued = false;
}

function advance(p: Player, input: Input) {
  const { held, pressed, released } = input;
  p.held = held;
  if (p.action === 'raised') {
    if (pressed & SLAM) enter(p, 'slamming', config.slam);
    else if (pressed & TAP) enter(p, 'tapping', config.tap);
  } else if (p.action === 'tapping' && (pressed & SLAM) && (released & TAP)) {
    enter(p, 'slamming', config.slam);
  }
  switch (p.action) {
    case 'tapping':
    case 'tap':
    case 'slam': {
      const button = p.action === 'slam' ? SLAM : TAP;
      if (!(held & button) || (released & button)) enter(p, 'lifting', config.lift);
      else if (p.action === 'tapping' && --p.remaining === 0) enter(p, 'tap');
      break;
    }
    case 'slamming':
      p.queued ||= !(held & SLAM) || !!(released & SLAM);
      if (--p.remaining === 0) return true;
      break;
    case 'locked':
      p.queued ||= !(held & SLAM) || !!(released & SLAM);
      if (--p.remaining === 0) {
        if (p.queued) enter(p, 'lifting', config.lift);
        else enter(p, 'slam');
      }
      break;
    case 'pinned':
      if (pressed) p.escape++;
      break;
    case 'lifting':
    case 'reset':
    case 'clash':
      if (--p.remaining === 0) enter(p, 'raised');
  }
  return false;
}

function grounded(p: Player) {
  return p.action === 'tap' || p.action === 'locked' || p.action === 'slam';
}

export function step(previous: State, inputs: Pair) {
  const state = snapshot(previous);
  if (state.result) return state;
  const players = state.players;
  const impacts = players.map((p, i) => advance(p, inputs[i]));
  if (impacts.every(Boolean)) {
    players.forEach(p => enter(p, 'clash', config.clash));
  } else {
    const index = impacts.indexOf(true);
    if (index >= 0) {
      const attacker = players[index], target = players[1 - index];
      const queued = attacker.queued;
      if (grounded(target)) {
        enter(attacker, 'pinning');
        enter(target, 'pinned');
        if (previous.players[index].score >= config.win) {
          state.result = index === 0 ? 'p1' : 'p2';
        }
      } else enter(attacker, 'locked', config.lock);
      attacker.queued = queued;
    } else if (players.some((p, i) => p.escape >= config.escape ||
      (p.action === 'pinning' && (p.queued || !(p.held & SLAM) || (inputs[i].released & SLAM))))) {
      players.forEach(p => enter(p, 'reset', config.reset));
    }
  }
  for (const p of players) {
    if (p.score < config.win && (grounded(p) || p.action === 'pinning')) p.score++;
  }
  state.tick++;
  return state;
}

export function replay(history: Pair[], start = initial()) {
  return history.reduce(step, snapshot(start));
}
