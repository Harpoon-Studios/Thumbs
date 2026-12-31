# THUMBS — game design

## 1. Vision [confirmed]

An original two-player, fighting-game-style thumb wrestling game, primarily on mobile browsers. Instead of traditional pin-to-win, both players want to touch the mat. Pinning redirects the scoring opportunity to the pinner. Risk comes from greed, reads, baiting and punishment rather than damage. Physical touch gestures should feel like thumb wrestling itself.

## 2. Confirmed core rules

- Each player independently accumulates scoring time. Ten cumulative seconds unlock the finish (600 scoring ticks at the planned 60 Hz). The next slam that pins the opponent wins. Eligibility uses the score before impact. Misses and clashes preserve eligibility. Time is not required to be continuous and is never deducted.
- A thumb grounded directly on the mat scores while not pinned. The pinner scores while pinning the opponent against the mat; the pinned player does not score. Credit at most one tick per player per simulation tick, never double-credit ground plus pin.
- Neutral/raised thumbs do not score. Both players may score simultaneously when both are tapping the mat.
- Tap is a fast downward action. Hold to stay grounded and score; release to lift. Tap cannot initiate a pin.
- Slam has a longer windup and can pin an opponent who is grounded when it lands. It is a commitment: a missed slam remains stuck on the mat for a mandatory recovery, including if input is released. The player scores while grounded and unpinned, but can be counter-slammed.
- Once mandatory grounded recovery ends, holding the slam keeps the thumb grounded and scoring; releasing lets it lift. A premature slam can therefore be baited and punished.
- Two slams impacting simultaneously clash: neither pins, both bounce back, then quickly reset.
- Pin escape starts with button mashing: repeated inputs when pinned build escape progress. Mobile uses repeated fresh taps. The trapped player's score remains frozen while pinned.
- No other attack actions. Desktop/non-touch devices get tap and slam controls. Mobile controls are native gestures (section 4).

## 3. Core interactions

| Situation | Outcome |
| --- | --- |
| Both neutral | Neither scores |
| One tap, other neutral | Grounded player scores |
| Both tap | Both score |
| Slam impacts grounded tap | Slammer pins if target still vulnerable at impact |
| Slam impacts raised opponent | Miss; slam lands and scores during lockout |
| Later slam impacts grounded missed slam | Counter-slam pins the earlier slammer |
| Both slams impact same tick | Clash, no pin, short reset |
| Pin held | Pinner scores, victim frozen |
| Pin escape completed | Both reset (proposed escape aftermath) |

The key decision: hold for more time, or lift before the opponent's slam lands. A slam's slow windup permits a read; a failed slam exposes a punish window. A player close to victory may take different risks from a trailing player. There is no guarantee of balance or absence of dominant strategies until playtested.

## 4. Controls [confirmed unless noted]

| Logical action | Mobile touch | Keyboard (proposed) | Gamepad (proposed) |
| --- | --- | --- | --- |
| Tap | Touch and hold | Z held | A / Cross held |
| Slam | Swipe downward and keep contact | X held | B / Circle held |
| Release | Lift finger | Release key | Release button |
| Escape | Repeated fresh taps | Repeated Z or X | Repeated A or B |

Provide visible Tap and Slam buttons for non-touch setups. One active pointer during play; ignore extra fingers (proposed). Use a comfortable lower touch zone to avoid obscuring the arena, with a visible score HUD and pin-escape progress, portrait-first and left/right-hand friendly (proposed). Do not require pressure, swipe strength, or complex motions. Keep the whole gameplay surface responsive and avoid scrolling during play, but preserve normal browser behavior elsewhere.

### Touch classification (proposed)
Every downward swipe begins with contact. Start a provisional tap immediately on pointer-down; allow a downward gesture to upgrade ONLY during early startup, before any ground scoring. After that cutoff, the tap remains a tap until release. No tap scoring before a valid upgrade. Give immediate visual feedback without inventing authoritative scoring. Preserve the same canonical timing rules for all devices; test if mobile gesture recognition places it at a disadvantage. See ARCHITECTURE.md for adapter contract.

## 5. Proposed test configuration (not approved final frame data)

At 60 Hz, one tick is approximately 16.67 ms.

| Parameter | Baseline | Notes |
| --- | ---: | --- |
| Finisher threshold | 600 ticks | Confirmed 10 seconds |
| Tap startup | 4 ticks | Short provisional classification window |
| Slam startup | 12 ticks | Measured from committed slam command; revisit for fairness |
| Missed slam grounded lockout | 24 ticks | About 400 ms; mandatory |
| Lift recovery | 4 ticks | No scoring while lifting by default |
| Clash reset | 10 ticks | No scoring during reset |
| Escape threshold | 4 fresh presses | Configurable; no held/autorepeat credit |
| Post-escape reset | 10 ticks | Proposed temporary default |
| Gesture distance | 24 CSS px | Tune across screen sizes |
| Gesture window | up to 4 startup ticks | Earlier of classification deadline and ground contact; about 67 ms at 60 Hz |
| Gesture direction | predominantly down | e.g. dy positive and greater than abs(dx); tune |
| Gesture velocity | no minimum initially | Optional later if needed |

The nominal punish window is slam lockout minus slam startup (12 ticks under these defaults); actual vulnerability, reaction and lift edge timing depend on tick ordering, gesture detection and network/input delay. Do not claim guaranteed human reaction windows.

## 6. Proposed prototype conventions and open questions

Use the defaults below to unblock an initial playtest; surface these choices for review. They should be easy to adjust.

| Decision | Prototype recommendation | Status |
| --- | --- | --- |
| Cancel slam during windup? | No; release queues lift when allowed | Proposed |
| Maintain pin by holding slam? | Yes; voluntary release breaks pin and triggers reset, unless a minimum hold rule is later selected | Proposed |
| Grounded Tap -> Slam? | Not permitted; lift and return to neutral first. Early provisional gesture upgrade is the sole exception | Proposed |
| Tap released during startup? | Cancel before mat contact; lift/reset with no score | Proposed |
| Tap / slam buttons pressed together? | Slam priority only from neutral, ignore conflicting commands during committed actions | Proposed |
| Clash definition | Same-tick impact only, not a wider timing window | Proposed |
| Escape credit | Fresh presses of either button; count at most one per tick initially, no auto-repeat | Proposed |
| Escape outcome | Both return to neutral through short, non-scoring, non-pinnable reset; require fresh action | Proposed |
| Simultaneous finish | Both become eligible at 600. Coincident impacts clash and both retain eligibility | Proposed |
| Exact same-tick release vs slam impact | Apply valid lift transitions first; an ungrounded target evades | Proposed |
| Same-tick pin escape vs victory | Resolve completed escape before scoring; no point after escape on that tick | Proposed |
| Early-release slam that hits | Commit to impact; check pin maintenance on subsequent ticks; minimum duration vs release policy to be tested | Open |
| Pin/lockout relationship | Pin phase replaces missed-slam recovery; on escape reset both, no stale lockout | Proposed |
| Match timeout / idle stalemate | No timeout initially; decide after playtesting | Open |
| Online disconnect / forfeit | Pause/abort rather than silently award a win in prototype | Open |
| Escape fairness / accessibility | Evaluate rate caps, macros, device ergonomics, alternative escape design | Open |
| Art, animation and camera | Abstract Canvas prototype first; final art direction not decided | Open |

Scoring is derived from resolved current-tick states, not raw button state. Document exact boundary conventions and test them. All provisional defaults require playtesting; changing one must not silently break confirmed rules.

## 7. Presentation and feedback

Show both timers (0–10 seconds) and progress bars, distinct silhouettes/labels, clear startup tells, grounded/locked state, pins, struggle progress, clashes and match results. Do not obscure the action with a finger. Visually telegraph vulnerability and timing without adding arbitrary damage or extra actions. Prototype with simple original shapes; later drive rigged thumb/hand models from the same states.

## 8. Playtest questions

- Can rapid tapping be baited and punished, or is it dominant?
- Does holding feel greedy rather than safe? What if both hold until both unlock the finish?
- Is slam startup readable and risky? Is early slam actually punishable?
- Are gesture classification and release responsive on real phones?
- Does mashing feel fun, accessible and fair? Does pin duration overpower other scoring?
- Is the clash reset legible? Are tie and boundary outcomes intuitive?
- Do players understand the scoring redirection without an extensive tutorial?
