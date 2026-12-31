# Chora administrator installer for stock OntoPlato

[简体中文](README.zh-CN.md) · [Platform findings](platform.md)

The standalone Chrome window uses the original market APIs. It does not add a button to the host store. Use a trusted, writable, domain-specific directory containing catalog.json and its private bundles. The public offline ZIP cannot supply the application or full Skill. Preserve previous reviewed archives when extending the catalogue as described in [M1.8](../m18/README.md).

From the repository root, install the locked Chora dependencies as documented in the root README and use an installed Google Chrome. Set the site origin, account, domain ID and directory. Enter the password at the terminal prompt only.

```sh
cd chora
node plugin/installer.mjs "${ORIGIN:?}" "${LOGIN:?}" "${DOMAIN_ID:?}" "${CATALOG_DIR:?}"
```

Check the displayed domain, identity and version before choosing an action. Installation creates a private agent. Upgrade and rollback reuse existing instances. Only adjacent versions are offered after installation. If a preflight fails, inspect the current inventory and reopen the installer. For interrupted writes, use the same login, site, domain and directory. Keep .chora-state private. Do not delete a journal to force a different operation. Verify that no process is active and review market state before handling a stale change.lock or temporary file. Different machines and directories do not share the lock.

On unmodified ARM64 development build dffdf34b9849, two empty domains accepted all five products. With the three component packages unchanged, the application and Skill upgraded in place from 1.2.2 to a local test build and returned to 1.2.2. We also stopped between writes, resumed and checked data and permissions. The test build changed release metadata and Skill annotations, without a feature migration. No model inference was used. All three component upgrade preflights returned HTTP 403. Keep existing installations in place when a release needs a component change.
