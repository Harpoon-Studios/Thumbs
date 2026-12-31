# THUMBS — technical architecture

Status: Proposed implementation architecture reflecting the design discussion. Confirmed gameplay is in DESIGN.md. This is not existing code or a networking guarantee.

## 1. Design separation

```text
Touch / keyboard / controller adapters         WebRTC transport (later)
             | canonical local input                   | remote input
             +-------------------+---------------------+
                                 v
                    Tick scheduler / rollback session
                    input history, prediction, snapshots
                                 |
                                 v
                      Pure deterministic simulation
                       step(state, p1Input, p2Input)
                                 |
                         state + deterministic events
                                 v
                   Presentation (Canvas, later Three.js)
                     HUD, animations, audio, effects

      Node/headless tests and replay tools -> same simulation API

      WebSocket room signaling -> WebRTC negotiation only (later)
```

The simulation is ignorant of rendering, browser APIs, connections, hardware, time-of-day and even human players. Both peers run the same simulation. No general rigid-body physics engine is needed; pose and collision are expressed as discrete action states and rules. Rendered models never determine scoring, vulnerability or collisions. A future visual engine swap must not change gameplay.

## 2. Proposed repository layout

```text
thumbs/
  AGENTS.md
  DESIGN.md
  ARCHITECTURE.md
  ROADMAP.md
  README.md
  CODEX_PROMPT.md
  package.json                   # workspace scripts (when implemented)
  tsconfig.base.json
  packages/
    simulation/                  # types, rules, config, state, snapshots, hash
    rollback/                    # session, input history, prediction, frame sync
    protocol/                    # input/packet schema, versioning, validation
  apps/
    client/                      # Vite + TypeScript
      src/
        input/                   # touch, keyboard, controller adapters
        runtime/                 # scheduler, sessions, focus lifecycle
        rendering/               # Canvas2D first; Three.js later
        networking/              # WebRTC adapter, signaling later
        ui/                      # accessible HTML/CSS menus/HUD
        audio/                   # Web Audio later
    server/                      # Node.js signaling / room management later
  tests/
    determinism/
    rollback/
    networking/
    replays/
```

Use a lightweight workspace manager (npm workspaces is a reasonable initial default), strict TypeScript, Vite and Vitest or equivalents. Create directories only when useful. Shared packages depend on no application layer. No Rust/WASM at first: TypeScript is expected to suffice; profile before introducing native/WASM complexity.

## 3. Simulation contract

The core advances exactly one tick per call, at 60 ticks/sec regardless of monitor refresh, performance or network conditions. State is explicit and finite. Use consistent tick numbers, integer timers, canonical player slots (not "me" and "opponent" in core), and stable iteration order.

Illustrative interfaces, not code to install:

```typescript
type PlayerInput = Readonly<{
  held: number;       // bits: Tap, Slam (and provisional touch intent if needed)
  pressed: number;    // new press edges captured for this tick
  released: number;   // release edges captured for this tick
}>;
type Action =
  | "neutral" | "tapStartup" | "tapGrounded" | "slamStartup"
  | "slamLocked" | "slamGrounded" | "lifting" | "clashReset"
  | "pinning" | "pinned" | "escapeReset";

interface PlayerState {
  action: Action;
  ticksInAction: number;
  scoreTicks: number;
  escapeProgress: number;
  previousHeld: number;
  // Include any needed pending release, gesture commitment and lockout fields.
}
interface GameState {
  tick: number;
  players: [PlayerState, PlayerState];
  result: null | "p1" | "p2" | "draw";
  // Any future deterministic RNG state belongs here.
}
interface Simulation {
  step(a: PlayerInput, b: PlayerInput): void;
  saveState(): GameState;
  loadState(snapshot: GameState): void;
  getState(): Readonly<GameState>;
  checksum(): number;
}
```

Use complete, independent snapshots (deep copy/immutable or well-defined byte encoding). Prevent renderer or callers from mutating core state; TypeScript Readonly alone is shallow. Define configuration separately and include its identity in replay/online agreement. Prefer canonical serialization for hashes, not nondeterministic object ordering. A pure functional step is equally acceptable. No Math.random, Date.now, performance.now, network, DOM, animation progress, or floating point wall-clock accumulation within simulation. No RNG needed for core rules initially.

### Tick semantics (proposed, must be documented and tested)
- State S[n] denotes state immediately before processing tick n; input pair I[n] advances to S[n+1]. Snapshots index accordingly.
- Gather both inputs and compute allowed transitions from the same prior state. Use explicit pending flags where necessary; resolve impacts simultaneously, not by mutating one player first.
- Apply startup completion, valid lift and escape decisions according to a deterministic rule; resolve two coincident slam impacts as a clash before single-impact pins. Do not allow both players to be pinned simultaneously.
- Establish grounded/pinning/pinned states after resolution. Award victory on a pinning slam impact if the attacker began the tick at 600. Apply one score tick to each eligible player below the cap. Finalize result, cap score if desired, stop gameplay ticks/score after a result.
- Define precise inclusive/exclusive frame boundaries for startup, lockout, lift and resets. Define release and escape ordering consistently with DESIGN.md provisional conventions.
- State machine should explicitly model lockout and hold transitions, pin maintenance, reset and no inherited action while resetting. A pin supersedes old grounded actions. On completion of reset, require a fresh command.
- The rules apply identically when players are swapped. Do not break a tie using local identity, arrival order, timestamp or slot index.

Tests: startup exact ticks; no premature score; hold/release; missed slam lockout including early release; pin start; frozen victim; counter-slam; coincident impacts; simultaneous scoring and finish; escape fresh edges and reset; conflicting inputs; every phase boundary; terminal state; swap symmetry; snapshot restoration and randomized/replayed sequences.

## 4. Input adapter and mobile latency

Input adapters collect Pointer Events, keyboard or Gamepad API state, including transitions between ticks. Normalize to one canonical input sample per tick. A very short touch (down/up between simulation ticks) must not disappear; explicitly capture edge bits or a bounded deterministic event queue. Avoid keyboard auto-repeat; do not count held bits as repeated escape presses. Define what simultaneous press/release means in tests. A sample with no events preserves held state, not previous edge flags.

Touch design:
- Single gameplay capture surface, `touch-action: none`, no selection or context menu in that region. Use pointerdown/move/up/cancel and setPointerCapture/lostpointercapture; release/reset safely on blur, visibility changes, navigation or interruption. Track only the primary selected pointer, not arbitrary multitouch.
- Store initial CSS coordinates, starting tick and accumulated downward displacement. Check direction and distance in a bounded startup window; thresholds configurable (see DESIGN.md). No strength dependent on device.
- On contact: request provisional tap startup immediately. If down-swipe is recognized before ground contact and before the cutoff, emit deterministic upgrade/commit into slam startup. After grounding, ignore swipe upgrades. No retroactive rewrite of previously transmitted local input, scoring, or history.
- Choose the input encoding for early upgrade explicitly: e.g. canonical Tap press followed by Slam press plus Tap release during provisional startup; make this transition valid only in that defined phase. All devices use the same simulation transition rules, not a privileged mobile-only physics rule. A dedicated provisional start bit is also acceptable if part of the canonical protocol and applied equally.
- Proposed timing: tap startup 4 ticks, deadline before first grounded tick; swipe 24 CSS px predominantly downward; 12 tick slam windup from confirmed upgrade/command. Recognition may take several ticks. Desktop direct Slam has no recognition delay; evaluate equalization (shared startup or a configurable input buffer) before competitive release. Do not add invisible or unnecessary latency merely to classify taps.
- Releasing before classification defaults to tap cancel if not grounded; releasing after a committed slam preserves required commitment. A fresh touch while pinned is an escape edge regardless of whether it would otherwise classify as a swipe. Holding a finger when pinned is not fresh credit.
- Pointer adapters need a way to avoid triggering unintended new actions after reset or focus loss; clear held states and require fresh press if appropriate. Browser events and screen pixels are never part of authoritative state, only encoded per-tick inputs.

Portrait-first proposed layout: score timers above arena, large bottom gesture area within safe-area insets, no virtual attack buttons by default for touch. Non-touch gets visible controls plus keyboard, controller later. Support changing viewport, devicePixelRatio with a rendering budget, readable status, non-color identifiers, reduced-motion options as appropriate. Real-device iOS Safari and Android Chrome testing is essential; emulation is not a substitute.

Scheduler: client uses elapsed monotonic time and an accumulator for fixed ticks, bounded catch-up and requestAnimationFrame rendering. Do not silently skip simulation ticks. Browser suspension/backgrounding requires explicit session pause/stall/abort/reconnect policy (especially online); never let a tab fast-forward a match by thousands of ticks after resume. Sample inputs at the earliest feasible tick; monitor main-thread stalls and avoid heavy synchronous allocations. Rendering at 60/120/144 Hz is independent of simulation. Traditional interpolation can add a frame of visual latency; prefer immediate local feedback and selective remote correction smoothing.

## 5. Presentation

MVP: Canvas2D, original abstract thumb silhouettes, mat, state/telegraph animations, score bars, pin progress, restart and input feedback. Local two-player test mode; provide a touch-playable single-device practice/testing mode using a deterministic training opponent if needed (debug aid, not a product single-player mode). On desktop test with independent keyboard bindings or a scripted opponent.

Later: Three.js scene with original rigged hand meshes created in Blender and exported as GLB/glTF. Drive poses from authoritative action and ticks-in-action; procedural and authored animations, shadows, particles, and camera are cosmetic. HTML/CSS lobby and HUD, Web Audio for sound effects. No engine physics or animation events determining game outcomes. Godot is a viable alternative if native-first or editor tooling becomes a priority, but using it as a browser renderer adds a separate engine/export layer; current recommendation is web-native.

## 6. Rollback system (after local prototype)

Two symmetric peers run identical deterministic game rules. No host has gameplay authority. Inputs are indexed by simulation tick, not wall-clock. A session owns:
- scheduled local and known remote input history;
- predictions for missing remote inputs;
- pre-tick state snapshot ring buffer;
- earliest mismatched unconfirmed tick;
- confirmation/ack tracking, frame pacing and metrics;
- deterministic replay and effect reconciliation.

Normal tick: save S[n], use actual inputs where available, predict otherwise, execute step and publish latest state. Predict last known **held** state; never repeat press/release edge bits. If remote input for a past simulated tick differs from prediction, restore S[n] immediately before earliest mismatch, replay stored inputs to current tick with correct/predicted remote inputs and replace affected snapshots before rendering. Batch mismatches rather than resimulating per packet. Immutable confirmed input records prevent accidental rewriting.

Proposed initial network settings: 2 ticks configurable input delay; 8 ticks max speculative rollback; tune after testing. At 60 Hz, 2 ticks add about 33 ms of intentional local delay. Rough prediction depth = max(0, ceil((RTT/2)/(1000/60)) - delayTicks), assuming symmetric stable transport and ignoring processing/jitter. At 100 ms RTT and 2 ticks delay, roughly 1 tick prediction. This is not an end-to-end latency guarantee.

If the opponent is too far behind or input is older than available snapshots, stall or explicitly abort/resync per session policy; never silently discard needed inputs or continue beyond the speculation limit. Implement tick/time synchronization (estimate drift, bounded pacing adjustment or occasional wait), not just independent clocks. Agree on start baseline with input-delay priming. Exchange checksums of the same confirmed ticks, include config/version, log mismatch, avoid false alarms from predicted frames. Keep replays with initial config and input history; reconstruct scores, diagnose desync. Use original sound effects and presentation events; derive stable event identifiers, avoid duplicate audio on resimulation, gate irreversible results/notifications on confirmed inputs, and smooth remote visual correction without modifying authoritative state.

Test deterministic rollback against full-known-input reference under seeded simulated latency, jitter, loss, duplication, reordering, burst loss, and drift. Ensure converged confirmed hashes and equal outcomes; detect unrecoverable history gaps. Instrument local frame time, resimulation depth and frequency, predicted vs confirmed ticks, RTT, jitter, dropped/reordered packet observations, buffer usage and stalls. Profile on phones.

## 7. Transport and signaling (later)

Native WebRTC RTCPeerConnection + RTCDataChannel. No audio/video or capture permissions needed. Production game page served over HTTPS; signaling WSS. Lobby and signaling may be one lightweight Node.js WebSocket service. For first online milestone, room codes or invitation links, exactly two authenticated-to-room session sockets (not necessarily user accounts), room membership and role assignment, expiry/disconnect cleanup, and rate limits. Matchmaking and accounts are later optional.

Handshake:
1. Player A creates a room, receives random code/link. B joins; server validates room membership and assigns canonical slots and offerer.
2. Both create peer connections with authorized ICE server configuration. Designated offerer creates channels before offer, sets local description, sends SDP offer via room signaling; answerer sets remote description, generates/sets local answer, sends it back. Offerer sets remote answer. Exchange trickled ICE candidates both ways; buffer remote candidates until remote description is set. Handle channel open, timeout, failed/disconnected ICE, cleanup and negotiated restart or abort.
3. ICE (Interactive Connectivity Establishment) is a browser mechanism, not a server. It gathers candidate paths, exchanges them via signaling and runs connectivity checks. Host candidates are local; STUN discovers public-facing NAT mappings (server-reflexive candidates); TURN provides relay candidates when direct connectivity is unavailable. Peer-reflexive candidates may arise during checks. Browser nominates a working pair. STUN does not relay gameplay; TURN may relay encrypted WebRTC traffic and incur bandwidth and latency costs.
4. After channels open, agree on protocol/game build/config hashes, canonical slots, start frame, deterministic seed if used, delay/window settings and ready state. Reject incompatible sessions. Exchange inputs peer-to-peer (or through TURN if required). Signaling server need not simulate gameplay. Keep signaling available as needed for lifecycle/restart.
5. Close channels, PC and room on end/abort. Handle network changes, background suspension and reconnect policy. Do not assume direct path always succeeds; test direct and forced relay modes.

Use authorized STUN and TURN; coturn self-hosted or managed TURN are options, no provider selected. ICE config combines STUN and TURN URLs, with short-lived TURN credentials issued by server; never bundle long-lived secrets in client code. Plan TURN UDP and TCP/TLS fallback as supported by infrastructure, regional relay placement, quotas and abuse controls. Validate connectivity on real mobile/cellular networks and restrictive NATs. Direct P2P can expose network addresses to opponents; relay-only policy is a possible later privacy option with performance/cost tradeoffs.

### Data channels

| Channel | Setup | Payload |
| --- | --- | --- |
| gameplay | ordered: false, maxRetransmits: 0 | compact tick-indexed inputs, redundancy, ack, timing |
| control | reliable, ordered | config/ready/start, match control, debug confirmed hashes, rematch |

Data channels are SCTP over DTLS; even unordered partially reliable delivery is not a raw UDP socket or guaranteed zero latency. Avoid large reliable payloads competing with input packets. Monitor bufferedAmount, backpressure, packet sizes; avoid flooding and bound queues. The two channels offer delivery semantics, not independent bandwidth guarantees.

Illustrative packet:
```typescript
interface InputPacket {
  protocolVersion: number;
  sessionId: string;
  sequence: number;
  firstTick: number;
  inputs: PlayerInput[];        // consecutive canonical samples
  ackThrough: number;           // highest contiguous remote tick received
}
```
Send per active tick; include several recent inputs (e.g. 8–16) and unacknowledged history within a bounded packet budget; deduplicate/reorder by tick. ACK must track contiguous received input, not merely highest seen. Retain input history until acknowledged/confirmed and explicitly handle gaps that exceed redundant history (bounded resend, stall or abort). Validate message types, session identity, tick bounds, duplicate/conflicting inputs, array lengths and values. No trusting remote scores or remote-supplied authoritative state; only validated canonical inputs. Gameplay payload format may start JSON and move to small binary if justified. No need to exchange world state each tick.

### Risks
Pure P2P does not secure ranked outcomes: opponents can alter clients, forge input history, automate escape or intentionally disconnect. TLS/DTLS protects transport, not integrity of a compromised peer. Treat initial matches as casual. Server verification, ranking integrity and abuse mitigation are separate future design work; no trusted authoritative outcome promised. Minimal room/signaling backend should validate membership, limit messages and room creation, avoid unnecessary logging of sensitive connection metadata, and clean up expired sessions. No forecasted hosting cost: TURN usage and hosting depend on actual service plans, geography and concurrency.
