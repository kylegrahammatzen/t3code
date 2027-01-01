# Updating Graphite

Graphite is this fork's custom frontend. `custom-frontend` is its long-lived branch: T3 Code's `main` at some release, plus our commits. It follows stable releases (`vX.Y.Z`), not nightlies.

`custom-frontend-v0.1.18` exists only until 0.1.19 is in use. New Graphite work lands there first, and moves to `custom-frontend` during the 0.1.19 update.

## Rules

- Prepare updates in a separate worktree, on `graphite-update-<version>`. Never on a long-lived branch.
- **Ask before** pushing, moving `custom-frontend`, or deleting a branch. Never force-push.
- **Never write to the folder the desktop app has open** (`customFrontend.directory` in its `desktop-settings.json`, which is read-only to us). Replacing its `index.html` reloads the window and can lose a draft. Each version gets a new folder.
- A build only suits the desktop version it was made from. The user updates T3 Code, then selects the matching folder. **View → Restore Bundled Frontend** recovers from a bad one.

## Steps

1. Compare `gh release view --repo pingdotgg/t3code --json tagName` with the newest `Graphite/<version>` folder and any existing `graphite-update-*` branch. If that release is already prepared, stop.
2. Fetch the tag from `upstream` and add a worktree next to this one on `graphite-update-<version>`, starting at `origin/custom-frontend`.
3. For 0.1.19 only, run `git cherry origin/custom-frontend origin/custom-frontend-v0.1.18 v0.1.18` and cherry-pick commits marked `+` that `custom-frontend` lacks. Both branches carry the same work under different hashes, so compare subjects too.
4. `git merge --no-ff <tag>`. In a conflict keep T3 Code's behavior and reapply Graphite's look on top. If the right result is unclear, `git merge --abort`, remove the worktree and report the files.
5. `pnpm install --frozen-lockfile`, then `vp run check:changed <tag>`, which checks only our changes and takes a few minutes. Its i18n step already fails on `custom-frontend`. Compare any other failure with that branch, and fix only those the update caused. Also run the browser tests for `src/components/chat/ThreadDetails` and `ThreadRelationshipsControl`, which cover Graphite's layout.
6. In `apps/web`, run `vp build` with `VITE_RELEASE_CHANNEL=stable` and `APP_VERSION=<version>`, and `VITE_HTTP_URL` and `VITE_WS_URL` unset. Then run `node scripts/verify-built-boot.ts`.
7. Copy `apps/web/dist` to a new `Graphite/<version>` folder. Stop if it already exists.
8. Report what changed, any conflicts and how they were resolved, and each check's result. Ask whether to fast-forward `custom-frontend` and push. Remove the worktree, but keep the branch until then.
