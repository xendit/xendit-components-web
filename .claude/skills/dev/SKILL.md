---
name: dev
description: Start the xendit-components-web dev servers and check a change in the browser test page. Use when asked to run dev mode, start the app, see a UI change, reproduce a bug in the browser, or screenshot the SDK.
---

# Run dev mode

1. Make sure dependencies are installed (`pnpm install` if `node_modules` is missing or the lockfile changed).
2. Check that ports 4443 and 4444 are free: `lsof -i :4443 -i :4444`. If a previous `pnpm dev` is still running, reuse it instead of starting another.
3. Start it in the background: `pnpm dev` (runs `./build.ts dev`). Wait for these lines:
   - `Server for sdk running at https://localhost:4443/`
   - `Server for secure-iframe at https://localhost:4444/`
   - `Rollup build completed`
4. Open https://localhost:4443/ (in Chrome, if browser tools are available).

## What the page offers

- An empty SDK-key box means `XenditComponentsTest` with mock channels from `sdk/src/data/test-data.ts` (mock cards, mock e-wallets with iframe, deep link, push notification and phone flows, plus UI test cases).
- To hit a real backend, the user pastes a `components_sdk_key` from a Create Session call and presses Enter (it is stored in localStorage). The key decides which environment is used (prod/staging × live/dev, via `hosts.json`). Never create real sessions or paste keys yourself unless the user provides them.
- A resume checkbox for testing the post-redirect resume flow, and log boxes for events and channel properties.

## Notes

- Saving a file rebuilds automatically; reload the page afterwards. Requests wait while a build is in progress.
- The certificate is self-signed (`test-cert.pem`). The user must import it in Chrome (`chrome://certificate-manager/`) for Google Pay to work. If they clicked past a cert warning, they need to restart the browser.
- `sdk/test-ui.cts` is the page source. It must stay one file with no imports (types are stripped and it is inlined).
- Build errors appear in the `pnpm dev` output as `Rollup error:`.
- Stop the dev server you started (by its task or process id) when you're done, unless the user wants it left running.
