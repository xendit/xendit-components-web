---
paths:
  - "sdk/src/index.ts"
  - "sdk/src/public-*.ts"
  - "sdk/src/bff-marshal.ts"
  - "README.md"
---

# Public API

- `sdk/src/index.ts` re-exports `public-sdk.ts`, `public-event-types.ts`, `public-options-types.ts` and `public-data-types.ts`. Anything exported from those files is public unless it is marked `/** @internal */`.
- The build runs `tsc -p tsconfig.build.json` (`stripInternal: true`) and then API Extractor with every message at error level. A malformed TSDoc tag or a public type that references an unexported type fails `pnpm build`. Run `XENDIT_COMPONENTS_USE_TEST_PINNING_KEYS=1 pnpm build` after changing public types.
- Public types use the `Xendit*` prefix and camelCase fields. BFF types (`Bff*`, snake_case) are converted in `bff-marshal.ts`; never expose `Bff*` types publicly.
- Events are `Event` subclasses in `public-event-types.ts` (e.g. `XenditInitEvent`). A new event needs its class, its entry in the event map so `addEventListener` is typed, a README section, and usually a feature test in `sdk/test-feature-level/`.
- New public methods on `XenditComponents` need TSDoc and a README section under "Components API", matching the style of the existing sections. `XenditComponentsTest` must keep the same API.
- Breaking changes (renamed or removed members, changed event payloads, changed defaults) need explicit user approval and a `### Notable` CHANGELOG entry at release.
