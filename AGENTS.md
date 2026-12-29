# THUMBS — standing instructions for implementation agents

## Scope and authority

- THUMBS is a separate original mobile browser game, not Deadhand.
- Read DESIGN.md, ARCHITECTURE.md, ROADMAP.md and README.md before making architectural or gameplay changes.
- Follow the user's current instructions first. DESIGN.md is the gameplay source of truth; ARCHITECTURE.md describes the intended architecture; ROADMAP.md defines phase gates. Preserve the distinction between confirmed rules, proposed defaults and open questions.
- Do not silently promote an assumption into a permanent design decision. For a reversible prototype detail, use a named configuration or documented temporary convention; ask before changing confirmed mechanics or making consequential product decisions.
- Keep the scope small: one thumb per player, two logical actions, ten seconds of cumulative scoring. No health, stamina, directional combat, combo systems, special moves, characters, accounts, ranking, monetization, or complex physics unless explicitly requested.
- Implement only the authorized phase. First build a mobile-playable Canvas prototype; do not implement full networking, polished 3D, or production deployment prematurely.

## Architecture invariants

1. Simulation is pure deterministic, platform-independent TypeScript, with a fixed 60 Hz tick rate and integer scoring (600 ticks to win). Both players' inputs are resolved together from a common pre-tick state. No player-slot bias.
2. No DOM, renderer, wall-clock, network, audio, device APIs, or global mutable randomness in the simulation. State is fully serializable, including action timers, previous inputs, escape progress, score, match status and any deterministic RNG state.
3. Expose an explicit step, snapshot/restore and state/hash API. Snapshots must be independent copies. Replaying identical inputs from identical state must give identical results.
4. Keep rendering, effects and device-input interpretation outside simulation. The renderer cannot change authoritative gameplay state. Prefer finite-state rules and integer frame counters over physics.
5. Capture canonical tick-indexed inputs, not raw browser events, for replay and rollback. Preserve short presses and avoid browser auto-repeat creating escape credit.
6. Network later: two equivalent peers, redundant frame-indexed input history, direct WebRTC when feasible, TURN fallback, WebSocket room signaling, bounded rollback, time sync, diagnostics and desync handling. Reliable control is separate from time-sensitive inputs. Never expose permanent TURN secrets or assume peer-to-peer is cheat-proof.
7. No unnecessary platform-specific dependencies in shared packages. Keep APIs small, explicit and testable in Node and browser.

## Mobile and UX

- Portrait-first is a proposed layout. Touch and hold taps; swipe down and hold slams; lifting releases; fresh rapid taps escape pins.
- Prioritize immediate local feedback. Classify the gesture during a bounded provisional startup; do not allow free tap-to-slam conversions after a tap is grounded.
- Use Pointer Events, capture, scoped touch-action, cleanup on cancellation and blur, safe areas and physical-device testing. Do not disable normal browser interaction globally.
- Keyboard fallback and optional visible buttons for non-touch platforms; controller support planned. All adapters emit the same logical input contract. Account for gesture latency and device differences.
- Use accessible status text and distinguish players by more than color. Use original placeholder graphics.

## Engineering and verification

- Prefer simple, readable TypeScript, strict typing, explicit frame counts and named configuration values.
- Add deterministic unit tests for each rule and boundary; test simultaneous events with player slots swapped. Record replay fixtures when fixing bugs.
- Maintain documented tick semantics, input encoding and protocol/version compatibility. Test snapshot immutability, restoration, replay and eventual network loss/reordering.
- Run relevant tests, type checks and builds. When feasible exercise the UI at mobile viewport sizes; distinguish emulation from physical-device testing. Report failures honestly and do not claim unperformed checks.
- Avoid unrelated edits, infrastructure provisioning, paid services, third-party accounts or deployment without authorization. Do not commit secrets.
- Update README with actual commands; record implementation assumptions, checks and next work. Do not create a new repository remotely or publish the project unless asked.
