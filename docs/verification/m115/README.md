# Chora 1.2.2-rc.1 verification

[简体中文](README.zh-CN.md) · [Source](https://github.com/ontomato-ai/ontoplato-chora/tree/85c6b8e) · [CI #14](https://github.com/ontomato-ai/ontoplato-chora/actions/runs/52922431771)

The public candidate is an **offline evaluation kit**. Its release manifest sets `marketInstallable` to false. The separate installation test used a fresh domain on unmodified OntoPlato 5.1.0 development build `dffdf34b9849` (ARM64). No model inference was involved.

## Package provenance

The inner ZIP from the previous build matched the digest in CI #14, `28cfae89070bc4929796120214c1a9109bcff77fc9ad63007c90dba7d1a9a761`. The candidate checker and all 11 member checks passed. The three component archives were used byte for byte. The first local build differed in two generated Skill files, `render.py` and `official-assets.gz.b64`. Using those two verified CI files reproduced the ZIP. This is not an independent clean-room build. Source reads for changed files were pinned to the reviewed commit without switching the shared checkout.

## Results

| Check | Observed result |
| --- | --- |
| Native market APIs | Empty inventory, then inspect, preflight, apply and checksum readback for history 1.0.11, workspace 1.46.250, editor 2.18.3, spatial Skill 1.2.2 and application 1.2.2 |
| Agent | The private build added tile support and a callback manifest, specialized the guide and CLI, checked eight file hashes and reached ready |
| Maps | Two synthetic rows, new draft, edit, reopen and publish. Browser save persisted draft v3 after reload. The live map remained v1. The edit history dialog showed two entries |
| Session | A local scripted responder invoked the installed tile tool. Four messages, a successful tool result and a map artifact were read back. Opening the history card rendered the interactive map |
| Authorization | Missing field permissions blocked access. With field permissions, a viewer read both rows and saw read-only controls. Analysis access was granted separately. Revocation denied the projection. A second domain remained denied |
| Removal preflight | No application issues. All three components returned 403 OBJECT_FORBIDDEN. The Skill reported OBJECT_IN_USE. No removal applied |

The test used market APIs, not a one-click store installation. The browser blocked external network access. Optional refresh, command and image files returned 404 on first reads. Online basemaps, autonomous planning, release builds, upgrade, rollback and full reinstallation remain unverified for this candidate. Keep existing installations in place.
