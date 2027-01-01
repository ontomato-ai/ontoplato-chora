# Chora Geography 1.2.12-rc.1

**English** · [简体中文](README.zh-CN.md) · [Changes](CHANGELOG.md)

Use this candidate for offline evaluation. **Do not upload the outer ZIP to the native marketplace or replace a working installation.** No model or live site is required to verify the download.

## Verify the download

Keep the checksum file beside the ZIP and extract into a new directory. Compare the digest with the build log from the same commit.

```sh
shasum -a 256 -c chora-1.2.12-offline-rc.1.zip.sha256
unzip chora-1.2.12-offline-rc.1.zip -d chora-offline
cd chora-offline
shasum -a 256 -c SHA256SUMS
```

The kit contains the history reader 1.0.14, workspace 1.46.254, editor 2.18.5 and six-file generic spatial Skill. Keep the license and notices. The application and domain registration are excluded.

## Install in a new test domain

An administrator needs the [source repository](https://github.com/ontomato-ai/ontoplato-chora), a prepared host export toolchain and a dedicated domain. Follow the repository build instructions, then run `npm run market -- "$DOMAIN_ID"` in `chora/`. Use the output path as KIT. Run `npm run plugin:pack -- "$KIT" "$OUT" ontomato-ai` with OP pointing at the prepared host and its TypeScript loader enabled. Use a new output directory. Keep the catalog and archives private.

Install the individual native products from the private archive. Install the domain Skill and three components, preload the eight-file Skill on a dedicated domain agent, then select that agent when installing the application. Verify five installations, agent binding and access before using any data. One-click delivery needs a host extension.

## Compatibility

| Scenario | Evidence |
| --- | --- |
| 1.2.12-rc.1 | Offline candidate. Live lifecycle certification is pending. |
| 1.2.1 on unmodified OntoPlato 5.1.0 development build dffdf34b9849, ARM64 | Fresh install, two maps, browser edits and two controlled application reinstalls passed. The recovery runner remapped one viewer’s grants. |
| 1.2.0 → 1.2.1 | Workspace and editor upgrade preflights returned 403. No upgrade was applied. |
| Full removal of 1.2.1 | Three component preflights returned 403. The Skill remained in use. |

Stop on blocked preflight. Preserve the installation, original archives, maps, journals, grants and agent bindings. Never uninstall to upgrade or roll back. The historical recovery run covered an empty session and two known maps. Native recovery of populated sessions and organization-wide grants remains unverified.
