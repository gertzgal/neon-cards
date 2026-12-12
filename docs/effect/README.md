# Effect migration

**Planning · 2026-12-12.** Start with [1A · Regression baseline](1a-regression.md). The first deliverable is a repeatable Blackjack Double check against the current app. No Effect migration has shipped through this plan.

## What governs a change

- [Architecture](../architecture.md) describes what a change must preserve today. A proposal here changes the contract only when a PR explicitly updates it and records why.
- [Design B and sequencing](../decisions.md#effect-migration-direction) records Gal's choices. Append dated changes to that log and link the entry they supersede. Keep the previous reasoning readable.
- Each phase spec holds the current proposal, observable results, open decisions and completion criteria. Edit it as evidence changes. Record the tested revision, how to repeat the check, what failed and the limit of the evidence.
- [GitHub Issues](../agents/issue-tracker.md) tracks approved work, ownership, blockers and PRs. Review the spec and breakdown with Gal before filing a phase parent or children. A closed issue alone cannot change a game rule or authorize a different baseline.

## Where to resume

| Phase | State | Question to settle | Evidence needed |
| --- | --- | --- | --- |
| [1A · Regression](1a-regression.md) | In review | Can an unchanged test detect a different outcome after an internal rewrite? | Start with [one Double](1a-regression.md#first-slice). Expand to the [coverage matrix](1a-regression.md#coverage-matrix) before migrating the respective flows. |
| 1B · HTTP and D1 | Open | Which boundary, if any, benefits from replacement? | Run the same solo scenarios against today's Worker and Design B. Change one adapter at a time. Include authentication, failures, saves and room upgrade. |
| 1C · Rooms | Open | Which room responsibilities can Effect Cluster safely retire? | Compare native Durable Objects, native objects with Design B services and an entity in a separate namespace. Begin with a lost reply after commit, then deadlines and pending results. |
| Later | Unspecified | How do we move every caller and remove the old paths? | Specify game contracts, server and room lifetimes, React state and playback, tests, tooling, observability, agent examples and rollout in slices. Include rollback and a final inventory of remaining callers. |

**Approved, awaiting implementation** · [Recovery after a transient failure](1a-regression.md#when-resume-fails) can proceed separately from the Double check. Follow the [1A gates](1a-regression.md#completion-and-handoff) for experiments and production changes.

## Evidence for later sessions

**HTTP and storage.** On the original research revision [486157a](https://github.com/gertzgal/neon-cards/tree/486157a568b48cda296bad215e57ad6362cf94c9), a local experiment used a synthetic credit route with the repo's D1 migrations. Hono with Effect Schema and Effect HttpApi each worked with three database paths. Those were current Drizzle via `Effect.tryPromise`, direct Effect SQL for D1, and the [Drizzle release candidate](https://registry.npmjs.org/drizzle-orm/1.0.0-rc.6) with bound statements passed to a D1 batch. All six handled invalid sequence inputs, a duplicate and an injected write failure. The probe omitted real identity, game logic and full response bodies. Reproduce with a real hand before choosing. Check exact JSON errors, the [two-trip action budget](../../apps/worker/test/action-queries.test.ts), rollback, cold start, latency distribution, bundle size and the work to change one contract.

**Command identity.** The T3 Code rename trace at `bd8bcb17` shows a [client command](https://github.com/pingdotgg/t3code/blob/bd8bcb17cf559c5fe9f7afead3df87532ce4d46e/packages/client-runtime/src/operations/commands.ts#L782-L807), [transactional receipt and projection](https://github.com/pingdotgg/t3code/blob/bd8bcb17cf559c5fe9f7afead3df87532ce4d46e/apps/server/src/orchestration-v2/EventSink.ts#L861-L962) and [separate publication](https://github.com/pingdotgg/t3code/blob/bd8bcb17cf559c5fe9f7afead3df87532ce4d46e/apps/server/src/persistence/OrchestrationEventStore.ts#L803-L809). This was a source trace. For Neon, test what a player sees when the write succeeds and the reply disappears. Solo retries return the stored response. A room retry acknowledges the current private view.

**Room ownership.** The [Effect Cloudflare integration](https://github.com/Effect-TS/effect/blob/97bb35b0d030a3423dd7ddb3517adfe7a1e4592b/packages/platform/cloudflare/README.md) still uses Durable Objects. Verify the [mailbox transaction boundary](https://github.com/Effect-TS/effect/blob/97bb35b0d030a3423dd7ddb3517adfe7a1e4592b/packages/platform/cloudflare/src/internal/entitySql.ts) against the [room's local writes](../../apps/worker/src/room-object.ts). Count which receipts, alarms and retry paths can actually be deleted. Keep seat privacy, deadline priority and match identity explicit. Local restarts alone cannot prove deployed socket hibernation.

**Deferred infrastructure project.** Revisit Alchemy separately after the migration. Preserve bindings, object identities, migration order, assets, environment gates and rollback. Require isolated preview storage first. The [Wrangler configuration](../../apps/worker/wrangler.toml) at the planning revision gives preview and production the same D1 ID. Keep all regression and fault injection runs local.
