# M1.6 本地安装和原位升级

## 单命令安装

沿用 [M1.5 独立测试平台](../m15/README.md)，仅连接本机 127.0.0.1 的 19315 端口。要求已经按仓库首页安装两套 npm 依赖，独立平台服务运行，OP 指向准备好依赖的官方检出 e4a707320d3a393a2a44bbc13feb3441532edbf7。本机也可使用 dist/m15/host.path 登记的检出路径。该路径若因临时目录清理而失效，请重新设置 OP。无需设置真实模型。

在仓库根目录执行以下命令。fresh 为专用试装域，首次运行会创建，后续复用。第二条命令通过独立 Chrome 窗口打开首页。

```sh
cd chora
npm run market:local -- install fresh
node ../docs/verification/m15/ui.mjs fresh home --open
```

local.mjs 校验官方检出并持有本机域锁。首次构建后调用 m15/install.mjs，按目标域生成交付目录，安装三个组件和完整 Skill，创建智能体并预载，使用真实依赖记录导出及安装应用，最后回读绑定。已装依赖须同域、同版本、同摘要。已有应用要求本地智能体记录与市场输入匹配，复跑不重置智能体。新装失败后先检查最后一次成功的步骤，保留 dist/m15 和 dist/market 可继续。请勿删除交付目录强制重建。

## 预检与验收

以下命令仅用于本机合成数据。probe 仅检查，不提交变更，存在被拒组件时返回非零。verify 进行真实升级、核对和回退。trial 是独立试验域，east 和 west 沿用 M1.5 数据。east 验收使用专用普通成员，确认原本没有地图授权后临时加权，测试完成撤销本次授权。勿将验收脚本用于业务账号。

```sh
npm run market:local -- probe trial
npm run market:local -- verify trial application
npm run market:local -- verify east application
npm run market:local -- verify east skill
npm run market:local -- verify west skill
```

测试包由 releases.mjs 生成。应用从 0.0.1 到 0.0.2 变更中文描述，Skill 从 0.0.2 到 0.0.3 在 SKILL.md 增加本地注释。版本号仅用于试验，不代表正式发布版本。保留三个组件包和原始映射。未调用模型，未更改提示词或制图算法。

## 指定本地包

在本机的已装试验域使用与 M1.5 相同的私有市场坐标。APP_ZIP 和 SKILL_ZIP 指向可信的商店 ZIP。Skill 商店包旁须放置同域构建生成的 binding.json。不能使用原始组件 ZIP、通用技能包或其他域产物。

```sh
npm run market:local -- upgrade trial application "$APP_ZIP"
npm run market:local -- rollback trial application
npm run market:local -- upgrade trial skill "$SKILL_ZIP"
npm run market:local -- rollback trial skill
```

- 只允许三段数字版本向前升级。校验新旧包类型、市场 ID、输入输出和文件集合，应用还核对面板、投影、入口及域依赖，Skill 核对文件摘要及回调。仅允许单一无冲突的市场计划。预检后再次核对实例状态。
- 保留原始 ZIP 与目标 ZIP，按市场内容摘要定位。在交付目录保存 application-before.json 或 skill-before.json。回退前核对域、原实例、当前版本与摘要、旧包文件哈希。只回退最近一次向前升级，不恢复整个数据库。不同账号的远端并发修改不能靠本机锁排除。
- 操作前后对比市场实例和对象 ID、输入及授权、智能体配置、应用入口、当前账号可见的域查看器地图和当前智能体会话。按页读取，核对地图配置、数据绑定、所有者、修订、会话消息和最新运行附件元数据。东域专门的 verify 还核对成员权限和实际查看分析能力。留存摘要，不把业务内容写到回执。
- 写入超时或回读失败时停止。若只留下 .pending，先回读市场当前版本、实例和摘要，与待确认记录对比，不能直接重复操作。若新版本已生效但后置检查失败，检查旧包和回执后再显式回退。未实现跨包原子回滚或并发业务数据恢复。

## 本地证据

2026-12-31 的日志和截图位于未提交的 dist/m15。f16 和 fi16 记录全新安装与再运行，fresh-home.png 为首页。ca16、up16、back16、last16 记录试验域的应用升级回退。ea16、es16 记录东域带成员权限的应用与 Skill 变更，cs16 记录西域 Skill 变更。i16 记录双向隔离。er16、wr16 和两域 replay 截图记录旧会话文件与页面回放。regression16 为工程回归。

已覆盖这些隔离域中的合成样本。未覆盖真实生产数据、其他用户私有会话、全部历史附件内容、破坏性协议变化、模型调用、商店页面按钮或生产安装。新装命令依赖已部署的测试平台与官方导出模块。

## 组件边界

见 [ADR-004](../../adr/ADR-004-原位升级与回退.md)。组件升级预检的实例身份与正式写入路径不一致。建议由平台在受信任的市场预检路径查明当前安装实例，并核对域、包名、归属后传递给成员编辑校验，保留普通编辑和其他实例的拒绝行为。该建议尚未改动平台源码。

allprobe16 中 chora-history、chora-workspace、chora-editor 三项逐一返回 HTTP 403 OBJECT_FORBIDDEN，应用与 Skill 的预检通过。end16 复查了东域普通成员对象与数据权限，finalinstall16 复查了已安装实例。M1.6 仅改动插件仓库。本轮 npm test 通过 340 + 875 项，架构检查 537 个模块无违规。
