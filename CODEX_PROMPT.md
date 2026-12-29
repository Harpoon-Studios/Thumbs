# Initial Codex prompt — local mobile-playable prototype

Copy the following prompt into the THUMBS repository's Codex session when ready to begin implementation.

---

We are building **THUMBS**, an original mobile-browser-first competitive two-player thumb wrestling game. This is unrelated to Deadhand. Read AGENTS.md, DESIGN.md, ARCHITECTURE.md, ROADMAP.md and README.md before writing code. Treat all confirmed rules as requirements, proposed defaults as configurable playtest values and open issues as explicit, reversible temporary decisions.

For this task, implement only ROADMAP phases 0 and 1: a minimal deterministic simulation and local, mobile-playable Canvas prototype. Do not implement WebRTC, signaling, actual multiplayer backend, 3D rendering, full rollback networking, online hosting, accounts, ranking or additional gameplay features yet. Design interfaces for future rollback, but don't prematurely implement the subsequent phases.

### Deliverables

1. Scaffold a lightweight strict-TypeScript workspace with an engine-independent simulation package, Vite browser client, automated test runner, and working documented commands.
2. Implement the confirmed rules in DESIGN.md: two players accumulate 10 seconds (600 scoring ticks at 60 Hz); held tap scores while unpinned; slower committed slam can pin grounded opponent and has mandatory grounded recovery on miss, extended by hold; counter-slams; simultaneous impact clash; pin transfers new score credit to pinner while freezing victim; fresh button mashing escapes; both can score while both tap.
3. Keep state fully serializable and tick-indexed. Implement snapshot, restore, checksum and deterministic replay test fixtures. Resolve interactions simultaneously and symmetrically. Document exact tick boundaries and temporary edge-case policy. Prefer named config for all provisional balance values.
4. Build a minimal Canvas2D UI, mobile portrait-first, with original abstract thumbs, readable scores, action/lockout/pin/reset indicators, escape progress, match result and restart. Touch/hold = tap, downward swipe/hold = slam, release = retreat subject to recovery, fresh touches while pinned = escape. Resolve provisional tap/swipe conflicts without scoring before classification or permitting grounded tap-to-slam conversion. Handle cancellation, blur, capture, extra pointers, short presses and browser auto-repeat.
5. Add keyboard and on-screen fallback controls for non-touch devices; include local two-player testing (independent controls) and a simple scripted practice opponent for single-phone play. Make clear that scripted behavior is a test aid. No campaign or advanced AI. Controller support can wait.
6. Add automated tests for score arithmetic, tap holding/retreat, slam startup/recovery/hold, counter-pins, clashes, pin/escape and reset, simultaneous scoring/finish, same-tick event boundaries, no slot bias, input edges, snapshot independence, deterministic replay, and match terminal state. Test browser input translation where practical. No simulation dependency on renderer, DOM, random wall-clock or browser events.

### Execution

Inspect the current repository first; preserve unrelated files. If empty except docs, scaffold minimally. Use proposed conventions in DESIGN.md for reversible decisions, write them down, and ask before changing confirmed mechanics. Build the smallest complete playable prototype, not a production game. Run test, typecheck and build commands and exercise the UI if possible. State what was actually verified and whether physical iOS/Android tests remain. Update README with actual setup instructions and report remaining design choices and next suggested phase. Stop after this milestone so we can playtest before introducing rollback networking or Three.js.

---
