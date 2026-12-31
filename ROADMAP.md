# THUMBS — phased development roadmap

Implement one increment at a time. Stop and playtest before expanding scope. Frame/gesture values are configurable prototype defaults, not final balance. All phases are planned, none implemented yet.

## Phase 0 — Repository and decision baseline

- Review the six starter docs. Scaffold minimal TypeScript workspace, strict config, test runner and Vite client; no game engine or hosted services.
- Document exact tick and input semantics, including provisional design decisions. Establish repeatable build/test/dev commands and README.
- Gate: dependency graph keeps pure simulation independent from browser; project builds and test harness runs.

## Phase 1 — Mobile-playable local Canvas prototype (first milestone)

- Implement deterministic two-player finite-state simulation with 600-tick finisher threshold, startup/hold/release, missed-slam lockout and continued hold, pin/counter-pin, clashes, mashing escape, simultaneous scoring and result.
- Implement complete snapshot/restore/hash API and input history/replay fixture.
- Configure frame values and escape threshold centrally; lock in provisional tick ordering with tests, not hardcoded unreviewable rules.
- Canvas2D visualization: raised/grounded/slamming/pinned thumbs, visible startup and forced commitment, pin progress, score time/progress, clear clash and terminal result, reset.
- Mobile touch/hold, swipe/down/hold, release, fresh rapid taps; test gesture deadline, sub-tick events, focus/cancel, multitouch/repeat and safe-area touch zone. Keyboard and non-touch buttons; optional controllers later.
- Local two-player keyboard test mode and mobile practice against a simple scripted/test opponent (not a full single-player mode). Keep opponent simple and reproducible; scenario/reset controls for pin, clash and punish debugging as needed.
- Use fixed ticks independent from render, no hidden DOM or physics in simulation.
- Gate: a user can play through tap, hold, slam, counter-slam, escape and win on a mobile viewport with touch; two locally controlled players can exercise all rules. Automated tests, typecheck and production client build pass. Test actual iOS Safari and Android Chrome when available; record untested devices explicitly. No internet multiplayer or Three.js yet.
- Designer review: tune timing, escape threshold, score pace and gesture feel; resolve open decisions in DESIGN.md or log temporary choices.

## Phase 2 — Deterministic rollback and simulated network

- Build rollback session with prediction, pre-tick snapshot ring, input history, replay, confirmation, bounded speculative window and desync checks.
- Add a local transport emulator; no actual network required. Implement frame-indexed inputs, acknowledgments, redundancy and handling of loss, reordering, duplicate data, drift and prediction mismatches.
- Add debug HUD (RTT estimate, delay, predicted and confirmed ticks, rollback frequency/depth, packet observations, simulation cost).
- Test latency matrices (e.g. zero, 50/100/200 ms RTT with jitter/loss), including both asymmetric paths and bursts. Verify every confirmed result equals reference replay.
- Gate: intentional late mismatched inputs replay correctly; final states converge; no duplicate effects or slot bias; prediction cap and unrecoverable gaps are handled; latency feels acceptable in local emulation. Revisit max window and input delay before online work.

## Phase 3 — Internet P2P MVP

- Add protocol/version validation, WebSocket room code/invite flow, signaling with offer/answer and ICE candidate exchange, native WebRTC data channels.
- Integrate reliable control and unordered partially reliable input channels with the same rollback transport abstraction.
- Configure authorized STUN and TURN, secure credential provisioning, signaling HTTPS/WSS, retries/abort, membership validation and cleanup. Obtain approval before paid or hosted services.
- Add ready/start frame handshake, match config agreement, peer quality metrics and disconnect/background behavior.
- Verify real devices on same LAN, different Wi-Fi/cellular, and forced TURN relay; record the selected candidate pair type with WebRTC stats and avoid collecting raw addresses unnecessarily. Test network switching and failures.
- Gate: two players can join by code/link, finish/rematch under direct and relay paths, and obtain the same confirmed outcome without a live game simulation server. No silent desync or stuck input.

## Phase 4 — Competitive feel and presentation

- Replace/augment Canvas with Three.js, original rigged Blender hand assets (GLB), state-driven animation, polish and rollback-aware sound/particles.
- Test mobile frame rates, GPU/memory/battery, touch ergonomics, screen layout, high refresh, gesture fairness versus keyboard/gamepad, clash telegraph and visual correction smoothing. Add controller support and optional PWA installation if justified.
- Tune latency/reset/escape balance, input delay and frame pacing from real measurements. Add accessible tutorial/controls and readable connection quality indicators.
- Gate: gameplay remains simulation-equivalent to Canvas; rollback/validation tests still pass; aesthetic polish does not introduce authoritative animation or collision behavior.

## Phase 5 — Optional release features (not committed)

Public matchmaking, rematches, account/ranked integrity, replays, abuse/anti-cheat policies, privacy modes, infrastructure monitoring, deployment and distribution. Choose based on playtesting and release goals. For ranked play consider server-side verification rather than trusting peer scores. Keep the project browser-first unless explicitly changed.

## Definition of done for each phase

Record what changed, actual test/build commands and results, manual checks and limitations, design assumptions, unresolved questions, and next recommended milestone. Update docs to reflect decisions. Do not call a phase complete with known gate failures; avoid scope creep.
