# Domain docs

Neon Cards uses one shared vocabulary across the engine, games, Worker and browser. Follow the [architecture contract](../architecture.md) and [plan](../plan.md). Read relevant entries in the [decision log](../decisions.md). If a root `GLOSSARY.md` exists, use its terms in specs, issues and tests.

For Effect work, start with the [migration plan](../effect/README.md) and follow the link to the current phase. Check whether a statement describes shipped behavior, an approved change awaiting implementation, or a proposal.

When a skill calls for an architecture decision record, append a dated entry to the existing decision log. Name the decision maker, rationale, affected behavior and any superseded entry. Flag conflicts and update the contract first in the same PR when changing it. Keep proposals and test evidence in the relevant spec.
