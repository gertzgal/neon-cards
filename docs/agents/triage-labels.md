# Triage labels

The five skill roles use their default names in [GitHub Issues](https://github.com/gertzgal/neon-cards/labels). Use one triage state at a time. Keep topic labels such as `bug` and `documentation` when changing state.

| Label | Use when |
| --- | --- |
| `needs-triage` | An incoming report needs evaluation. |
| `needs-info` | The reporter needs to supply missing information. |
| `ready-for-agent` | An agent can implement the specified outcome once blockers close. |
| `ready-for-human` | Implementation requires a human. |
| `wontfix` | The team has decided to close the request without implementing it. |

Approved implementation slices can go directly to `ready-for-agent`. Check [dependencies and ownership](issue-tracker.md) before starting.
