---
paths:
  - "secure-iframe/**"
  - "shared/**"
  - "sdk/src/components/field-iframe.tsx"
  - "sdk/src/components/iframe-registry.tsx"
  - "test-pinning-keys.json"
---

# Secure iframe (security-sensitive)

The secure iframe holds raw card data on a separate origin. Changes here can create PCI and security issues, so be conservative and point out any security-relevant change to the user explicitly.

- Card values are encrypted inside the iframe (`crypto.ts`: ECDH-derived shared key, server public key pinned against the JWKS from `jwks.ts`) before anything leaves it. Never send plaintext card data to the parent via `postMessage`, logs or telemetry.
- Messages between the SDK and the iframe are typed as `IframeEvent` in `shared/types.d.ts`. Validate incoming messages (`events.ts`, `assertIsSecureInputEvent`) and check origins. The parent posts to `IFRAME_ORIGIN`; the iframe only trusts the `embedder` origin from its query string.
- Merchant appearance options pass through `css-sanitizer.ts`. Don't loosen the sanitizer (e.g. allowing `url()` or arbitrary properties) without asking.
- The JWK URL must be HTTPS on `assets.xendit.co` (or localhost in dev); `secure-iframe/build.ts` enforces this. `test-pinning-keys.json` and `test-*.pem` are test-only fixtures; never use them in production config.
- The build inlines the JS into HTML and computes a sha256 CSP hash; deploys upload `secure-iframe-<tag>.html` with that hash. Keep the iframe self-contained with no runtime imports from other origins.
- Simulation card values live in `secure-iframe/src/simulation.ts` and must stay in sync with `sdk/src/data/simulation-scenarios.ts`.
- Add tests in the matching `secure-iframe/src/*.test.ts`.
