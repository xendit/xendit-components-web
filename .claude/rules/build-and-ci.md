---
paths:
  - "build.ts"
  - "*/build.ts"
  - "package.json"
  - "pnpm-lock.yaml"
  - "pnpm-workspace.yaml"
  - "hosts.json"
  - "api-extractor.json"
  - "tsconfig*.json"
  - "publish-test.sh"
  - ".github/**"
  - ".buddy/**"
---

# Build, packaging and CI

- `build.ts dev|prod` runs `sdk/`, `secure-iframe/` and `action-landing-iframe/` builds in parallel. `prod` also generates `sdk/dist/index.d.ts` with API Extractor.
- SDK outputs (all referenced by `package.json` `exports`): `dist/index.umd.js` (global `Xendit`), `dist/esm-bundled/` (browser, deps bundled, libphonenumber split into its own chunk), `dist/esm-external/` and `dist/cjs/` (Node/bundlers, deps external). If you change outputs, update `exports` and run `./publish-test.sh`.
- Env vars: `XENDIT_COMPONENTS_VERSION` (must equal `v` + package.json version in CI), `XENDIT_COMPONENTS_SECURE_IFRAME_URL`, `XENDIT_COMPONENTS_JWK_URL`, `XENDIT_COMPONENTS_USE_TEST_PINNING_KEYS=1`. Hosts come from `hosts.json`. A new build-time value must be added to the build's replace map, `vitest.config.ts` `define`, `.github/workflows/*` and both `.buddy/*-deploy.yaml` files.
- CI (`build-and-test.yml`) runs on every push: frozen-lockfile install, then `tsc`, `lint`, `prettier`, `build` + `publish-test.sh`, `test`. Commit `pnpm-lock.yaml` changes along with `package.json`.
- `npm-publish.yml` (manual, tag input) and the Buddy prod/staging deploys build from release tags `vX.Y.Z`. Don't change publish or deploy flows without asking; they affect production.
- Only `sdk/dist`, `README.md` and `CHANGELOG.md` are published (`files` in package.json).
