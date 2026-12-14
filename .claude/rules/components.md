---
paths:
  - "sdk/src/components/**"
  - "sdk/src/styles.css"
  - "sdk/src/styles.ts"
---

# UI components

- Preact with the React JSX runtime aliased. Import hooks from `preact/hooks`, not `react`.
- Get session data from the contexts in `session-provider.tsx` (`useSdk()` and the session/channel/customer hooks). Components receive the translation function `t` as a prop; follow the pattern in nearby components.
- Every visible string uses `t("<namespace>.<key>")` with a key in `sdk/src/locale/en.json` (a flat `session` object, keys like `action_va.amount_to_pay`). Interpolation uses `{{name}}`. Add the English string only.
- Styles live in `sdk/src/styles.css` and are injected by `createStyles()`. Use `xendit-`-prefixed class names and CSS custom properties (`--xendit-*`) so merchants can theme; don't add inline styles for themable values.
- Components render inside the merchant's page, so avoid global side effects (no global CSS resets, no `document`-wide listeners without cleanup).
- Accessibility: use real labels and buttons, keep keyboard focus working (see `core/form-ascociated-focus-trap.ts`, `core/dialog.tsx`).
- Card number, CVN and expiry fields are rendered by `field-iframe.tsx` inside the secure iframe. Never move card data into SDK-origin inputs.
- To check visually, start dev mode (`dev` skill) and use the mock channels in `XenditComponentsTest`. Unit tests (`*.test.tsx`) sit next to components; flows go in `sdk/test-feature-level/`.
