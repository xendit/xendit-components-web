---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "sdk/test-feature-level/**"
  - "vitest.config.ts"
  - "setup-vitest.ts"
---

# Tests

- Vitest + jsdom + Testing Library (`@testing-library/dom`, `user-event`, jest-dom matchers). Globals are enabled; the existing files still import `describe/it/expect` from `vitest`, so follow that.
- Unit tests sit next to the source (`foo.ts` → `foo.test.ts`). End-to-end-style SDK tests live in `sdk/test-feature-level/` and use the real SDK:

  ```ts
  const sdk = new XenditComponentsTest({ componentsSdkKey: "test-client-key" });
  document.body.appendChild(sdk.createChannelPickerComponent());
  await waitForEvent(sdk, "init");
  ```

  Clean up with `afterEach(() => document.body.replaceChildren())`. Mock data comes from `sdk/src/data/test-data.ts`. Google Pay and Apple Pay are mocked by `digital-wallet-mock-*.ts`.

- For behavior and telemetry unit tests, use `MockSdk` from `sdk/src/utils-test.ts`.
- Build-time constants (`process.env.XENDIT_COMPONENTS_*`, `PRIVATE_PINNING_KEY_MACRO`) are defined in `vitest.config.ts`.
- `import-in-node.test.ts` runs with `// @vitest-environment node`. Keep the SDK importable in Node: no top-level `window`/`document` access.
- Coverage is on by default. CI uploads lcov and JUnit to Codecov.
- Debug one file: `pnpm vitest run <file>`, or `pnpm test:debug` to see console output. Never weaken or delete an assertion just to make a test pass; ask if the expected behavior is unclear.
