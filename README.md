# Chora Geography for OntoPlato

**English** · [简体中文](README.zh-CN.md)

Chora brings geographic questions, spatial analysis, map editing and session replay into the OntoPlato workspace. A single domain-specific plugin bundle contains the application, workspace, history reader, map editor and spatial analysis Skill.

**[Full installation and upgrade](chora/scene-service/README.md)** · [Build instructions](docs/adr/ADR-043-按域安装场景服务与工作台.md)

**[1.2.11-rc.1 offline candidate and installation guide](docs/release/README.md)** · [Changelog](docs/release/CHANGELOG.md)

This candidate is for offline evaluation. [1.2.1](docs/verification/m113/README.md) passed fresh installation and controlled application reinstalls on one unmodified ARM64 development build. Live installation of 1.2.2 is pending. Keep existing installations in place. Component preflights can block upgrades and full removal.

[1.2.6 fresh installation](docs/verification/conversation-globe/README.md) passed on one stock ARM64 development build. Members could reopen a published map. New conversation generation remains unverified because the runtime returned `MODEL_NOT_CONFIGURED`.

Find the offline ZIP and SHA-256 file under `dist/m114/offline/`. Do not upload the outer ZIP to the native marketplace. The full application requires a private bundle for the target domain.

## Build and test

Start at the repository root with Node.js 26.12.1 (the tested version), npm, Python 3, zip and unzip. Allow npm to download locked dependencies or use a populated cache. Leave `CHORA_MAP_PROJECT` unset.

```sh
cd chora
npm ci --ignore-scripts
npm ci --prefix widgets --legacy-peer-deps --ignore-scripts
npm run package
npm test
npm run release:offline
node plugin/check-release.mjs
```

The build writes `chora-history.zip`, `chora-workspace.zip`, `chora-editor.zip` and the six-file generic `chora-spatial.zip` to `dist/m1/` at the repository root. The sample application contains synthetic identities for offline checks.

## Build for a target domain

In `chora/`, set `DOMAIN_ID` to the target business domain ID and run

```sh
npm run market -- "$DOMAIN_ID"
```

The resulting directory contains three component packages, an eight-file Skill including `tiles.cjs` and `ontoplato.json`, application sources and checksums. Build separately for each domain. Keep domain-specific bundles private. The offline build and tests do not need a live business site.

## Private marketplace delivery

The [marketplace extension](docs/verification/m18/README.md) reads a private version catalog. Select a version in the application marketplace. A new installation creates a dedicated agent and preloads the Skill. Upgrades and rollbacks retain the existing instances. The native single-package uploader cannot install the outer ZIP.

The [1.1.0 delivery guide](docs/verification/m19/README.md) covers the `ontomato-ai` publisher and recovery receipts. Protect receipts as internal data. For local integration tests only, run `npm run market:local -- install fresh` in `chora/` after preparing the [isolated test host](docs/verification/m16/README.md). A repeat run verifies the existing installation.

## Data retention

An application reinstall changes the application ID. Edit history and some grants need explicit recovery. The local recovery runner restored the test map and its history, but the platform restarted the draft revision counter. Do not use native removal as an upgrade procedure. See [local lifecycle verification](docs/verification/m112/README.md) for the tested scope and limitations.

## Engineering notes

Historical engineering records include experiments with host modifications. Those patches and deployment scripts are excluded from this distribution. See [migration](docs/verification/m1/README.md), [domain binding](docs/verification/m14/README.md), [tool execution](docs/verification/m15/README.md), [component upgrades](docs/verification/m17/README.md), [multi-user checks](docs/verification/m110/README.md), [application reinstall](docs/verification/m111/README.md) and [delivery design](docs/adr/ADR-002-目标域交付.md).
