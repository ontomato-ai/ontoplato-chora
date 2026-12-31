# Stock installer verification for 1.2.2 and 1.2.3

[中文](README.zh-CN.md) · [Installer](../m117/README.md) · [Decision](../../adr/ADR-022-原版安装器数据保护.md)

**Blocked in both directions on stock OntoPlato 5.1.0 development build dffdf34b9849 (ARM64).** The independent Chrome installer installed 1.2.3 in an empty domain. In separate populated domains, upgrade stopped at editor preflight and rollback stopped at workspace preflight. Both issued zero apply requests. Independent preflights for each changed component in each direction returned HTTP 403 OBJECT_FORBIDDEN. See [platform evidence](../m117/platform.md). No platform patch, uninstall or model call was used.

## Reproduce the comparison

Use trusted private deliveries for one domain with both versions in catalog.json. From the repository root run the following command after installing Chora dependencies.

```sh
node docs/verification/m118/compare.mjs "${CATALOG_DIR:?}"
```

The script checks outer and inner ZIP hashes, manifest identities and dependency ranges. It counts changed members excluding the market manifest. The following prefixes identify the selected market checksums.

| Product | 1.2.2 | 1.2.3 | Changed files |
| --- | --- | --- | --- |
| Application | 1.2.2 | 1.2.3 | 5 |
| History | 1.0.11 / 40205f5ad2c7 | 1.0.11 / 40205f5ad2c7 | 0 |
| Editor | 2.18.3 / 013f386f94ad | 2.18.4 / 7a4dd4dc87bd | 2 |
| Workspace | 1.46.250 / 2e23928241db | 1.46.251 / fa88fcabf0ce | 2 |
| Spatial Skill | 1.2.2 | 1.2.3 | 6 forward, 5 reverse |

The two changed components each differ in package.json and dist/editor.mjs. The newer application accepts both adjacent dependency sets. Local builds sharing a version had differing checksums. The 1.2.3 sample is a development build. The test used existing kit payloads, rebinding domain references in application source and Skill scripts for private export with plugin/package.mjs and a version list ending at each target. No component was relabeled. The forward domain retained its installed 1.2.2 package. The reverse domain used the RC kit for the older target. The Skill catalog.json differs only in the forward comparison. Pin complete private catalogs before repeating these results.

## Data protection

Prepare a draft and live map, edit and save in the UI, grant a test member access and capture the installation inventory. Run the installer separately from each starting version. Compare inventory, agent, projections, edit files, visible sessions and permissions after refusal. Verify member reads, cross-domain denial and revocation. The upgrade domain had 3 projections, 1 edit file, 1 session, 2 sharing policies and 1 direct member. The rollback domain had 2 projections, 1 edit file, 0 sessions, 1 policy and 1 direct member. All compared values were stable. An application and Skill only control (synthetic 1.2.90) completed upgrade, interruption recovery and rollback with view and analysis access tested separately.

The native installer compares digests before and after each apply, on exit and on resume. It covers readable Chora projections under the two market components, draft edit files, visible agent sessions and messages, app-marked policies, grants, direct role members and their effective rights. It checks instance IDs, agent settings and binding. Missing history or an unreadable directory blocks switching. Keep the private operation record after interruption. Old pending switches without a baseline require manual review. These checks cannot cover invisible user data, attachment bytes, all indirect grants or concurrent changes between reads and writes. They detect drift and stop further writes. They do not restore data. Retest both actual directions on a stock build that authorizes managed component preflight before claiming upgrade support.
