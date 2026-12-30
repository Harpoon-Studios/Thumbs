import { TAP, SLAM, type State } from '../../packages/simulation/index.ts';

const REACTION = 18;
const DODGE_DELAY = [15, 9, 21];
const ESCAPE_INTERVAL = 12;

export function practiceOpponent() {
  let observed = '';
  let since = 0;
  let attack = 0;
  let releaseAt = 0;
  let readyAt = 24;
  let turn = 0;

  return ({ tick, players: [human, bot] }: State) => {
    if (observed !== human.action) {
      observed = human.action;
      since = tick;
    }
    const reacted = tick - since >= REACTION;
    let held = bot.held;
    if (human.action === 'slamming' && tick === since) attack++;
    if (bot.action === 'pinned') {
      held = (tick - since + 1) % ESCAPE_INTERVAL === 0 ? TAP : 0;
    } else if (bot.action === 'raised') {
      held = 0;
      if (tick >= readyAt && human.action !== 'slamming') {
        const vulnerable = ['tap', 'locked', 'slam'].includes(human.action);
        held = (vulnerable && reacted) || turn % 4 === 3 ? SLAM : TAP;
        releaseAt = tick + [42, 67, 29, 54][turn % 4];
        turn++;
      }
    } else if (bot.action === 'pinning') {
      held = SLAM;
    } else if (bot.action === 'lifting' || bot.action === 'reset' || bot.action === 'clash') {
      held = 0;
      readyAt = tick + REACTION;
    } else if (tick >= releaseAt || (human.action === 'slamming' && tick - since >= DODGE_DELAY[(attack - 1) % DODGE_DELAY.length])) {
      held = 0;
    }
    return { held, pressed: held & ~bot.held, released: bot.held & ~held };
  };
}
