# 1A · Preserve existing test flows

**Decided · 2026-12-12 · [Migration plan](README.md) · [Decision](../decisions.md#preserve-existing-test-flows)**

Use the scenarios already covered by the repo as the guide for each migration PR. Reuse, rewrite or consolidate tests as the code changes. Remove obsolete setup and duplicate checks once the remaining tests cover the same actions and outcomes. Test counts, file names and helper APIs can change.

## Required proof

Run the relevant tests as part of the change. When replacing a test, check that the same starting conditions, actions and meaningful results are still exercised. Keep the [existing verification bar](../architecture.md#verification-bar) and normal CI checks. No separate flow inventory or new regression suite is required.

For example, the [Blackjack Double test](../../e2e/blackjack.spec.ts) starts with a 50-chip wager. Double raises the stake to 100, the hand reaches 21 and the player wins 100, leaving 1,350. An Effect rewrite can replace the entire setup while keeping those results observable on phone and desktop.

## Browser review

Keep existing interaction, timing and layout checks. Review changes to selected settled screenshots before accepting a new visual baseline. Use the existing browser evidence without adding a screenshot suite.

## Completion and handoff

1A is a standing guideline for migration work. HTTP and D1 research can proceed directly. The earlier three-part Double proof, independent client, recorded fixtures and coverage matrix are retired. There is no separate 1A implementation backlog or additional CI job.

## When resume fails

**[Approved product change](../decisions.md#blackjack-resume-and-effect-regression-gates) · fix pending.** A transient failure when reopening a Blackjack hand can cause [reset](../../apps/web/src/session.ts) to start a replacement session and [forfeit the wager](../../apps/worker/src/sessions.ts). Keep the saved ID, retry the read once automatically, then offer Retry or explicit New game with the stake consequence visible. A transient failure alone must leave the hand, wallet and History intact. Keep incompatible saves (409) separate. This fix is independent of the migration.

## Performance

Design A used Effect for workflows and left public game decisions synchronous. [Design B](../decisions.md#effect-migration-direction) also makes those operations return Effects. Gal supplied the following initial times in milliseconds per operation. The original runner, sample counts and variance are unknown.

| Workload | Design A | Design B |
| --- | ---: | ---: |
| Blackjack Double | 0.068 | 0.069 |
| Flip 7 with CPUs | 0.708 | 0.713 |
| Kittens with CPUs | 0.088 | 0.090 |
| Blackjack including wallet persistence | 1.472 | 1.478 |

Keep per-game benchmarking as a separate performance follow-up. These figures set no CI threshold or prerequisite for migration.
