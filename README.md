# THUMBS

**Two players. One thumb each. Ten seconds, then pin your opponent to win.**

THUMBS is an original, mobile-browser-first, two-player competitive thumb wrestling game from Harpoon Game Studios. Players race to accumulate ten seconds of mat control by tapping, slamming, pinning, and escaping. Its touch gestures mimic the actual motions of thumb wrestling. Desktop controls are supported as an alternative.

## Read first

| Document | Role |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Standing engineering instructions for Codex |
| [DESIGN.md](DESIGN.md) | Canonical gameplay rules, controls, provisional balance, open decisions |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Implementation architecture, input, rollback and networking |
| [ROADMAP.md](ROADMAP.md) | Phased implementation and acceptance gates |
| [CODEX_PROMPT.md](CODEX_PROMPT.md) | Copy-ready first implementation request |

## Run locally

Use Node 22.18 or newer with native TypeScript stripping. Run `npm ci` then `npm run dev`. Open the URL printed by Vite. For phone testing on a trusted LAN use `npm run dev -- --host`.

- `npm test` runs the Node simulation and input tests.
- `npm run typecheck` checks strict TypeScript.
- `npm run build` writes the production client to `apps/client/dist`.

Practice uses a reactive test opponent that punishes grounded holds, reacts after 18 ticks, tries to dodge after 15, 9 or 21 ticks in rotation and attempts escape every 12 ticks. Hold anywhere in the play area to tap, swipe down to slam, lift to release and tap repeatedly to escape. Use Z/X for tap/slam or the visible controls.

## Prototype timing

The [simulation](packages/simulation/index.ts) exports the adjustable frame values, pure step, snapshot, restore, checksum and replay. History index n supplies both inputs for state tick n → n+1. The checksum includes configuration and version. Each input uses Tap 1 and Slam 2 masks for final held state and accumulated press/release edges. A short press preserves both edges. Escape counts at most one press per tick. Neutral simultaneous commands favor slam.

- Count the command tick as frame one. Tap scores on frame four if still held. A downward swipe of at least 24 CSS pixels exceeding horizontal displacement can replace the provisional tap through frame four. The upgrade emits Tap release plus Slam press. Grounded taps must lift before another attack.
- Slam impacts on frame twelve even after release. Valid lifts precede impact. Coincident impacts clash. A missed slam scores for 24 grounded frames including impact unless pinned. A queued release starts lift on frame 25. Otherwise hold continues scoring.
- Pin replaces recovery. The victim freezes immediately and the pinner scores once per tick. An early release still earns the impact tick and breaks the pin on the next tick. Subsequent release or the fourth fresh escape press resets both before scoring.
- Lift lasts four frames and clash or pin reset lasts ten, counting the transition frame. The next frame returns to raised and ignores commands. Fresh commands work from the following frame.
- Scores cap at 600. The HUD shows PIN TO WIN. A subsequent slam must pin the opponent to win. A miss keeps the finisher ready. Clashes reset both players and preserve eligibility. Results freeze the match. No idle timeout.
- The client uses 60 Hz fixed steps. Hidden tabs pause. Focus loss clears controls. Gaps over 250 ms pause elapsed time and clear inputs.

## Verification and next phase

22 automated tests, strict typecheck and production build passed. Chrome touch emulation at 390 × 844 exercised tap, release, swipe, pin, keyboard control, reset and restart. Physical iOS Safari and Android Chrome remain untested. Playtest swipe timing, escape effort, punish windows and early-release pins before phase 2 rollback and simulated networking.

## 3D playtest

The default arena uses Three.js and the shared Blender rig in [art/thumb.blend](art/thumb.blend). Before a match, tap Skin to cycle five colors and press Ready. Practice uses one Ready button. The tutorial starts directly. After a win or draw, tap the arena or Tap to continue to open the result screen. A winning pin settles in slow motion for 450 ms before Victory and Defeat loop. Reduced motion skips the delay. Rematch returns to skin selection. The arena requires WebGL and the thumb model. Play waits for loading to finish. Save art/thumb.blend in Blender, then run `npm run export:thumb` on macOS. This reads the saved scene and replaces the game GLB only after checking all nine clips. Keep the action names and 60 fps timing. Run `npm run build` for the preview server and reload the page. The renderer samples clips from simulation ticks, with separate Victory and Defeat loops. Crowd panels use a shared sprite texture. Camera framing, colors and pin poses are provisional.

Run `npm run build` then `npx vite preview apps/client --host 100.72.255.91 --port 4173 --strictPort` for this machine's Tailscale playtest. Chrome emulation at 390 × 844 verified the arena, practice opponent, color switch and local pin. Physical phone performance remains unverified.

## Invite a Friend

Run `npm run signal` and `npm run dev` in separate terminals. Open the Vite URL on loopback in two browser contexts. Choose **Invite a Friend**, copy the link, then open it in the other context and press **Join Match**. The loopback test uses direct WebRTC. The public build needs `VITE_SIGNAL_URL` set to its secure WebSocket endpoint.

First-time guests can choose **Quick Tutorial** before **Join Match**. It uses the tap, slam and escape lessons and ends before the practice match. Skip or finish to return to the invitation. The host sees lesson changes and the outcome over signaling. Anyone with the link can report progress until a guest joins. The room keeps the latest update for host reconnection. Progress is best effort and does not extend the invite lifetime.

The room ID is in the URL fragment. Unclaimed invitations expire after 15 minutes. A claimed room lasts one hour, with a separate seat token in each tab's session storage. Rejoining starts a fresh match. Leave closes the room. No account or public listing is required.

The peers exchange a version and simulation checksum. Each player locks their skin with Ready. Both must be ready to start at tick zero. Either can offer a rematch after a confirmed result. Accepting or making simultaneous offers returns both players to skin selection. Rejecting ends the offer. Each round uses a fresh rollback session and a round number to discard delayed inputs. Inputs are delayed by two ticks. Each packet includes up to 16 recent samples, a confirmed frame and a checksum. Missing inputs repeat held bits only. A late difference triggers replay from the earliest affected snapshot. The session stalls after eight speculative ticks and retains 120 ticks of history. Results wait for confirmation. The reliable control channel also sends the final packet. The HUD counts corrections.

## AWS deployment

Pushes to `main` run [Deploy THUMBS](.github/workflows/deploy.yml) against the existing `thumbs` stack in `us-east-2`. GitHub Actions tests and builds both packages, assumes the `thumbs-main-deploy` role via OIDC, updates Lambda and publishes the [game](https://play.d1m5uo5gb2isr7.amplifyapp.com) to Amplify. Use the manual script below for infrastructure changes. If the stack is replaced, update the workflow resource IDs and role permissions.

The deployment requires explicit approval for paid resources. Use AWS CLI v2, Python 3 and Node 22.18+ with dependencies installed. Confirm the intended profile with `aws sts get-caller-identity --profile PROFILE`.

Create a Cloudflare Realtime TURN key. Store its token in the deployment region as a standard AWS Systems Manager SecureString named `/thumbs/cloudflare/turn-token`, using the default AWS-managed key. Keep the token out of source control and command arguments. The key ID is separate and can be passed to the deployment script.

Run `python3 infra/deploy.py --profile PROFILE --region REGION --turn-key-id KEY_ID` from the repo root. This deploys one CloudFormation stack with Amplify Hosting, a WebSocket API, Lambda and an on-demand DynamoDB room table. A temporary S3 bucket packages Lambda. The script uploads the client to Amplify with the WebSocket endpoint configured at build time.

The first attempt uses direct WebRTC with free STUN only. If it fails or takes longer than eight seconds, the host requests one-hour Cloudflare TURN credentials for both players. The HUD displays Direct or Relay. Test a match between separate networks and repeat with `?relay` in the URL before the fragment to force TURN. The standard parameter uses standard throughput. Usage charges can apply to AWS requests, hosting, traffic and relay bandwidth.

Local verification covered simulated loss, reordering and jitter, simultaneous seat claims and two Chrome sessions playing through both host and guest wins. AWS provisioning, relay connectivity, reconnect behavior on physical phones and cellular latency remain unverified.

## Main menu and tutorial

Run `npm run dev` to open the main menu. Tutorial appears first until completed or skipped in this browser. It walks through two cumulative seconds of tap scoring, two seconds of pinning with a bot escape halfway through, then escaping a scripted pin and playing a full match against a beginner bot. The bot escapes the first pin without pausing play. Mack pauses when the player is pinned. Each lesson starts with fresh scores. Skip or finish to return to the menu. Invitation links open the join screen directly.

Check with `npm test`, `npm run typecheck` and `npm run build`. The tutorial test exercises the simulated moves. Mobile layout and physical swipe timing still need playtesting.
