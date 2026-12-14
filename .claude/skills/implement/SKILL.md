---
name: implement
description: End-to-end SDLC for a change in xendit-components-web - understand the task, branch, implement with tests, verify, commit and open a pull request. Use when asked to implement a feature or fix, work on a ticket, or take a change through to a PR.
argument-hint: "[task description, ticket or issue link]"
---

# Implement a change and open a PR

Task: `$ARGUMENTS`

Follow these phases in order. Report each check's real result; never claim a check passed if you didn't run it.

## 1. Understand

- Restate the task in one or two sentences. If it is a GitHub issue, read it with `gh issue view <n>`.
- Find the code involved. Use the repo map in `.claude/CLAUDE.md`. The path-scoped rules in `.claude/rules/` load when you touch those areas; follow them.
- Decide the change type: `feat`, `fix` or `chore` (deps, CI, docs, tooling).
- Stop and ask the user before going further if the change would:
  - change or remove public API (anything exported from `sdk/src/index.ts`);
  - touch secure-iframe crypto, key pinning, CSS sanitizing or `postMessage` validation;
  - add a runtime dependency;
  - change deploy or publish flows (`.github/workflows/npm-publish.yml`, `.buddy/*`).
- For non-trivial work, share a short plan (files to change, tests to add) before editing.

## 2. Branch

```sh
git checkout main && git pull --ff-only
git checkout -b <type>/<short-kebab-name>    # e.g. fix/gpay-add-country-code, feat/applepay
```

Never commit directly to `main`.

## 3. Implement

- Keep the change focused on the task. Don't reformat or refactor unrelated code.
- Write tests with the code:
  - a bug fix gets a test that fails without the fix;
  - a feature gets unit tests next to the source and, for user-visible flows, a test in `sdk/test-feature-level/`.
- User-facing strings: add keys to `sdk/src/locale/en.json` only.
- New channel types or flows: add a mock to `sdk/src/data/test-data.ts`.
- Public API changes: add TSDoc, update `README.md`, and mark private exports `/** @internal */`.
- Don't bump `package.json` or edit `CHANGELOG.md`; that happens in the release PR (`/release`).

## 4. Verify

Run what CI runs:

```sh
pnpm tsc
pnpm lint
pnpm prettier            # fix with: pnpm prettier:fix
pnpm test
```

If you changed build scripts, `package.json`, exports or dependencies, also run:

```sh
XENDIT_COMPONENTS_USE_TEST_PINNING_KEYS=1 pnpm build && ./publish-test.sh
```

For UI changes, check the change in the browser with the `dev` skill, using the mock channels.

Fix failures before moving on. If a failure is unrelated to your change and already exists on `main`, say so rather than fixing it in this PR.

## 5. Commit

- Stage only the files you meant to change: `git add <paths>`, never `git add -A` blindly. Check with `git status` and `git diff --staged`.
- Subject: `<type>: <Imperative summary>`, e.g. `fix: Skip googlepay on resume`. Add a body explaining why when it isn't obvious.
- Let the Husky hooks run (pre-commit runs lint, prettier and tsc; pre-push runs a build and the tests). Never use `--no-verify` unless the user asks.

## 6. Open the PR

```sh
git push -u origin HEAD
gh pr create --base main --title "<type>: <Summary>" --body "<body>"
```

- Title = the commit subject. It becomes the squash-merge subject, with `(#123)` appended.
- Body: a short bullet list of what changed and why (the repo's style). Add these when they apply:
  - **Testing:** what you ran and what you checked manually;
  - **Public API:** new or changed members, and whether it is breaking;
  - **Translations:** new `en.json` keys, which need a Lokalise sync before the next release;
  - **Security:** any secure-iframe impact.
- Link the issue (`Fixes #123`) if there is one.
- Give the user the PR URL. CI (`tests` workflow) runs on push; if asked, watch it with `gh pr checks --watch` and fix failures.

Never merge the PR yourself, and never tag, deploy or publish. Releases go through `/release`.
