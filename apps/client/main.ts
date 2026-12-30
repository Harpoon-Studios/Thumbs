import { tutorial, tutorialSpeed, demonstration } from './tutorial';
import { Online, hasSeat, tutorialReporter } from './online';
import { colors } from './skins';
import { arena } from './arena';
import { practiceOpponent } from './practice';
import { config, initial, step, TAP, SLAM, type Pair } from '@thumbs/simulation';
import { Controls } from './input';

const canvas = document.querySelector('canvas')!;
const confettiCanvas = document.querySelector<HTMLCanvasElement>('#confetti')!;
const ctx = canvas.getContext('2d')!;
let mode = 0;
const menu = document.querySelector('nav')!;
const comparison = document.querySelector<HTMLElement>('#compare')!;
const touch = matchMedia('(pointer:coarse)').matches;
if (!touch) {
  const [tap, slam] = comparison.querySelectorAll('span');
  tap.textContent = 'Hold Z or Tap';
  slam.textContent = 'Hold X or Slam';
}
const status = document.querySelector('output')!;
const controls = [new Controls(), new Controls()];
const history: Pair[] = [];
let state = initial();
let render: Awaited<ReturnType<typeof arena>> | undefined;
let online: Online | undefined;
const panel = document.querySelector('aside')!;
const join = document.querySelector<HTMLButtonElement>('#join')!;
const share = document.querySelector<HTMLButtonElement>('#share')!;
const copy = document.querySelector<HTMLButtonElement>('#copy')!;
const link = document.querySelector('input')!;
const menuButton = document.querySelector<HTMLButtonElement>('#menu')!;
const restartButton = document.querySelector<HTMLButtonElement>('#restart')!;
const invited = () => new URLSearchParams(location.hash.slice(1)).has('room');
let connectionStatus = '';
let inputTick = 0;
const continueButton = document.querySelector<HTMLButtonElement>('#continue')!;
const match = document.querySelector<HTMLElement>('#match')!;
const pickers = document.querySelectorAll<HTMLButtonElement>('#skins button');
const ready = document.querySelector<HTMLButtonElement>('#ready')!;
const reject = document.querySelector<HTMLButtonElement>('#reject')!;
const skins = [0, 1];

continueButton.onclick = () => {
  continueButton.hidden = true;
  match.hidden = false;
};

function lobby() {
  clear();
  inputTick = 0;
  state = initial();
  history.length = 0;
  practice = practiceOpponent();
  match.hidden = false;
  panel.hidden = mode !== 2 || !!online?.paired;
  if (online) skins[1-online.slot] = 1-online.slot;
}

function start() {
  clear();
  match.hidden = panel.hidden = true;
}

pickers.forEach((button, i) => {
  button.onclick = () => {
    if (match.hidden || state.result || online?.locked) return;
    const slot = online?.slot ?? i;
    skins[slot] = (skins[slot] + 1) % colors.length;
  };
});
ready.onclick = () => {
  if (state.result) {
    if (online) online.rematch(true);
    else lobby();
  } else if (online) online.choose(skins[online.slot]);
  else start();
};
reject.onclick = () => online?.rematch(false);

function connect() {
  online?.close(false);
  join.hidden = true;
  online = new Online(message => {
    connectionStatus = message;
    panel.hidden = false;
    if (online && !online.active && !state.result) match.hidden = false;
    if (online && !online.active && !message.includes('Connecting') && !message.includes('Waiting')) {
      join.textContent = 'Rejoin';
      join.hidden = false;
    }
  }, () => {
    skins[1-online!.slot] = online!.remoteSkin!;
    start();
  }, url => {
    link.value = url;
    share.hidden = !navigator.share;
    copy.hidden = false;
    if (!navigator.clipboard) link.hidden = false;
  }, lobby);
}
const quick = document.querySelector<HTMLButtonElement>('#quick')!;
let report: ReturnType<typeof tutorialReporter> | undefined;
quick.onclick = () => {
  report = tutorialReporter();
  mode = 3;
  restart();
};
join.onclick = () => {
  quick.hidden = true;
  connect();
};
share.onclick = () => navigator.share({title:'THUMBS',url:link.value}).catch(()=>{});
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(link.value);
    copy.textContent = 'Copied';
  } catch {
    link.hidden = false;
    link.select();
  }
};
let practice = practiceOpponent();
let last = performance.now(), elapsed = 0;

function clear() {
  controls.forEach(c => c.clear());
  last = performance.now();
  elapsed = 0;
}
const tutorialKey = 'thumbs.tutorial.v1';
const instructions = document.querySelector<HTMLElement>('.instructions')!;
const goal = document.querySelector<HTMLProgressElement>('#goal')!;
let celebration: { start: number; lesson: number; final: boolean } | undefined;
function stopCelebration() {
  celebration = undefined;
  confettiCanvas.hidden = true;
  instructions.classList.remove('celebrating');
}
let matchStart: number | undefined;
const burstPeriod = 2.5;
function confetti(seconds: number) {
  const w = confettiCanvas.clientWidth, h = confettiCanvas.clientHeight;
  if (confettiCanvas.width !== w || confettiCanvas.height !== h) {
    confettiCanvas.width = w;
    confettiCanvas.height = h;
  }
  const ctx = confettiCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  const colors = ['#ff5470', '#ffad53', '#ffec67', '#59efbc', '#55bfff', '#c284ff'];
  for (let corner = 0; corner < 4; corner++) {
    for (let i = 0; i < 24; i++) {
      const t = seconds - i % 6 * .035;
      if (t < 0) continue;
      const angle = .2 + (i * 7 % 23) / 23 * 1.1;
      const speed = .45 + (i * 13 % 19) / 30;
      const x = Math.cos(angle) * speed * t * w;
      const y = Math.sin(angle) * speed * t * h;
      ctx.save();
      ctx.translate(corner % 2 ? w - x : x, (corner >= 2 ? h - y : y) + t*t*h*.4);
      ctx.rotate(t * (i - 12));
      ctx.globalAlpha = Math.min(1, (1.25 - seconds) * 4);
      ctx.fillStyle = colors[(i + corner) % colors.length];
      ctx.fillRect(-3, -5, 6, i % 3 ? 10 : 5);
      ctx.restore();
    }
  }
}
let guide: ReturnType<typeof tutorial> | undefined;
function seenTutorial(save = false) {
  try {
    if (save) localStorage.setItem(tutorialKey, '1');
    return localStorage.getItem(tutorialKey) === '1';
  } catch {
    return false;
  }
}
const narrator = document.querySelector('dialog')!;
const speech = document.querySelector<HTMLElement>('#speech')!;
const nextTalk = document.querySelector<HTMLButtonElement>('#nextTalk')!;
let lines: ReturnType<ReturnType<typeof tutorial>['dialogue']> = [];
let demoStart = 0;
let performanceClip: ReturnType<typeof demonstration> | undefined;
const playDemo = document.querySelector<HTMLButtonElement>('#playDemo')!;
let playMotion = false;
playDemo.onclick = () => {
  playMotion = true;
  demoStart = performance.now();
  playDemo.hidden = true;
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function nextLine() {
  const line = lines.shift();
  if (!line) {
    narrator.close();
    clear();
    return;
  }
  speech.textContent = line.text;
  narrator.dataset.focus = line.focus;
  demoStart = performance.now();
  performanceClip = line.focus === 'tap' || line.focus === 'slam' ? demonstration(line.focus) : undefined;
  playMotion = !reducedMotion.matches;
  playDemo.hidden = !performanceClip || playMotion;
  nextTalk.textContent = lines.length ? 'Next' : 'Let’s wrestle!';
}
function introduceLesson() {
  if (!guide) return;
  clear();
  report?.(guide.lesson);
  comparison.dataset.move = guide.lesson === 1 ? 'intro' : guide.lesson === 2 ? 'slam' : 'tap';
  lines = guide.dialogue();
  nextLine();
  narrator.showModal();
}
nextTalk.onclick = nextLine;
document.querySelector<HTMLButtonElement>('#skipTalk')!.onclick = () => narrator.close();
narrator.onclose = clear;

function restart() {
  document.body.dataset.mode = String(mode);
  document.querySelector(mode === 3 ? '.stage' : 'main')!.append(instructions);
  menu.hidden = true;
  document.body.classList.remove('menu');
  guide = mode === 3 ? tutorial(touch) : undefined;
  online?.close();
  online = undefined;
  inputTick = 0;
  panel.hidden = mode !== 2;
  share.hidden = copy.hidden = link.hidden = true;
  copy.textContent = 'Copy Link';
  restartButton.hidden = !!guide || !panel.hidden;
  continueButton.hidden = true;
  match.hidden = !!guide;
  if (guide || mode === 0) skins[1] = 1;
  menuButton.textContent = guide ? 'Skip' : panel.hidden ? 'Menu' : 'Leave';
  clear();
  state = initial();
  render?.(state);
  practice = practiceOpponent();
  history.length = 0;
  showMode();
  introduceLesson();
  if (!panel.hidden) {
    join.textContent = 'Join Match';
    connectionStatus = 'Join your friend’s match';
    join.hidden = !invited();
    quick.hidden = join.hidden || seenTutorial() || hasSeat();
    if (!invited()) connect();
  }
}
function showMode() {
  document.querySelectorAll<HTMLButtonElement>('[data-slot="1"]').forEach(b => {
    b.hidden = mode !== 1;
  });
}
function finishPreview(outcome: 'complete' | 'skipped') {
  narrator.close();
  stopCelebration();
  report?.(outcome);
  report = undefined;
  seenTutorial(true);
  mode = 2;
  restart();
  quick.hidden = true;
  connectionStatus = outcome === 'complete' ? 'Tutorial complete! Join your friend’s match' : 'Join your friend’s match';
}

function showMenu() {
  if (report) return finishPreview('skipped');
  stopCelebration();
  if (guide) seenTutorial(true);
  guide = undefined;
  online?.close();
  online = undefined;
  if (invited()) window.history.replaceState(null, '', location.pathname + location.search);
  clear();
  menu.hidden = false;
  document.body.classList.add('menu');
  const first = menu.querySelector<HTMLButtonElement>(seenTutorial() ? '[data-mode="0"]' : '[data-mode="3"]')!;
  menu.querySelector('small')!.after(first);
}
menu.querySelectorAll('button').forEach(button => {
  button.onclick = () => {
    mode = Number(button.dataset.mode);
    restart();
  };
});
if (invited()) {
  mode = 2;
  restart();
} else showMenu();
menuButton.onclick = showMenu;
restartButton.onclick = restart;
window.onblur = clear;
document.onvisibilitychange = clear;
window.onpagehide = clear;

function key(event: KeyboardEvent) {
  if (state.result || !match.hidden || !menu.hidden || !render || narrator.open || celebration) return;
  const index = ['KeyZ','KeyX','KeyN','KeyM'].indexOf(event.code);
  if (index === 1 && guide?.lesson === 1) return;
  if (index < 0 || (index > 1 && mode !== 1) || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  controls[index >> 1].key(index % 2 ? SLAM : TAP, event.type === 'keydown', event.repeat);
}
window.onkeydown = window.onkeyup = key;
document.querySelectorAll<HTMLElement>('main, section button').forEach(button => {
  const c = controls[Number(button.dataset.slot ?? 0)];
  // Safari can still invoke its text loupe on repeated touches despite user-select: none.
  button.addEventListener('touchstart', event => {
    if (event.cancelable) event.preventDefault();
  }, { passive: false });
  button.oncontextmenu = e => e.preventDefault();
  button.onpointerdown = e => {
    if (!match.hidden || !render || celebration || e.button !== 0) return;
    if (state.result) {
      if (!continueButton.hidden && button.tagName === 'MAIN') continueButton.click();
      return;
    }
    if (c.start(e.pointerId, e.clientX, e.clientY, inputTick, button.textContent!.startsWith('Slam'))) {
      button.setPointerCapture(e.pointerId);
    }
  };
  button.onpointermove = e => {
    if (button.tagName === 'MAIN') c.move(e.pointerId, e.clientX, e.clientY, inputTick);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = e => c.end(e.pointerId);
});

const loading = document.querySelector<HTMLElement>('#loading')!;
arena(canvas).then(drawScene => {
  render = drawScene;
  loading.hidden = true;
}).catch(error => {
  console.error(error);
  loading.textContent = 'Arena unavailable. Check WebGL and reload.';
});

function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const scale = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0,0,w,h);
  if (!render) return;
  const focus = narrator.open ? narrator.dataset.focus : undefined;
  const clip = narrator.open ? performanceClip : undefined;
  const seconds = (performance.now() - demoStart) / 1000;
  if (clip) {
    const frame = !playMotion ? clip.pose : Math.floor(seconds * config.hz * .5) % clip.frames.length;
    render(clip.frames[frame], { animate: playMotion, footer: narrator.offsetHeight });
  } else {
    render(state, narrator.open ? { animate: !reducedMotion.matches, footer: 0 } : undefined, online?.slot, skins);
  }
  const labels: string[] = [];
  const lesson = celebration?.lesson ?? guide?.lesson;
  if (lesson !== 1) {
    ctx.fillStyle = '#101925df';
    ctx.fillRect(0, 0, w, 110);
    const demo = focus === 'race' ? reducedMotion.matches ? 1 : Math.min(1, (performance.now() - demoStart) / 1700) : 0;
    state.players.forEach((p, i) => {
      const color = i ? '#79e5de' : '#ffad53';
      const x = w * (i ? .75 : .25);
      const score = focus === 'race' ? Math.round(config.win * demo * (i ? .72 : 1)) : p.score;
      const label = clip ? 'DEMO' : focus === 'race' ? !i && demo === 1 ? 'WINNER!' : 'DEMO' :
        focus === 'escape' && !i ? `Escape 0/${config.escape}` : p.action === 'pinned' ? `Escape ${p.escape}/${config.escape}` :
        p.action + (p.remaining ? ` · ${p.remaining}` : '');
      labels.push(`P${i+1} ${p.action}`);
      ctx.textAlign = 'center';
      ctx.fillStyle = color;
      ctx.font = 'bold 14px system-ui';
      ctx.fillText(online && i === online.slot ? `P${i+1} · YOU` : i ? mode && !guide ? 'P2' : 'P2 · BOT' : 'P1', x, 23);
      ctx.font = 'bold 26px system-ui';
      ctx.fillText((score / config.hz).toFixed(2) + ' s', x, 54);
      ctx.fillStyle = '#34465a';
      ctx.fillRect(x-w*.2, 64, w*.4, 7);
      ctx.fillStyle = color;
      ctx.fillRect(x-w*.2, 64, w*.4*score/config.win, 7);
      ctx.font = 'bold 15px system-ui';
      ctx.fillText(label.toUpperCase(), x, 94);
    });
    if (focus === 'score' || focus === 'race' || focus === 'escape') {
      ctx.strokeStyle = '#ffbd74';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(5, 5, (focus === 'escape' ? w/2 : w) - 10, focus === 'escape' || focus === 'race' ? 100 : 74, 12);
      ctx.stroke();
    }
  }
  goal.hidden = lesson !== 1 && lesson !== 2;
  if (!goal.hidden) goal.value = celebration ? 1 : guide!.fraction;
  comparison.hidden = !guide || !!clip || lesson === 4;
  if (narrator.open) {
    const bounds = canvas.getBoundingClientRect();
    const top = bounds.top + 112;
    const bottom = bounds.bottom - 6;
    narrator.style.maxWidth = `${bounds.width - 16}px`;
    narrator.style.maxHeight = `${Math.min(bottom - top, clip ? window.innerHeight * .45 : Infinity)}px`;
    narrator.style.top = `${clip ? bottom - narrator.offsetHeight : top}px`;
  }
  const now = performance.now();
  const finished = !guide && menu.hidden && (state.result === 'p1' || state.result === 'p2');
  matchStart = finished ? matchStart ?? now : undefined;
  const burst = celebration ? (now - celebration.start) / 1000 :
    matchStart === undefined ? undefined : ((now - matchStart) / 1000) % burstPeriod;
  confettiCanvas.hidden = reducedMotion.matches || burst === undefined || burst >= 1.25;
  if (!confettiCanvas.hidden && burst !== undefined) confetti(burst);
  if (!guide && state.result && match.hidden && continueButton.hidden) {
    continueButton.hidden = false;
    clear();
    restartButton.hidden = true;
  }
  if (!match.hidden) {
    const result = state.result;
    const offer = online?.offer;
    const paired = !!online?.paired;
    if (paired || result) panel.hidden = true;
    document.querySelector<HTMLElement>('#skins')!.hidden = !!result;
    pickers.forEach((button, i) => {
      const slot = online?.slot ?? i;
      button.hidden = i === 1 && mode !== 1;
      button.disabled = !!online?.locked;
      button.style.color = '#'+colors[skins[slot]].toString(16).padStart(6,'0');
      const label = mode === 1 ? `P${i+1} Skin` : 'Skin';
      if (button.textContent !== label) button.textContent = label;
    });
    reject.hidden = !result || offer !== 'received' || !paired;
    ready.hidden = mode === 2 && !paired || offer === 'declined';
    ready.disabled = !render || (result ? offer === 'sent' : !!online?.locked);
    const label = result ? offer === 'received' ? 'Accept rematch' : 'Rematch' : online?.locked ? 'Ready ✓' : 'Ready';
    if (ready.textContent !== label) ready.textContent = label;
    restartButton.hidden = true;
  } else if (!guide && mode !== 2 && !state.result) restartButton.hidden = false;
  const waiting = online?.locked ? 'Waiting for opponent to ready up' : online?.remoteSkin !== undefined ? 'Opponent ready' : 'Choose your skin';
  const outcome = state.result === 'draw' ? 'Draw' : state.result?.toUpperCase() + ' wins';
  const response = online?.offer === 'sent' ? 'Rematch offered' : online?.offer === 'received' ? 'Opponent offered a rematch' :
    online?.offer === 'declined' ? 'Rematch declined' : '';
  const message = !match.hidden && state.result ? [outcome, online && !online.paired ? connectionStatus : response].filter(Boolean).join(' · ') :
    !match.hidden && (mode !== 2 || online?.paired) ? waiting : celebration ? celebration.final ? 'Tutorial complete!' : `Lesson ${celebration.lesson} complete!` : guide ? `${guide.lesson}/${report ? 3 : 4} · ${guide.prompt()}` : mode === 2 && !online?.active ? connectionStatus :
    state.result ? state.result === 'draw' ? 'Draw' : state.result.toUpperCase() + ' wins'
    : online ? online.summary + ' · ' + labels.join(' / ') : labels.join('   /   ');
  const hint = document.querySelector<HTMLElement>('main small')!;
  const tip = celebration ? celebration.final && !report ? 'You won the match!' : celebration.lesson === 3 ? 'You broke free!' : '2.00 / 2 s' : guide && guide.lesson < 3 ? guide.progress() : guide ? guide.lesson === 3 ? 'Four fresh taps to escape.' : 'First to 10 seconds total wins.' : 'Hold to tap · Swipe down to slam · Tap 4× to escape';
  hint.hidden = !continueButton.hidden;
  if (hint.textContent !== tip) hint.textContent = tip;
  if (status.textContent !== message) status.textContent = message;
}

function frame(now: number) {
  if (celebration && now - celebration.start >= (reducedMotion.matches ? 650 : 1250)) {
    const final = celebration.final;
    stopCelebration();
    if (final && report) finishPreview('complete');
    else if (final) showMenu();
    else {
      state = initial();
      render?.(state);
      history.length = 0;
      introduceLesson();
    }
  }
  if (online?.remoteSkin !== undefined && !state.result) skins[1-online.slot] = online.remoteSkin;
  if (render && menu.hidden && match.hidden && !celebration && !narrator.open && !document.hidden && !state.result) {
    if (now-last > 250) clear();
    else elapsed += Math.max(0, now-last);
    const tickDuration = () => 1000/config.hz / (guide && guide.lesson !== 4 ? tutorialSpeed(state) : 1);
    let duration = tickDuration();
    while (elapsed >= duration && !state.result) {
      inputTick++;
      if (mode === 2) {
        if (online?.active) state = online.update(()=>controls[0].sample()) ?? state;
        elapsed -= duration;
        continue;
      }
      const human = controls[0].sample();
      const inputs: Pair = [guide ? guide.playerInput(human) : human, guide ? guide.opponent(state) : mode ? controls[1].sample() : practice(state)];
      history.push(inputs);
      state = step(state, inputs);
      if (guide) {
        const progress = guide.advance(state);
        if (progress === 'pause') {
          introduceLesson();
          break;
        }
        if (progress === 'complete' || progress === 'next') {
          const final = progress === 'complete' || (!!report && guide.lesson === 4);
          celebration = { start: now, lesson: progress === 'complete' ? 4 : guide.lesson - 1, final };
          instructions.classList.add('celebrating');
          clear();
          break;
        }
        if (progress === 'retry') {
          state = initial();
          render?.(state);
          history.length = 0;
        }
      }
      elapsed -= duration;
      duration = tickDuration();
    }
  }
  last = now;
  if (menu.hidden && render) draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
