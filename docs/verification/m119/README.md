# Chora 1.2.3 private candidate and installer checks

[中文](README.zh-CN.md) · [Platform issue](platform.md) · [ADR-025](../../adr/ADR-025-候选内容锁与只读兼容检查.md) · [Installer](../m117/README.md)

**The private market candidate is pinned. Public release remains on hold.** The [lock](../../../chora/plugin/candidate-1.2.3.json) identifies the five products tested in M1.18. One of six local development exports matched, as did both domain-specific test deliveries. Repacking the tested kit with its predecessor reproduced both ZIPs and catalog.json byte for byte. The lock is a content check for trusted inputs, not proof of origin. No source commit or CI artifact has been confirmed for a public 1.2.3 release.

## Verification

From the repository root, use a trusted private kit, its original 1.2.2 directory, an unused output directory and the matching host checkout with its contract dependencies installed. The candidacy flag selects the pinned versions without switching branches or changing the active development version. Keep domain materials private.

```sh
export OP="${OP:?}"
node --import "$OP/packages/contracts/node_modules/tsx/dist/loader.mjs" chora/plugin/package.mjs \
  "${KIT:?}" "${OUT:?}" ontomato-ai "${PREVIOUS:?}" --candidate=1.2.3
node docs/verification/m118/compare.mjs "$OUT"
node chora/plugin/check-release.mjs --candidate=1.2.3
```

The last command separately checks the existing offline ZIP under dist/m114/offline. The earlier local 1.2.3 preview failed this check on editor and workspace. Preserve it for diagnosis. Do not distribute it as this candidate. An offline preview has only three shared components and a generic Skill. It cannot verify the domain application or full Skill. A public build must follow ADR-013.

The private comparison checks the combination and product hashes, market payload checksums, package versions, Skill files, agent prompt, application inputs and adjacent ranges. Only known domain substitutions are normalized for the lock after validating original bytes. A changed market declaration can invalidate a build even when a component version is unchanged.

## Results

On stock dffdf34b9849, both real directions showed 403 for editor and workspace before activation. History stayed in place. Skill passed. The application passed forward preflight and is deferred in reverse until dependencies are restored. Disabled actions produced no apply call or pending record. Original inventories remained at 1.2.2 and 1.2.3. An application and Skill control using synthetic 1.2.90 completed interruption recovery and rollback, with map, history, access and binding checks. The new fresh-install preview checks four dependencies and inspects the application until binding is possible. This branch was unit tested only in M1.19. Checks are repeated during execution. See [M1.18](../m118/README.md) for the prior actual fresh install.

From chora, run `node --test plugin/*.test.mjs applications/chora/market.test.mjs ../docs/verification/m17/plan.test.mjs` and `npm run architecture:check`. Local result was 47 passing tests and no dependency violations. The full CI pipeline for M1.19 has not run.
