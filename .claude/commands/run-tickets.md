---
description: Build a chain of tickets, one session per ticket, merging each into a target branch.
argument-hint: "<tickets, e.g. 2360-2369> into <target branch> [push]"
disable-model-invocation: true
---

Build these tickets, blockers first, until all are landed: $ARGUMENTS

You are the **coordinator**: you brief, check and land. The ticket sessions
write the code.

By typing this command the user approves, for these tickets and this target
branch only: starting the sessions, merging their branches into the target,
and closing the issues. With `push`, also pushing the target after each
landing; otherwise the target stays local. `develop`, `staging` and
`production` are never a target: refuse and ask for another branch. If the
target is missing from the arguments, ask for it.

## 1. Read the chain

- Read every ticket with its comments, its parent spec and the ADRs it names.
- Read the blocking edges from GitHub, not from memory
  (`gh api repos/eduhub-org/eduhub/issues/<n>/dependencies/blocked_by`).
- Fetch, and bring the local target branch up to date with `origin` by
  fast-forward. If they have diverged, ask.
- Find what an earlier run left: a ticket with an assignee may have a session
  (`list_sessions` with `linked`) or an unmerged branch. Continue that one
  instead of starting a second.
- An open blocker outside the list stops its ticket, unless its code is
  already on the target branch. Say which you treated that way.

Done when every ticket is closed, ready, or waiting for a named blocker. Show
the user the order in a short table and carry on without waiting.

## 2. Start each ready ticket

Claim it (`gh issue edit <n> --add-assignee @me`), then start a session with
`start_session`: `initiation: "user_asked"`, `context: "fresh"`,
`use_worktree: true`, `source_branch: <target>`, `wake_when_done: true`.

Run tickets side by side only if they will touch different files. At most one
running ticket may add a migration, change Hasura metadata or use the local
Docker stack: worktrees share that one stack and database.

The brief contains:

- the ticket number, to be read in full with `gh`, and the ADR and spec it
  relies on, with the branch they are on;
- these steps, which are those of the user-only `implement` skill: build with
  `/mattpocock-skills:tdd` at the seams named under "Testing Decisions" in the
  spec; typecheck and run single test files along the way and the full suites
  once at the end; review with `/mattpocock-skills:code-review` against the
  target branch and fix what it finds; commit to its own branch;
- `AGENTS.md` applies, including the manual in both languages;
- whether it holds the Docker stack. If not, it reports what it could not
  test there;
- it leaves pushing, merging, closing issues and opening PRs to the
  coordinator;
- an **open question** ends its turn with the question and the options,
  instead of a guess;
- its final report: each acceptance criterion with its evidence, test results,
  review findings left open, and its branch.

Then end your turn. The app wakes you when sessions finish; do not poll.

If the app refuses a start, propose the same session as a card
(`own_initiative`) and tell the user it needs their click. Without
`start_session` (plain terminal), use a subagent with `isolation: "worktree"`
per ticket.

## 3. Check

A report is a claim. Before landing, on the session's branch:

- read the diff against the target (`git diff <target>...refs/heads/<branch>`);
- find each acceptance criterion in the code or a test;
- check that nothing outside the ticket changed.

Send what is missing back to the same session with `SendMessage`, and check
again. Done when every criterion is met or is named as an open question.

## 4. Land

One ticket at a time, in the worktree that has the target checked out (add one
if none has; the user's main checkout stays on its branch):

1. Merge `refs/heads/<branch>` with `--no-ff` and the message
   `chore: merge #<n> <short title>`. Resolve conflicts by the intent of both
   tickets (`/mattpocock-skills:resolving-merge-conflicts`).
2. Run lint and the full frontend and function suites on the merged result
   (`/lint-project`, `/run-tests`). If they fail and did not before, undo the
   unpushed merge and send the failure back to the session.
3. With `push`: push the target.
4. Comment on the issue with the merge commit, what was tested and what was
   not, then close it. Merging outside the default branch does not close it.

Then return to step 2 for whatever this unblocked. A running session whose
files the merge touched is told to merge the target into its branch.

## Open questions

Decide everything the tickets, spec, ADRs and code answer. Stop a ticket and
ask the user only when:

- the answer is a product, legal or data decision none of them contains;
- two of them contradict each other;
- the same check still fails after two attempts by the session;
- the next step needs an approval this command does not give.

Ask with your recommendation first. Tickets that don't depend on the answer
keep running. Send the answer to the session, and record it as a comment on
the ticket.

## Finish

Done when every ticket is closed or waits for the user. Report:

1. tickets landed, with their merge commits
2. tickets still open, and the question or blocker of each
3. what was not tested, e.g. against real Stripe or in the browser
4. Docker services to rebuild or restart, and migrations to apply
5. whether the target branch is pushed

Then offer to archive the ticket sessions.
