---
name: pr
description: "Open a zen pull request with gh: Conventional Commit title, verified checks, a short body. Use when asked to open, draft or submit a PR."
---

# pr

## Steps
1. Branch name is `type/short-description`, the tree is clean (`git status --porcelain` prints nothing), and `git rev-list --count origin/main..HEAD` is above 0.
2. Run the gate (`../review/rubric.md` → Gate) for the touched areas. Record each as pass or fail.
3. Write the body to a `mktemp` file outside the repo:
   - `## Why`: the goal, in two lines.
   - `## Changes`: by area, one line each. No diff recap.
   - `## How to verify`: each gate command with pass or fail; for UI, screenshot paths.
   - `## Risk`: what could break for students, and new network hosts or data that leaves the phone. `None` when none.
4. Title: `type(scope): summary`, at most 72 characters.
5. Ask the user before pushing. Then `git push -u origin HEAD` and `gh pr create --base main --title "<title>" --body-file <file>`. Add `--draft` when a check fails.

## Rules
- Never merge. Never force-push.
- Body under 40 lines, written to the `copy` skill's rules.

## Output
The PR URL.
