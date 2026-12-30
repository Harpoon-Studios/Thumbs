import { config, TAP, SLAM, initial, step, type State, type Input } from '../../packages/simulation/index.ts';

// Slow transitions only. Scoring and escape inputs run at normal speed.
export function tutorialSpeed({ players }: State) {
  return players.some(p => ['tapping', 'slamming', 'lifting', 'reset', 'clash', 'locked'].includes(p.action))
    ? 0.5 : 1;
}

export function tutorial(touch: boolean) {
  let lesson = 1;
  const goal = 2 * config.hz;
  let ticks = 0;
  let escaped = false;
  let escapePending = false;

  let pinned = false;
  let halfway = false;
  let heldTapTicks = 0;
  let roundSlams = 0;
  let pinTicks = 0;

  let message = '';
  const hold = touch ? 'Touch and hold' : 'Hold Z or Tap';
  const slam = touch ? 'Swipe down quickly and hold' : 'Hold X or Slam';
  const release = touch ? 'Lift your finger' : 'Release the key or button';

  function dialogue() {
    const line = (focus: 'tap' | 'slam' | 'score' | 'race' | 'escape', text: string) => ({ focus, text });
    if (lesson === 1) return [
      line('tap', `Welcome to the ring! I’m Mack the Knuckle. Watch that orange thumb! ${hold} still for two seconds. Every moment on the mat fills your bar!`)
    ];
    if (lesson === 2) return [
      line('slam', `Time for the slam! ${slam} while the bot’s down. You’ll pin it and freeze its clock. Give me two seconds of pin time!`)
    ];
    if (lesson === 3 && pinned) return [
      line('escape', `You’re pinned! Your clock’s frozen. ${touch ? 'Lift, then tap' : 'Release, then press Z or X'} ${config.escape} times to break free. Let’s hear it for the comeback!`)
    ];
    if (lesson === 3) return [
      line('tap', `Now you’re the one under the lights! ${hold} until the bot slams you. Trust me, champ. I’ve got a plan!`)
    ];
    return [
      line('score', 'It’s main event time! Watch those clocks. Every second on the mat counts. Lift up and your clock stops, but you keep every tick!'),
      line('race', 'First to ten seconds total wins! Watch that orange bar go! Now get in there and make it yours!')
    ];
  }

  function opponent({ tick, players: [you, bot] }: State) {
    let held = 0;
    if (lesson === 2) {
      held = bot.action === 'reset' ? 0 : TAP;
      if (bot.action === 'pinned' && !escaped) {
        const remaining = config.escape - bot.escape;
        held = halfway && !bot.held ? TAP : 0;
        escapePending = held === TAP && remaining === 1;
      }
    }
    if (lesson === 3 && (bot.action === 'slamming' || bot.action === 'pinning' ||
      (bot.action === 'raised' && you.action === 'tap'))) held = SLAM;
    if (lesson === 4) {
      // Short taps between up to two counters to sustained holds.
      held = tick % (4 * config.hz) < config.hz * .75 && bot.action !== 'reset' ? TAP : 0;
      if (bot.action === 'raised' && heldTapTicks > config.hz && roundSlams < 2) {
        held = SLAM;
        roundSlams++;
      } else if (bot.action === 'slamming' || bot.action === 'pinning') {
        held = pinTicks < config.hz ? SLAM : 0;
      } else if (bot.action === 'locked' || bot.action === 'lifting') {
        held = 0;
      }
    }
    return { held, pressed: held & ~bot.held, released: bot.held & ~held };
  }

  function instruction({ players: [you, bot] }: State) {

    if (you.action === 'raised' && you.held) return `${release}, then try again.`;
    if (you.action === 'locked' || you.action === 'slam') {
      return you.held ? `Missed slam! ${release} to lift.` : 'Missed slam! Wait for your thumb to lift.';
    }
    if (you.action === 'clash') return 'Clash! Release and try again when both thumbs lift.';
    if (lesson === 3 && pinned && you.action === 'reset') return 'You broke free!';
    if (you.action === 'reset' || you.action === 'lifting') return 'Wait for your thumb to lift.';
    if (lesson === 1) {
      if (you.action === 'slamming') return `That’s a slam. ${release} and try a tap.`;
      return you.action === 'tap' ? 'Keep holding to score.' : `${hold} to score on the mat.`;
    }
    if (lesson === 2) {
      if (you.action === 'pinning') {
        return 'Keep holding to score while you pin the bot.';
      }
      if (you.action === 'slamming') return 'Keep holding until you pin the bot.';
      if (you.action === 'tap') return `Taps score. ${release}, then slam to pin.`;
      if (escaped) return `The bot escaped! ${slam.toLowerCase()} to pin again.`;
      return `${slam} to pin the bot.`;
    }
    if (you.action === 'pinned') {
      const remaining = config.escape - you.escape;
      const action = touch ? 'Tap' : 'Press Z or X';
      return `Score frozen! ${action} ${remaining} more ${remaining === 1 ? 'time' : 'times'} to escape.`;
    }
    if (you.action === 'pinning') return `You pinned the bot! ${release} and try a tap.`;
    if (you.action === 'slamming') return `That’s a slam. ${release} and try a tap.`;
    if (you.action === 'tap') return 'Keep holding. Let the bot pin you.';
    if (bot.action !== 'raised') return 'Let the bot recover, then hold a tap.';
    return `${hold}. The bot will pin you.`;
  }

  function playerInput(input: Input) {
    // Finish the scripted escape even if the player lifts at the halfway mark.
    if (lesson === 2 && halfway && !escaped) return { held: SLAM, pressed: 0, released: 0 };
    return input;
  }

  function advance(state: State) {
    const [you] = state.players;

    if (lesson === 1 && you.action === 'tap') ticks++;
    if (lesson === 2 && you.action === 'pinning' && (!halfway || escaped)) ticks++;
    if (escapePending && you.action === 'reset') escaped = true;
    escapePending = false;
    if (lesson === 4) {
      heldTapTicks = you.action === 'tap' ? heldTapTicks + 1 : 0;
      pinTicks = you.action === 'pinned' ? pinTicks + 1 : 0;
      if (state.result === 'p1') return 'complete';
      if (state.result) {
        heldTapTicks = roundSlams = pinTicks = 0;
        message = `Rematch! ${hold} to score.`;
        return 'retry';
      }
      if (state.players[1].action === 'slamming') message = `Incoming slam! ${release} to dodge.`;
      else if (you.action === 'pinned') message = instruction(state);
      else if (you.action === 'raised' && you.held) message = `${release}, then try again.`;
      else message = `First to 10 seconds wins. ${hold} to score!`;
      return 'continue';
    }
    if (lesson === 2 && !halfway && ticks === config.hz) {
      halfway = true;
    }
    if (lesson === 3 && !pinned && you.action === 'pinned') {
      pinned = true;
      message = instruction(state);
      return 'pause';
    }
    const done = lesson === 1 ? ticks >= goal :
      lesson === 2 ? escaped && ticks >= goal : pinned && you.action === 'raised';
    if (done) {
      lesson++;
      ticks = 0;
      pinned = false;
      message = lesson === 4 ? `First to 10 seconds wins. ${hold} to score!` : instruction(initial());
      return 'next';
    }
    if (state.result) {
      pinned = false;
      message = `${release}, then try again.`;
      return 'retry';
    }
    message = instruction(state);
    return 'continue';
  }

  function progress() {
    const action = lesson === 1 ? 'Tap' : 'Pin';
    return `${action} time ${(Math.min(ticks, goal) / config.hz).toFixed(2)} / 2 s`;
  }
  message = `${hold} to score on the mat.`;
  return { dialogue, playerInput, opponent, advance, progress, get fraction() { return Math.min(1, ticks / goal); }, prompt: () => message,
    get lesson() { return lesson; } };
}

// A separate, repeatable performance for the announcer. No live inputs or scores.
export function demonstration(move: 'tap' | 'slam') {
  const frames = [initial()];
  const attack = move === 'tap' ? TAP : SLAM;
  const start = config.tap + 6;
  const release = start + (move === 'tap' ? config.tap : config.slam) + 25;
  for (let tick = 0; tick < release + config.reset + 12; tick++) {
    const previous = frames[tick];
    const input = (slot: number, held: number) => {
      const old = previous.players[slot].held;
      return { held, pressed: held & ~old, released: old & ~held };
    };
    frames.push(step(previous, [
      input(0, tick >= start && tick < release ? attack : 0),
      input(1, move === 'slam' ? TAP : 0)
    ]));
  }
  return { frames, pose: release - 1 };
}
