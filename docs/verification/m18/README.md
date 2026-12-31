# M1.8 私有插件交付与商店验收

## 版本与交付物

在 [版本清单](../../../chora/plugin/versions.json) 中管理插件版本和四个依赖版本。应用版本等于插件版本。版本与 npm 工程版本、工作区组件版本各自独立。两个演练版本沿用相同业务代码，升级版调整应用描述、依赖兼容范围、组件版本和 Skill 注释。

| 插件 | 历史组件 | 编辑器 | 工作区 | 完整 Skill |
|---|---|---|---|---|
| 1.0.0 | 1.0.10-m1.1 | 2.18.1-m1.0 | 1.46.238-m1.1 | 1.0.0 |
| 1.0.1 | 1.0.10-m1.2 | 2.18.1-m1.2 | 1.46.238-m1.2 | 1.0.1 |

每个 chora-版本号.zip 包含 plugin.json、agent.md 和 application、history、editor、workspace、spatial 五个原生 ZIP。catalog.json 保存版本链、域、每个产品的市场摘要、文件摘要及外层归档摘要。域绑定固化在包内。本次使用 ontomato-ai 作为本机演练发布者。请勿直接把测试域文件提交至公共市场。

## 在独立检出构建

按仓库首页安装依赖。OP 指向具备 SDK 和依赖的 e4a707320d3a393a2a44bbc13feb3441532edbf7 平台检出。DOMAIN_ID 为目标域，PUBLISHER 为经过确认的发布者，OUT 为新的绝对输出目录。

```sh
cd chora
npm run package
KIT=$(node applications/chora/market.mjs "${DOMAIN_ID:?}")
npm run plugin:pack -- "$KIT" "${OUT:?}" "${PUBLISHER:?}"
npm test
```

新增兼容版时保留旧版本行，追加新行，传入上一次已审核的目录作为第四个参数。已有版本先校验再原样复制，目标目录不可覆盖。独立重新生成 ZIP 可能因时间戳产生不同的字节摘要。若产品内容变化须提升对应版本。对更改端口、应用成员、数据结构、智能体契约的版本需另行评审。

```sh
npm run plugin:pack -- "$KIT" "${NEW_OUT:?}" "$PUBLISHER" "${PREVIOUS_OUT:?}"
```

## 平台通用改动与部署

在**独立测试副本**使用两份分开的补丁。M1.7 修复组件预检，M1.8 只在内置市场面板提供挂载位置并在 Workbench 增加按身份确定业务域的只读下载接口。M1.8 的平台补丁不含插件实现。插件卡片由单独的 Workbench 镜像构建步骤加载。

以下为历史隔离环境记录。平台改动与镜像部署脚本不随 Chora 交付。原版限制见 [兼容性说明](../m113/README.zh-CN.md)。

## 操作与恢复

在“应用广场 → 市场”选择版本并点击安装。新装依次安装三个组件和完整 Skill，创建专属智能体，校验并预载技能，再安装应用。升级先更新兼容应用，回退先恢复依赖。每项按原实例操作，回读版本和摘要，最后检查绑定。切换版本无需重新创建智能体。

操作期间不要切换账号或关闭页面。失败后先核对商店实际库存。同浏览器同账号同域保留操作记录时，可在原卡片重新检查并继续。版本、归属或文件摘要不符时停止。不要用清空浏览器存储或卸载产品的方式处理冲突。见 [ADR-006](../../adr/ADR-006-按域交付与商店版本管理.md)。

## 2026-12-31 本地验收

证据在未纳入 Git 的 dist/m15/m18，实际交付文件位于 dist/releases/m18。验收使用隔离测试域 shop，勿对正式域运行验收脚本。

- 执行 m15/local.mjs 的 domain('shop',true) 建立隔离域。按域构建后把 KIT 路径（无换行）保存至 dist/m15/m18/kit，把该域的 catalog.json 及两个 ZIP 放入 dist/m15/m18/packages 并按上述步骤部署。用 m15/sample.mjs shop 建立两个模拟监测站。
- 在 docs/verification 下运行 node m18/ui.mjs install。该脚本使用本机 Chrome 登录，打开应用广场的市场页，选择 1.0.0 并点击一次，刷新后再次检查。脚本只通过页面操作市场，监听响应记录状态码，禁止外部浏览器请求。
- 使用带官方 tsx 加载器的 node 运行 m18/verify.mjs prepare，核对绑定并记录实际 ID。再运行 node m15/map.mjs shop 创建、编辑并发布地图，回读草稿修订 2、发布修订 1。仅首次准备时执行制图。用 m18/verify.mjs install 保存业务快照。
- 依次运行 node m18/ui.mjs upgrade、m18/verify.mjs upgrade、node m18/ui.mjs rollback、m18/verify.mjs rollback。所有 verify 命令均使用 node --import "$OP/packages/contracts/node_modules/tsx/dist/loader.mjs"。install.log、upgrade.log、rollback.log 各记录五个成功的 apply。check-install.log、check-upgrade.log、check-rollback.log 记录与基线的比较结果。检查了安装实例、对象归属、输入、市场授权、应用入口、完整智能体定义、Skill 文件、地图和修订。shop 未创建模型会话，未覆盖带内容的历史会话，相关双域验证见 M1.7。
- node m18/isolation.mjs 验证目标域有权读取私有目录、其他域无对应目录（404）、普通成员拒绝（403）、非法文件名拒绝（400）。不通过增加权限处理拒绝。
- npm run package、npm test 通过，340 + 882 项，架构检查 538 个模块。平台相关 Vitest 9 项，分层检查 5 项，修改的服务路由 ESLint 及 Workbench tsc --noEmit 通过。未跑平台全量测试。旧目录保留构建与原归档逐字节一致，从同一 KIT 独立重建的两个版本共十个市场内容摘要一致。
- 未接入公共来源，浏览器保留公共来源连接失败提示。未验证公网分发、发布者签名、破坏性迁移、断电恢复、跨设备续做或多人并发写入。未调用模型。
- 最终镜像 chora15/fe:m18-final 增加原绑定前置检查、目录缺失时隐藏卡片和续做摘要核对。浏览器脚本与构建输出逐字节核对，重复完成升级和回退，见 final-upgrade.log、final-rollback.log、final-check-upgrade.log、final-check-rollback.log 与 isofinal.log。回退后 m15/ui.mjs shop live 打开原发布地图，刷新偏好文件返回 404，地图正常加载。m15/isolation.mjs 复核原有两域双向隔离。首次全新安装在本阶段第一版镜像完成，最终镜像复用已装实例。
