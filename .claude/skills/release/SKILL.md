---
name: release
description: Prepare a xendit-components-web release - bump the version, write the CHANGELOG entry and open the release PR, then walk through tagging, deploys and npm publish.
disable-model-invocation: true
argument-hint: "[version, e.g. 0.0.49]"
---

# Release

Target version: `$ARGUMENTS` (if empty, propose the next patch version from `package.json` and confirm with the user).

## 1. Prepare the release PR (you do this)

1. Make sure `main` is clean and up to date: `git checkout main && git pull`.
2. Find the changes since the last release: `git log --oneline <last "chore: Release" commit>..HEAD`.
3. Check whether `sdk/src/locale/en.json` changed since the last release. If so, warn the user: translations should be synced (Buddy "Sync Git to Lokalise", then "Sync Lokalise to Git", and merge that PR) before releasing.
4. Branch: `git checkout -b release/<version>`.
5. Bump: `./bump <version>` (runs `npm version <version> --no-git-tag-version`; only edits `package.json`).
6. Add a section at the top of `CHANGELOG.md` in the existing style:

   ```md
   # <version>

   ### Notable (behavior changes merchants should know about; omit if none)

   ### Features (omit if none)

   ### Bug Fixes (omit if none)

   - One merchant-facing line per change
   ```

   Write from the merchant's point of view. Skip internal-only chores (deps, CI) unless they affect merchants.

7. Show the user the CHANGELOG entry and get approval.
8. Commit `package.json` + `CHANGELOG.md` with the message `chore: Release <version>`, push, and open a PR with the same title. Only these two files should change.

## 2. After merge (the user does this; give them the checklist)

1. Create a GitHub release with tag `v<version>` on `main`: https://github.com/xendit/xendit-components-web/releases/new. Release notes: `See [CHANGELOG.md](https://github.com/xendit/xendit-components-web/blob/main/CHANGELOG.md)`.
2. Staging deploy on the tag: https://asia.buddy.works/xendit/xendit-components-web/pipelines/pipeline/1756/run, then check https://assets.stg.tidnex.dev/components/postrelease-testbed.html
3. Prod deploy on the tag: https://asia.buddy.works/xendit/xendit-components-web/pipelines/pipeline/1757/run, then check https://assets.xendit.co/components/postrelease-testbed.html
4. npm publish: run https://github.com/xendit/xendit-components-web/actions/workflows/npm-publish.yml with input `v<version>` (including the `v`).

Never create tags, trigger deploys, or publish to npm yourself. The tag, `package.json` version and `XENDIT_COMPONENTS_VERSION` must match, or the CI build assertion fails.
