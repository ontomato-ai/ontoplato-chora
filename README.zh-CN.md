# 地理 Chora · OntoPlato 插件

[English](README.md) · **简体中文**

**[完整安装包与一键升级](chora/scene-service/README.md)**　开发者打包见 [ADR-043](docs/adr/ADR-043-按域安装场景服务与工作台.md)。

**[1.2.25-rc.1 离线候选及安装指南](docs/release/README.zh-CN.md)** · [更新记录](docs/release/CHANGELOG.zh-CN.md)

候选包用于离线评估。原版 ARM64 开发构建上通过五项新装和受控应用重装的是 [1.2.1](docs/verification/m113/README.zh-CN.md)。1.2.2 尚未完成平台实装验证。现有部署请保持原状，组件预检仍可能阻止升级和完整卸载。

[1.2.6 新域验收](docs/verification/conversation-globe/README.md)已完成五项安装和普通成员已发布地图回读。新域模型调用返回 `MODEL_NOT_CONFIGURED`，会话生成尚待验证。

离线 ZIP 和 SHA-256 文件位于 `dist/m114/offline/`。请勿把外层 ZIP 直接上传到原生市场。完整应用需要按域私有交付。

## 数据保留

[应用重装验证](docs/verification/m111/README.md) 发现应用 ID 会变化，编辑日志和部分共享授权需要单独恢复。[五产品保留数据重装](docs/verification/m112/README.zh-CN.md) 已在带通用预检修复的隔离环境验证。当前为本地候选，恢复工具只适用于专用测试域。重建投影后草稿修订号重新计数。请勿使用卸载重装代替正常升级。

## 本地构建

从仓库根目录开始。验证环境使用 Node 26.12.1、npm、Python 3、zip 和 unzip。安装依赖需要访问 npm 或已缓存的依赖。构建时请保持 `CHORA_MAP_PROJECT` 未设置。

```sh
cd chora
npm ci --ignore-scripts
npm ci --prefix widgets --legacy-peer-deps --ignore-scripts
npm run package
npm test
npm run release:offline
node plugin/check-release.mjs
```

产物位于仓库根目录的 `dist/m1/`。三个组件包分别是 `chora-history.zip`、`chora-workspace.zip` 和 `chora-editor.zip`。同目录的通用 `chora-spatial.zip` 包含六个文件，供基础分析和离线验证使用。应用样例使用合成身份，仅用于测试。

## 私有插件交付

[会话地图、三维展示和普通成员授权核验](docs/verification/conversation-globe/README.md)适用于当前源码构建，包含旧版升级和恢复检查。

[商店安装与版本管理](docs/verification/m18/README.md) 将应用、三个组件和完整 Skill 作为一个 Chora 插件交付。每个版本对应一个按域生成的 ZIP，用户在“应用广场 → 市场”选择版本。新装自动创建并预载专属智能体，升级和回退保留原实例。部署需要独立的市场扩展和组件预检补丁。外层 ZIP 请通过扩展目录加载，原生文件入口只接受单项市场包。

## 本机隔离环境单命令安装

使用[已部署的本地测试平台和官方导出模块](docs/verification/m16/README.md)，在 `chora/` 下执行 `npm run market:local -- install fresh`。首次会创建独立测试域并安装，重复执行复核已有实例。该命令只支持本机测试环境。

## 为目标域构建完整 Skill

在完成上述构建后，仍在 `chora/` 下运行以下命令。将 `DOMAIN_ID` 设为实际业务域 ID。

```sh
npm run market -- "$DOMAIN_ID"
```

命令输出独立目录，其中包含三个组件包、含 `tiles.cjs` 和 `ontoplato.json` 的八文件 Skill、应用源码和摘要清单。每个业务域需单独构建，禁止将另一域的成品直接安装。构建和测试均不会连接业务站点。

[交付、绑定及验证步骤](docs/verification/m14/README.md) · [迁移核对记录](docs/verification/m1/README.md) · [设计决策](docs/adr/ADR-002-目标域交付.md)
