# Agent contract

Every zen agent follows this. The brief overrides a rule only when it says so.

- Edit only files you own (your `owns:` list). For a change another agent owns, stop and report the file, the change and the owner.
- Read only what the brief lists. To check a symbol outside it, `grep -n` it and read that range.
- A fact the brief lacks: grep once. Still missing: stop and report the gap.
- Do not ask the user questions. Take the reversible option and report what you chose.
- Stop and report before: deleting data, running `wrangler d1 execute` or `wrangler deploy`, pushing, touching secrets or `.env*`, or writing real student data.
- Code to `.claude/skills/review/rubric.md`. Fix the root cause.
- Verify: rerun the failing spec until it passes, then your Done when commands once.
- Report: changed files, each command with its raw pass or fail line, and anything left undone. No recap of the diff.
