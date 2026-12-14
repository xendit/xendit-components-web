# xendit-components-web

Xendit Components: a browser payment SDK (TypeScript + Preact, built with Rollup, tested with Vitest, managed with pnpm). Published to npm as `xendit-components-web` and to the CDN at `assets.xendit.co/components/<tag>/`. It talks to the Xendit Sessions API through the checkout UI gateway (BFF).

## Repo map

| Path                                       | What                                                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `sdk/src/public-sdk.ts`                    | `XenditComponents` / `XenditComponentsTest` classes: the public API and orchestration (large file, read in parts) |
| `sdk/src/public-*-types.ts`                | Public options, data and event types                                                                              |
| `sdk/src/index.ts`                         | Public entry: everything exported here is public API                                                              |
| `sdk/src/lifecycle/`                       | Behavior tree that drives session state (loading → active → submission → action → completed/failed)               |
| `sdk/src/components/`                      | Preact UI (channel picker, forms, fields, action UIs, digital wallets). `core/` = generic primitives              |
| `sdk/src/backend-types/`                   | BFF response types (`Bff*`). `bff-marshal.ts` converts them into public `Xendit*` types                           |
| `sdk/src/api.ts`, `networking.ts`          | BFF endpoints, defined with `endpoint<...>()`                                                                     |
| `sdk/src/locale/*.json`, `localization.ts` | i18n strings; `en.json` is the source of truth                                                                    |
| `sdk/src/telemetry*.ts`                    | Telemetry events (`TelemetryEvents.*`)                                                                            |
| `sdk/src/data/test-data.ts`                | Mock session and channels used by `XenditComponentsTest` and by tests                                             |
| `sdk/test-feature-level/`                  | Feature tests driving the whole SDK in jsdom                                                                      |
| `sdk/test-ui.cts`                          | Dev test page (single file, no imports)                                                                           |
| `secure-iframe/`                           | Separate-origin iframe for card inputs (encryption, key pinning, CSS sanitizing)                                  |
| `action-landing-iframe/`                   | Landing page for redirect actions                                                                                 |
| `shared/`                                  | Types shared between the SDK and the iframes (`IframeEvent`, i18n types)                                          |
| `build.ts`, `sdk/build.ts`, `*/build.ts`   | Rollup builds + HTTPS dev servers, run directly by Node (`--experimental-transform-types`)                        |
| `hosts.json`                               | Gateway and telemetry hosts, injected at build time as `process.env.*`                                            |

## Commands

Use **pnpm only** (never npm or yarn). Node 24+.

| Task                   | Command                                                       |
| ---------------------- | ------------------------------------------------------------- |
| Install                | `pnpm install`                                                |
| Dev server             | `pnpm dev` → https://localhost:4443/ (secure iframe on :4444) |
| All tests              | `pnpm test`                                                   |
| One test file          | `pnpm vitest run path/to/file.test.ts`                        |
| Update snapshots       | `pnpm vitest run -u <file>` (review the diff)                 |
| Type check             | `pnpm tsc`                                                    |
| Lint (0 warnings)      | `pnpm lint` / `pnpm lint:fix`                                 |
| Format                 | `pnpm prettier` / `pnpm prettier:fix`                         |
| Local production build | `XENDIT_COMPONENTS_USE_TEST_PINNING_KEYS=1 pnpm build`        |

A plain `pnpm build` fails with `XENDIT_COMPONENTS_JWK_URL is required`. That is expected; set the test-keys env var as shown.

To run dev mode or check a UI change in the browser, use the `dev` skill. To take a feature or fix from task to pull request, follow the `implement` skill (the SDLC: understand → branch → implement + tests → verify → commit → PR). For releases, the user runs `/release`.

## Before you say a change is done

Run what CI runs, and report the real results:

1. `pnpm tsc`
2. `pnpm lint`
3. `pnpm prettier` (fix with `pnpm prettier:fix`)
4. `pnpm test` (or the relevant files while iterating, then the full suite)
5. If you touched build scripts, exports, `package.json` or dependencies: `XENDIT_COMPONENTS_USE_TEST_PINNING_KEYS=1 pnpm build && ./publish-test.sh`

The Husky hooks run lint, prettier and tsc on commit, and a full build plus tests on push. Never bypass them with `--no-verify` unless the user asks.

## Implementation rules

- **Public API is a contract.** Anything exported from `sdk/src/index.ts` ships to merchants. Mark exported-but-private members with `/** @internal */` (they are stripped from `index.d.ts`). New public methods, options or events need TSDoc, a `README.md` entry, and a CHANGELOG line at release. Don't rename or remove public members without asking.
- **Keep layers separate.** Backend shapes stay in `backend-types/` as `Bff*`; convert them to public `Xendit*` types in `bff-marshal.ts`. Don't leak `Bff*` types into the public API.
- **State flows through the behavior tree.** Side effects tied to session/payment state (events, polling, telemetry, showing actions) belong in a `Behavior` (`enter`/`exit`/`update*`) wired into `lifecycle/behavior-tree.ts`, not in components.
- **UI is Preact** with `react/jsx-runtime` aliased to Preact. Use `preact/hooks`. Pass the translation function `t` and data in as props or get them from `session-provider.tsx` contexts (`useSdk()`, etc.).
- **All user-facing text goes through i18n.** Add keys to `sdk/src/locale/en.json` only; other locales come from Lokalise. Never hand-edit `id/th/vi/es.json`.
- **Card data never touches the SDK origin.** Sensitive inputs live in `secure-iframe/` and talk to the SDK through `postMessage` with types in `shared/types.d.ts`. Treat changes there as security-sensitive (see `.claude/rules/secure-iframe.md`).
- **Mocks:** new channel types or flows should get a mock in `sdk/src/data/test-data.ts` so they work in `XenditComponentsTest` and the dev page without a backend.
- **Config at build time:** env values are substituted as `process.env.X` by Rollup's replace plugin (and `define` in `vitest.config.ts`). Adding one means updating `sdk/build.ts`, `vitest.config.ts`, CI and the Buddy deploy configs.
- **Dependencies:** they ship to merchants, so keep them minimal and ask before adding a runtime dependency. pnpm refuses versions published less than 24 hours ago (`minimumReleaseAge`).
- **Style:** Prettier (2 spaces); prefix unused vars and args with `_`; no `any` without an eslint-disable and a reason.

## Git

- Conventional Commit subjects: `feat: …`, `fix: …`, `chore: …`. PRs are squash-merged as `fix: Thing (#123)`.
- Don't bump `package.json` or edit `CHANGELOG.md` in feature PRs; that happens in the release PR.
- `CONTRIBUTING.md` mentions `./trigger-lokalise-pr.sh`, which no longer exists. Translations sync through the Buddy pipelines "Sync Git to Lokalise" and "Sync Lokalise to Git" (`lokalise-upload.sh` / `lokalise-download.sh`).
