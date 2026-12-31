# M1.12 · Local retention verification

**English** · [简体中文](README.zh-CN.md)

On 2026-12-31, the local Chora 1.2.1 candidate completed a five-product uninstall and reinstall in the isolated `vault` domain. The marketplace showed zero installations between removal and recovery. All five installation IDs changed. The original agent and session remained in place.

| Verified | Result |
| --- | --- |
| Initial installation | One marketplace click, five successful apply requests and a reload |
| Map data | The private draft and published map were restored under their original logical IDs and checked against their saved configurations |
| Edit history | One journal entry was restored and opened in the browser. The platform reset the draft revision from 3 to 1 |
| Permissions | The viewer regained 8 grants and the analyst 10. Both could read two authorized rows. Neither could read the private draft. A separate domain was denied access |
| Agent and history | The agent definition matched the original after rebinding. Skill preload, session contents, tool output and browser replay passed |

**Limitations.** The first installation used the marketplace UI. Removal and recovery used the native market APIs through a local test runner. It temporarily removes backed-up projections and re-creates them. It does not offer a general-purpose uninstall button, a complete backup of every user's files or an atomic rollback. The test used a fixed tool driver without model inference. External basemaps and production systems were excluded.

The test used the existing [component ownership fix](../m111/README.md) in temporary host images. A host without that support can deny removal. The runner now probes all five owners before any deletion and repeats preflight before each removal. A preflight failure must stop the operation.

See the [Chinese runbook](README.zh-CN.md) and [decision record](../../adr/ADR-010-五产品保留数据重装.md). The private snapshots and packages are excluded from Git.

After the test, the previous host images and Compose configuration were restored. Data and access checks passed again. A read-only removal probe on those images returned HTTP 403 for a managed component. Full removal therefore remains host-dependent.
