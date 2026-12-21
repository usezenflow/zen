---
name: docs
description: "Write or tighten zen docs (README.md, PRODUCT.md, docs/, ADRs, sink/README): concise, current, checked against the code. Use when docs are added, changed or too long."
---

# docs

## Steps
1. Pick the audience. `README.md` is for students and people trying zen: what it does, how to run it, what leaves the phone. `docs/` is for developers: structure, commands, contracts, decisions.
2. Read the doc and the code it describes. Check that each command, path and number still exists.
3. Rewrite to the `copy` skill's English rules.
4. Compare with the original: every command, number, limit and conclusion survives.
5. Check relative links resolve.
6. A decision with a lasting trade-off gets an ADR in `docs/adr/NNNN-title.md`: context, decision, consequences.

## Rules
- One doc, one mode: tutorial, how-to, reference or explanation.
- One name per thing, the name the code uses.
- State current behaviour, with no wording that contrasts it with removed behaviour.
- A README stays under about 150 lines.

## Output
Changed files with line counts before and after, and where any moved detail now lives.
