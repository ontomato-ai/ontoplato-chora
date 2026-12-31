# Chora 1.2.2-rc.1 public release verification

[简体中文](README.zh-CN.md) · [Pre-release](https://github.com/ontomato-ai/ontoplato-chora/releases/tag/v1.2.2-rc.1)

At the time of verification, anonymous HTTPS requests returned HTTP 200 for the public repository, both branches, the tag list, the tagged source and the release. GitHub reported a published pre-release. Anonymous Git and API reads agreed on main and the peeled tag at `85c6b8e`, and develop at `37b171f` before this report.

The initial full download timed out. Reassembling 17 HTTP 206 responses by offset yielded 8,423,230 bytes identical to the M1.15 candidate. The downloaded checksum file, release notes, API digest and local SHA-256 agreed.

`28cfae89070bc4929796120214c1a9109bcff77fc9ad63007c90dba7d1a9a761`

All 11 member checksums and four nested ZIP integrity tests passed. This check covers offline distribution only. It did not test installation, upgrades, rollback or model inference.

[Verification data](verified.json) · [Anonymous Git references](public-refs.txt)
