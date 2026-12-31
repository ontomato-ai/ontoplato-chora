# M1.5 本地商店和地图验收

2026-12-31 使用独立 Colima 配置 chora-m15、Compose 项目 chora15 和本机回环地址 http://127.0.0.1:19315 。PostgreSQL 只映射到 127.0.0.1 的 19432 端口。部署副本、环境文件、安装路径和截图在未纳入版本控制的 dist/m15，域包在 dist/market。勿将这些目录上传或作为公开发行包。原项目与线上环境不参与。

## 复查当前实例

在插件仓库根目录运行。已安装 Chrome，依赖按首页安装。最后一条打开独立浏览器窗口，自动登录东域测试账号并回放，关窗退出。将 east 换为 west 可查看另一域，replay 换为 live 可查看正式地图。登录信息由 local.mjs 从本地受限配置派生，不需要输出密码。浏览器测试阻断外站请求。

```sh
docker --context colima-chora-m15 compose --project-directory dist/m15/deploy ps
node docs/verification/m15/isolation.mjs
node docs/verification/m15/replay.mjs east
node docs/verification/m15/ui.mjs east replay --open
```

停止时在此专用配置执行以下命令，保留数据。重新启动时先启动同一 Colima 配置，再用同一 Compose 目录执行 start 及单独启动 chora15-driver。保留 dist/m15、dist/market 与对应虚拟机磁盘。

```sh
docker --context colima-chora-m15 stop chora15-driver
docker --context colima-chora-m15 compose --project-directory dist/m15/deploy stop
colima stop chora-m15
```

## 环境与调用边界

使用独立 OntoPlato develop 检出 e4a707320d3a 和官方 dev 镜像，构建标识 5.1.0-dev-ci52722107227.1-ge4a707320d3a。使用官方 deploy 副本生成独立 .env 并运行 prepare-env.py。虚拟机为 ARM64，数据库使用原生 pgvector/pgvector:pg18。其余应用按 amd64 运行。QEMU 下原镜像的 nsjail 无法创建隔离进程。本地运行时派生镜像 chora15/runtime:native 仅替换官方 ARM64 静态 nsjail 并重算二进制摘要。来源为官方 gd6aad9dd7351 构建，已比对 sandbox-sources.lock 一致。未改平台源码。prepare-env.py --sandbox-preflight 已检查身份、挂载、网络隔离、私有通道和销毁，详见本地 sandbox2.log。此结果不代表官方未改镜像在 ARM64 可直接运行。

driver.mjs 在 Compose 内网 chora15-driver:8191 提供固定协议响应，没有外部模型、推理和工具结果模拟。仅匹配 M15验收，固定请求 bash 调用安装后的 tiles.cjs design，检查 ExploreReady。其余对话不提供真实智能回答。replay.mjs send 在新测试域登记该本地连接，向专用会话追加一轮。勿在业务环境运行。测试页面的用量显示不代表实际模型消耗。

## 重跑顺序

以下步骤会写入本地测试域。仅供已按上述条件准备好平台、运行时与 driver 的独立环境使用。OP 指向按 [M1](../m1/README.md) 准备好的官方检出。先在 chora 下执行 npm run package，再回仓库根目录。install 使用缓存路径，重复执行检查原包摘要和已安装实例，不会自动重打同版本包。重新验证新构建需独立的新环境及对应交付目录。

```sh
export OP
L="$OP/packages/contracts/node_modules/tsx/dist/loader.mjs"
D=docs/verification/m15
for side in east west; do
  node --import "$L" "$D/install.mjs" "$side" || exit 1
  node "$D/sample.mjs" "$side" || exit 1
  node "$D/map.mjs" "$side" || exit 1
  node "$D/replay.mjs" "$side" send || exit 1
  node "$D/ui.mjs" "$side" replay || exit 1
done
node "$D/isolation.mjs"
node "$D/access.mjs" --ui
node "$D/ui.mjs" east edit
```

## 结果与证据

| 环节 | 本次实际结果 |
| --- | --- |
| 商店 | 本地私有 ZIP 依次执行 inspect、preflight、apply、installations。B east 和 B west 各安装三个组件包、一个 Skill、一个应用。使用真实依赖回执导出，应用安装前预载，八个文件逐一核对 SHA-256。复跑两域均 ready 且 changed 为 false。见 install.mjs、ie、iw。 |
| 数据与工具 | sample.mjs 创建独立数据库及 m15site 本体。east 为 E1 至 E3，west 为 W1 和 W2。两会话各四条消息，工具成功且各有一个 chora-explore JSON。见 re、rw。浏览器重新进入会话并展开交互地图，见 east-replay.png、west-replay.png。 |
| 编辑与发布 | map.mjs 两域分别制图、保存、重新打开、发布并回读草稿 v2 和正式 v1。Chrome 东域连续操作后草稿 v5，刷新保留新标题，正式 v1 标题未变。见 me、mw、ue3、east-edit.png。 |
| 权限 | isolation.mjs 双向核对他域会话、正式投影被拒及错域绑定阻断。access.mjs 使用东域普通成员，无权、只有地图缺字段权限时都不可读，补充字段策略后仅查看并读取 E1 至 E3，再授权分析，最后撤权并解绑测试字段策略。西域在授权前后均不可读东域地图。见 ac3、iso、east-live-member.png。 |
| 回归 | npm run package 和 npm test 通过，340 + 870 项，均无跳过或失败。depcruise 检查 537 个模块。官方重定位探针和东域市场规划成功，见 tests.log、probe.log、trial.log。 |

## 未覆盖及异常

- 最初一对试装域仅安装依赖。尝试升级 chora-history 时预检返回 403 OBJECT_FORBIDDEN，具体对象权限待核对。保留原试装状态，使用全新 B 域完成安装。未验证升级回退。
- 浏览器并发加载时遇到一次历史校验暂不可用。单独重新进入并点击地图卡片后两域均可回放，瞬时失败原因待查。首次访问未生成的缩略图、轮次和刷新设置出现 404。
- 覆盖同域授权及双向域隔离。没有将东域私有地图直接授权给西域身份。未验证商店界面点击、真实模型选工具、在线底图、定时任务、原生仪表盘、生产旧数据迁移或全部历史版本等价性。
