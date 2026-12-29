# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,issueType,labels,parent,subIssues,blockedBy,comments`. If it has a parent, read that too: it holds the spec.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

## Ideas, issues and the board

Everything is in the GitHub project "Etoki Ideas & Roadmap" (number 2, owner `jokla`).

- **An idea is a draft** in the project: something we might do. Add one with `gh project item-create 2 --owner jokla --title "..." --body "..."`, in this form:

  ```markdown
  **Why:** the problem, and for whom
  **What:** the idea in one or two sentences
  **Open:** what must be decided first
  **After:** what has to be done before it, if anything
  **Source:** link, if any
  ```

- **An issue is something the author decided to do.** Only the author decides that an idea becomes one, also before `/to-spec`. Then convert the draft, so that no copy of it is left; its item id is in `gh project item-list 2 --owner jokla --limit 200 --format json`:

  ```bash
  gh api graphql -f item=<item-id> -f repo="$(gh repo view --json id --jq .id)" -f query='mutation($item: ID!, $repo: ID!) { convertProjectV2DraftIssueItemToIssue(input: {itemId: $item, repositoryId: $repo}) { item { content { ... on Issue { number } } } } }'
  ```

  Set its type, and turn its "After" line into a dependency.
- **An issue that was no draft before** is added to the project: `gh project item-add 2 --owner jokla --url <issue-url>`. Sub-issues are not added; they are seen in their parent.
- **The board** shows the issues in four columns: Backlog, Next (at most 5), In Progress (at most 3) and Done. The author and agents move the cards. An agent moves the card of the issue it works on without asking, and says so: to Next when its spec is ready, to In Progress when the building starts, to Done when it is closed. When a column is full, it asks the author what to take out.
- **Every issue has a type** (`--type`), also a sub-issue, which gets none by itself:
  - `Feature`: something new for users. Its body holds the spec.
  - `Bug`: something is broken.
  - `Task`: other work, and the pieces of a Feature.
- **Types replace the labels `bug` and `enhancement`.** Where a skill applies one of those, set the type `Bug` or `Feature` instead. For `/triage` the type is the category, and `Task` counts as one.
- **What must be finished first is a dependency**, not only a sentence: `gh issue edit <number> --add-blocked-by <number>`. Do not start an issue while one that blocks it is open.
- **Do not implement an issue that has sub-issues** as if it were one ticket: work on those, or on all of them with `/implement-spec`.
- **Ticket numbers in documents and code from before 28 December 2026** mean the old files in `.scratch/`, not GitHub issues. They are in the git history, at commit `f6edbd6`.

## Closing work

**Work is closed through a pull request**, for `/implement` and `/implement-spec` too: commit on a branch, never on `master`, and open a pull request.

- Its body has a `Closes #<number>` for each issue it finishes; for a whole spec, the spec's issue and every sub-issue. GitHub closes them at the merge, so do not close them by hand.
- After a review, the author approves the squash merge on GitHub. Then update the local `master` with `git pull --ff-only`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue with a type. If it has no parent, add it to the project.

**A spec for an idea that already has an issue goes into that issue:** replace its body with the spec (`gh issue edit <number> --body-file <file>`), and keep what the idea said that the spec does not. Do not create a second issue. Replace the label `needs-triage` with `ready-for-agent`. The tickets become its sub-issues.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
