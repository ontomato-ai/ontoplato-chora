# Chora Geography 1.2.1 · Offline candidate 1

**English** · [简体中文](README.zh-CN.md)

This candidate is for local evaluation. **Do not upload the outer ZIP to the native marketplace.** A stable release for existing installations is on hold.

## Package contents

The offline kit includes the history reader 1.0.10, workspace 1.46.249, editor 2.18.3 and the generic six-file spatial Skill. It contains no application or tenant registration. Keep the license and component notices with the files. From the download directory, verify and extract into an empty location.

```sh
shasum -a 256 -c chora-1.2.1-offline-rc.1.zip.sha256
unzip chora-1.2.1-offline-rc.1.zip -d chora-offline
cd chora-offline
shasum -a 256 -c SHA256SUMS
```

For a new isolated domain, an administrator must build a separate private bundle from the [source repository](https://github.com/ontomato-ai/ontoplato-chora). Keep its catalog, archives and backups private. Install the native Skill and three components, preload the eight-file Skill on the domain agent, then install the application with that agent and verify its binding. The generic Skill cannot replace the domain Skill. The one-click catalog requires host extensions.

## Compatibility and recovery

Local tests used unmodified OntoPlato 5.1.0 development images at dffdf34b9849 on ARM64. The declared ~5.1.0 range does not certify every build. No model was called.

| Operation | Observed result |
| --- | --- |
| Fresh 1.2.1 | Five native products installed. Two maps created, published and edited in the browser. |
| 1.2.0 to 1.2.1 | Workspace and editor upgrade preflights returned 403. History was unchanged. Application and Skill passed preflight. Inventory stayed unchanged. |
| Remove all five | All three component preflights returned 403. The Skill was in use. No full removal attempted. |
| Application only | Two reinstalls preserved the four dependencies, map revisions and agent. The test runner restored edit journals and remapped one viewer’s grants. A new empty session survived the second cycle. |

Stop on any blocked preflight. Keep the original archives and installation. Never use uninstall as an upgrade or rollback. Native removal alone retained only three of eight viewer grants. The controlled recovery test used two known map IDs and private snapshots. It did not establish organization-wide recovery, recovery of populated sessions on this build, or atomic recovery after arbitrary interruptions.
