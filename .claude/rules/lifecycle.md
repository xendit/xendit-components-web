---
paths:
  - "sdk/src/lifecycle/**"
---

# Lifecycle / behavior tree

- `behavior-tree.ts` builds a tree of `behaviorNode(BehaviorClass, key?, ...children)` from the blackboard (`BlackboardType`): `sdkStatus` → session status → payment entity → action. Each SDK update rebuilds the tree, and `BehaviorTree` diffs it against the previous one.
- The runner calls `enter()` on new nodes, `exit()` on removed nodes, and `updatePreorder()` / `updatePostorder()` on nodes that stay. Constructors receive `(bb, key)`.
- Put state-driven side effects here (dispatching public events, telemetry via `this.bb.telemetry.append(TelemetryEvents.*)`, polling, timers, showing action UI). Clean up timers and listeners in `exit()`.
- Use exhaustive `switch` statements with `x satisfies never` in the default case, as the existing code does.
- Changing the tree shape changes which behaviors re-enter. Check that events don't fire twice and that resume (`resume.ts`, `resume-chain.test.ts`) still works.
- Tests: `behavior-tree*.test.ts` and `behaviors/*.test.ts` use `MockSdk` from `sdk/src/utils-test.ts`. User-visible flows also need a test in `sdk/test-feature-level/`.
