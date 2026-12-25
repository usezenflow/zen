---
name: release
description: "Release zen: read the commits since the last version, class the change as major, minor or patch, write the Vietnamese CHANGELOG.md entry and bump package.json. Use when asked to release, ship a version, bump the version or update the changelog."
---

# release

Pushing a new version to `main` makes CI build both apps and publish the GitHub release that phones update from. The app shows each `- ` line of the entry as what's new.

## Steps
1. Commit pending work first with the `commit` skill, if the user asked for it. Stop on any other uncommitted change to `package.json` or `CHANGELOG.md`.
2. `git fetch --tags`, then read `version` in `package.json`. If `v<version>` has no tag, that version is still unreleased: add to its entry and do not bump again, unless the new changes class higher.
3. List what changed since the last tag: `git log --format='%h %s%n%b' v<version>..HEAD`. Open the diff when the message does not say what a student sees.
4. Keep only what a student notices in the app. Leave out `sink/`, docs, tests, CI, skills, refactors, and a bug that never reached a release.
5. Class it by the highest that applies. The commit type is a hint; what the student sees decides.
   - major: the app works in a new way, or the student must do something to keep their data or habits. Example: 27.0.0, zenflow on the phone.
   - minor: a new screen or feature worth opening the app for, or a redesign across screens. Example: 27.1.0.
   - patch: fixes, wording, speed, and small additions to what is already there. Example: 27.1.6. In doubt, patch.
   - none: nothing passed step 4. Say so and stop, with no bump.
6. Bump: major `x+1.0.0`, minor `x.y+1.0`, patch `x.y.z+1`. Each part stays below 100, or Android's `versionCode` breaks (`app.config.js`).
7. Add the entry at the top of `CHANGELOG.md`, under `# zen`:

   ```
   ## <version>

   ### Patch Changes

   - <one change>
   ```

   The heading is `Major Changes`, `Minor Changes` or `Patch Changes`. Write to the `copy` skill's Vietnamese rules: one line per change a student would name, however many commits it took, 1 to 5 lines for a patch. Say what is different now, not how. Start with `Widget:`, `Android:` or `iPhone:` when it is only there.
8. Set `version` in `package.json` to match. Run `node -p "require('./app.config.js')({config:{}}).extra.notes"`: it prints the new lines.
9. Commit the two files alone: `build: release <version>, <two to five words>`.

## Rules
- Do not ask which class. Pick it and give the reason in one line.
- Edit `CHANGELOG.md` directly. Never add a changeset file as well: CI would open a second bump.
- Push only when the user asks. Before pushing, the gate (`../review/rubric.md` → Gate) is green on this code. Never force-push or create the tag by hand: CI tags.

## Output
The class and why, old and new version, the entry, the commit, and whether it was pushed.
