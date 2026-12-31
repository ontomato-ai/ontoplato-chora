# M1.16 公开发布验收

[English](README.md)

2026-12-31T07:46:39.744383+00:00 · [GitHub Pre-release](https://github.com/ontomato-ai/ontoplato-chora/releases/tag/v1.2.2-rc.1)

匿名请求不发送 Cookie 或 Authorization，Git HTTPS 禁用凭据助手、系统及用户配置。仓库 public，默认分支 main。首页、两个分支、标签列表、标签源码页和预发布页均返回 200 并显示未登录界面。GitHub API 确认 prerelease=true、draft=false。

| 引用 | Git HTTPS 和 API 一致 |
| --- | --- |
| main | `85c6b8ec4d384c2c5bc44a83e1e130e396a37f90` |
| develop | `37b171f94daa2744342dcdf1ca1552f5d3b9ba89` |
| v1.2.2-rc.1 | `85c6b8ec4d384c2c5bc44a83e1e130e396a37f90` |

整包首次请求超时，未将不完整结果计为通过。公开下载链接 17 个 HTTP 206 响应按偏移拼接，实际 8423230 字节。附加的 API 下载在分段验证完成后停止。独立下载的 .sha256、GitHub 附件摘要、发布说明和实际计算一致。与 M1.15 的候选包逐字节相同。

`28cfae89070bc4929796120214c1a9109bcff77fc9ad63007c90dba7d1a9a761`

shasum -a 256 -c 验证外层包与 11 项内部文件，unzip -tq 验证 4 个子包，全部通过。该归档仅供离线评估。验收范围不含平台安装、升级、回退或模型调用。

[详细记录](verified.json) · [匿名 Git 引用](public-refs.txt)
