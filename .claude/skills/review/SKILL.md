---
name: review
description: "Review a zen diff, branch or PR against rubric.md: the gate first, then one small reviewer per dimension the change touches. Use for review, is this safe to merge, or what could this break."
---

# review

## Input
A diff (default: `main...HEAD` plus the working tree), a branch, or a PR number (`gh pr diff <n>`).

## Steps
1. List the changed files: `git diff --stat main...HEAD; git status --short`.
2. Gate: run each `rubric.md` → Gate command the diff triggers. A failure ends the review with "changes requested".
3. Choose dimensions from `rubric.md` → Choosing dimensions. Write each chosen and skipped dimension with its trigger.
4. Spawn one `zen-reviewer` per chosen dimension, in parallel. Brief each with the dimension id, `.claude/skills/review/rubric.md`, and the files the trigger matched.
5. Verify every fail yourself: open the cited line and walk the failure scenario. Drop a fail you cannot confirm.
6. Find the one fact the change is safe because of. Prove it with a test or script that runs the real code, and paste the output. Otherwise mark it `unproven`.
7. For each confirmed fail, name the cheapest test that catches it.

## Rules
- The rubric is the whole bar. Add no items.
- "approve" needs a green gate and no confirmed fail.
- One line per finding: item id, `path:line`, failure scenario. No praise, recap or caveats.
- Post to a PR only when the user asks.

## Output
- Verdict: approve or changes requested.
- Gate: each command with its last lines.
- Dimensions chosen and skipped.
- Findings, most severe first.
- Safe because: the fact and its proof, or `unproven`.
