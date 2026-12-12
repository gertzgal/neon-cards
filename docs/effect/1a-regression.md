# 1A · Regression baseline

**Draft · 2026-12-12 · [Migration plan](README.md)**

A player doubles once, loses the reply and reconnects. They should see the same hand, one payout and one History entry. A rewrite can break that promise while passing tests that share its new decoder, rules or mocks.

Build a set of versioned examples that can challenge both builds with the same inputs. Start with one end-to-end example. Expand it before replacing the dependencies each flow uses. This phase covers tests and evidence. Production fixes, Effect adoption, framework comparisons and deployment changes belong in separate work.

## First slice

**Blackjack Double settles once.** Run an independent client against a local URL with a fresh anonymous identity, migrated D1 and `DEV_RIG=1`. The only application input the client needs is the URL. The launcher owns setup and teardown. Use literal JSON and assertions so the same client can exercise a different server build.

| Step | Send | Observe |
| --- | --- | --- |
| 1 | `GET /api/wallet` | 200, an HttpOnly player cookie and 1,250 chips. Keep this cookie for the run. |
| 2 | `POST /api/sessions` with `{"gameId":"blackjack","config":{"rig":"double"},"seed":"seed-1"}` | 201 and `seq=0`. Read the returned session with a different identity and expect 404. |
| 3 | Post `{"seq":-1,"action":{"type":"double"}}` to `/api/sessions/{sessionId}/actions`, then try sequence 1 | 400 then 409. Neither consumes a turn. |
| 4 | Post `{"seq":0,"action":{"type":"bet","amount":50}}` | 200 and `seq=1`. The dealer's second card has a null face. |
| 5 | Send two concurrent copies of `{"seq":1,"action":{"type":"double"}}` | Both return 200 and equal JSON. Sequence is 2. Events in order are `double → deal → reveal → deal → handResult → roundEnd`. Wallet is 1,350. |
| 6 | Read the session again, then repeat the same Double | The resumed view and sequence match the result. The retry returns the original response. |
| 7 | Read `/api/history?gameId=blackjack` and the wallet again | Exactly one round, net +100, balance 1,350. Separately check one settlement in the Worker ledger. |

Also drop a successful reply **after the server commits**, retry with the original sequence, and verify the same outcome. Reuse the [phone and desktop Double test](../../e2e/blackjack.spec.ts) for the 50-chip wager, 21 and settled bankroll. Verify the result in History through the UI. Deliberately change the observed net to +50 in a test copy. The report must pinpoint the mismatch and the command must fail.

**First slice is done** when a clean checkout has one documented command that runs the URL check, three fresh runs agree, the altered response fails for the right reason, and the PR links both browser and ledger evidence. This gives 1B a usable first case. It does not establish parity for all games.

## What we have verified

At [91e23bf](https://github.com/gertzgal/neon-cards/tree/91e23bf6b62a88a4cdd4fbbe518c715b99613c49), a temporary Node client ran the public steps above three times with separate identities on one local Wrangler stack. All three returned sequence 2, one +100 round and 1,350 chips. The +50 mutation failed as expected. The durable runner, dropped reply and ledger proof remain work for the first slice.

Playwright discovery listed 200 executions across 25 files. Four ran and passed here, Double and [explicit New game](../../e2e/shell-blackjack-round.spec.ts) on both Chromium targets. The Double screenshot captures the hand during playback. Its bankroll assertion runs after playback. Keep those observations separate.

To repeat that browser subset with dependencies and Chromium installed, choose a free local port and run from the repo root.

```sh
(
  set -e
  export PORT=18643
  pnpm verify start
  trap 'pnpm verify stop' EXIT
  pnpm verify doctor
  BASE_URL="http://localhost:$PORT" E2E_WORKERS=1 pnpm exec playwright test \
    e2e/blackjack.spec.ts e2e/shell-blackjack-round.spec.ts --grep 'double:|New game mid-hand'
)
```

## How to compare builds

1. **Pin the reference.** Record the full pre-change commit, fixture version, game and rules version, runtime and browser versions, flags, participants, inputs and command. Use separate fresh local storage for each build. Use synthetic players and strip cookies from artifacts. Exercise production restrictions with rigging disabled locally too.
2. **Keep expectations independent.** Run the same pinned HTTP, WebSocket and browser checks against each URL. No product imports or shared generated validators in the external client. Keep game replay adapters and Worker fault injection separate. They can import product code to run it. They must read expected results from reviewed fixtures.
3. **Capture what matters.** Store ordered requests, statuses, error bodies, events, results and each viewer's frames separately. Keep server-only snapshots out of public fixtures. Compare private card visibility and identifier reuse across viewers **before** replacing generated IDs with consistent aliases. Normalize wall-clock origins while retaining durations, ordering and expiry priority. Use partial ordering across sockets and exact order within each stream.
4. **Handle randomness explicitly.** Pin solo seeds and rigs. Rooms ignore client seeds. Use supported local rigs and assert relationships when draws vary. For replay, retain config, ordered seats, seed, logged human and CPU actions, saved deck RNG state, legal actions, views and settlements. Compare uninterrupted play, restoration at each saved boundary and replay without policy calls. Verify live CPU choices independently of replay.
5. **Review differences.** On failure show scenario, seed or rig, actor, step, field, expected, observed and a rerun command. A failure on the reference needs investigation before using it as a gate. A candidate-only change blocks its slice until corrected or intentionally approved. Re-record only from an identified reference with a reviewed diff and dated reason. Keep old save fixtures for compatibility tests.

## Coverage matrix

Each row can reuse existing tests. Record a test or evidence link for each required behavior as it becomes covered. The first column describes proposed work, with dependencies on reusable checks only. The order is flexible after Double.

| Slice | Depends on | Required evidence |
| --- | --- | --- |
| Double | None | [First slice](#first-slice), including the negative control. |
| Solo continuity | Double client | Split and double, legal and rejected actions, explicit forfeit, refill exactly once, cross-player isolation, resume a pre-change save, incompatible version 409 with History retained. Track [transient failure](#when-resume-fails) separately. |
| CPU play and replay | None | Blackjack split, Flip 7 interrupted Flip Three and scoring, Kittens Nope, defuse and hidden hands. Exercise every difficulty, separate deck and CPU random streams and dev-only High Card. Score games leave the wallet untouched. Alter a logged action or event order and catch the difference. |
| Room privacy and retries | None | Create and join both supported games. Compare host, guest and watcher. Peek then draw, hide faces and real IDs, reconnect, cover and reclaim a seat. Race two moves, retry an ID and reuse a sequence under another ID. Expect one transition and a current private acknowledgement without replayed events. Reject stale match IDs after rematch. Deliberately leak an ID and detect it. |
| Room recovery | Room privacy and retries | Test [clock priority](../../packages/room/src/clock.ts), return during lobby and live grace, two consecutive misses, a move clearing a miss, and Nope expiry passing without a miss. Interrupt after local commit and after D1 write before acknowledgement. Recover one public result per participant, no wallet change and no join after closure. |
| Browser experience | None | First visit without guide or pregame shortcuts, settings, sound, keyboard, reduced motion, skip, reconnect, and legal room controls during playback. Check settled views on phone and desktop. Run the four-size layout check. Detect a displaced control. |
| Developer workflow | None | On a fresh checkout demonstrate install, build, checks, migrations, dev-only game and local verification. Prove disabled rooms, rigs and seed overrides stay unavailable with their flags off. Document a single-scenario rerun and teardown. |

Use [Playwright's existing URL support](../../playwright.config.ts) and [fixture options](../../e2e/fixtures.ts). These tests rely on UI identifiers and some browser storage conventions. Keep settled screenshot comparisons reproducible with fixed fonts, viewport and motion. Mask only recorded sources of ambient variation. Check timing and input availability separately with motion enabled. Retain the [Worker tests](../../apps/worker/test/rooms.test.ts) for controlled alarms, storage inspection and injected failures that external clients cannot prove.

## When resume fails

**Open for Gal before locking this case.** Should the client retry once automatically or show Retry immediately? Reproduce by dealing a 50-chip hand, reopening the saved game without a rig query, failing only the resume GET and allowing subsequent requests. In a local simulation at `486157a`, [reset](../../apps/web/src/session.ts) started a replacement session. The [session close](../../apps/worker/src/sessions.ts) forfeited 50 chips without a player request. The explicit New game path intentionally forfeits a dealt wager.

**Recommendation.** Keep the saved session ID, attempt one automatic resume retry, then offer Retry and an explicit New game with the stake consequence visible. Require no replacement session or forfeit on a transient failure alone. Keep the existing incompatible-save response separate. Preserve the failure reproduction as a named known issue until a product decision and separate fix land. Do not record silent forfeiture as a required result.

## Performance

Design A used Effect for workflows and left public game decisions synchronous. [Design B](../decisions.md#effect-migration-direction) also makes those operations return Effects. Gal supplied the following initial times in milliseconds per operation. The original runner, sample counts and variance are unknown.

| Workload | Design A | Design B |
| --- | ---: | ---: |
| Blackjack Double | 0.068 | 0.069 |
| Flip 7 with CPUs | 0.708 | 0.713 |
| Kittens with CPUs | 0.088 | 0.090 |
| Blackjack including wallet persistence | 1.472 | 1.478 |

For every game, benchmark an ordinary move, a representative long turn with CPUs where applicable, and replay. Assert correctness first. Time storage separately. Alternate builds on the same runner and reset inputs per sample. Record versions, warmup, iterations, independent runs, median and p95. Keep deterministic D1 trip and room write counts visible. Calibrate timing budgets against repeated runs of the same build before using them to block CI.

## Completion and handoff

- For each migrated flow, link the reference, fixtures, test command and result in the PR. Run the same checks against the candidate. Keep the full existing suite and report failures, skips and retries separately.
- A slice can proceed when its corresponding checks are repeatable on the reference and catch their deliberate faults. A candidate must pass those checks before replacing the old path.
- Close 1A when every matrix row has evidence, the benchmark protocol runs per game, and CI runs the agreed checks with useful failure artifacts. Any unresolved behavior has a named owner and remains outside the affected migration until decided. Update the [phase index](README.md) with the next open decision.
