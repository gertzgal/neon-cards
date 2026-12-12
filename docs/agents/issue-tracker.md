# GitHub Issues

Use [gertzgal/neon-cards](https://github.com/gertzgal/neon-cards/issues) for planning and delivery. Run `gh repo view --json nameWithOwner,hasIssuesEnabled` before writing. Target this repository explicitly if the checkout points elsewhere.

**PRs as a request surface: no.**

## From a spec to work

1. Keep the living spec in the repo. For the [Effect migration](../effect/README.md), review the phase and proposed slices with Gal before publishing issues. A draft or a coverage matrix is planning material.
2. When the breakdown is approved, publish one phase parent with the goal, completion criteria and a GitHub link to the spec on `main`. Reuse the parent if it exists. Link each child to its spec heading and state the observable outcome, acceptance checks and evidence it must produce.
3. Use GitHub sub-issues for scope and native **blocked by** relationships for prerequisites. A parent groups work. It does not block its own children. Apply the [appropriate label](triage-labels.md) to each implementation issue.
4. Claim an open, unassigned child only when all blockers are closed. Read its comments and the current spec before work. Link the PR to the child and include the verification result. Close the parent only after checking the phase completion criteria.

## Commands

Choose the command for the task. Set `parent`, `child` and `blocker` to issue numbers, `title` to the issue title and `body` to a Markdown file path. Omit `--blocked-by` for an independent child.

```sh
gh issue list --state open --json number,title,labels,assignees
gh issue view "$child" --json title,body,comments,labels,assignees,blockedBy
gh issue create --parent "$parent" --title "$title" --body-file "$body" --label ready-for-agent --blocked-by "$blocker"
gh issue edit "$child" --add-blocked-by "$blocker"
gh issue edit "$child" --add-assignee @me
```

To find unclaimed work under one parent, list its open children without open blockers. Check the label and read the issue before claiming it.

```sh
gh api --paginate "repos/gertzgal/neon-cards/issues/$parent/sub_issues" \
  --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | [.number, .title] | @tsv'
```

## Wayfinding operations

For a decision spanning several sessions, use a separate map issue labelled `wayfinder:map`. Give each question one child with a `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling` or `wayfinder:task` label. Create those labels only when starting a map. Use the same dependency and assignment rules above. Keep these questions separate from implementation triage.

Resolve a question with an evidence link and a conclusion in a comment. Record adopted decisions in the [log](../decisions.md), link the entry from the map and close the question. Carry the outcome into the phase spec before planning implementation.
