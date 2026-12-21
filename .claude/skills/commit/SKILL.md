---
name: commit
description: "Split zen's working tree into focused Conventional Commits, staging explicit paths. Use when asked to commit."
---

# commit

## Steps
1. `git status --short`. Group one logical change per commit.
2. Leave out: `.env*`, real student data, local port or URL changes, files you did not write and were not asked to commit. Tell the user what you left out.
3. Stage explicit paths: `git add <paths>`. Use `git add -p` when one file mixes changes.
4. A bug fix with a failing test: commit the test first.
5. Message: `type(scope): imperative lower-case summary`, at most 72 characters. Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert. Scopes: steward, server, campus, reader, prep, stats, sink, widgets, app.
6. Body: the why in a few lines, when the subject does not carry it. Write it to the `copy` skill's rules. Add `Refs #n` when an issue exists.
7. `git status` after the last commit.

## Rules
- Commit on a branch, never on `main`.
- Never push, amend, or rewrite history unless the user asks. Never force-push.

## Output
One line per commit: hash and subject. Then the files left out and why.
