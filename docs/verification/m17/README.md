# M1.7 五产品联合升级与回退

## 环境

沿用 [M1.6](../m16/README.md) 已安装的本机专用域和交付目录。仅接入 127.0.0.1 的 19315 端口，不调用模型。平台检出固定为 e4a707320d3a393a2a44bbc13feb3441532edbf7，测试基镜像版本为 5.1.0-dev-ci52722107227.1-ge4a707320d3a。仅在独立副本应用补丁。

以下为历史隔离环境记录。平台改动与镜像部署脚本不随 Chora 交付。原版限制见 [兼容性说明](../m113/README.zh-CN.md)。

## 操作

在插件仓库根目录执行。东域周期会使用 M1.5 的专用测试成员和字段策略，先确认无原地图授权，结束撤销临时授权。西域演示分步回退。不要在周期内修改数据或移除 dist/m15。

```sh
cd chora
npm run market:local -- probe trial
npm run market:local -- joint east cycle
npm run market:local -- joint west upgrade
node ../docs/verification/m15/ui.mjs west replay
npm run market:local -- joint west rollback
node ../docs/verification/m15/isolation.mjs
node ../docs/verification/m15/replay.mjs east
node ../docs/verification/m15/replay.mjs west
```

| 本地产品 | 原版及回退目标 | 升级版 |
| --- | --- | --- |
| chora 应用 | 0.0.1 | 0.0.3 |
| chora-history | 1.0.10-m1.1 | 1.0.10-m1.2 |
| chora-editor | 2.18.1-m1.0 | 2.18.1-m1.2 |
| chora-workspace | 1.46.238-m1.1 | 1.46.238-m1.2 |
| chora-spatial | 0.0.2 | 0.0.3 |

应用修改描述和依赖范围，组件仅改版本，Skill 使用测试注释。上述私有坐标只用于兼容升级演练。未验证破坏性版本迁移、商店页面按钮、其他用户私有数据、所有附件正文、生产环境或模型效果。

## 校验与故障处理

[ADR-005](../../adr/ADR-005-托管组件预检与联合回退.md) 说明预检身份和顺序。joint.mjs 对升级进行整组预检，再由 m15/install.mjs 逐项 inspect、preflight、apply 和回读。m16/transition.mjs 比较可见地图内容与修订、会话消息和最近运行产物元数据、安装实例与输入、授权、应用入口和智能体定义。另核对 Skill 文件摘要与绑定，要求 changed 为 false。

归档与 journal.json 保存在 dist/m15/m17/域名 下，不提交。升级失败时尝试回退。中断或回退未完成时先核对日志和当前安装清单，再运行对应域的 joint rollback。按库存判定已完成步骤，遇到实例、版本、摘要或业务快照漂移时停止并人工核对。域锁只约束本机脚本，无法阻止其他客户端并发。各项非原子提交，回退不重写地图、会话或权限。

## 2026-12-31 本机验收

证据位于未纳入 Git 的 dist/m15/m17。真实调用本机商店 API，未直接更新数据库。

- probe.log 中五项均通过。trial 和 east 首轮在旧应用预检处停止，修正预检顺序后分别用 tback.log 和 eback.log 对应的分步回退恢复。trepeat.log 复跑时没有写入。
- ecycle.log 中东域单次命令连续完成五次升级、五次回退。普通成员能读取三个授权点，升级及回退后仍有查看与分析权限，完成后撤销专用测试授权并确认不可见。east-first.json 与 east/journal.json 的 before 一致，包含授权摘要。
- wup.log、wui.log、wback.log 和 wfinal.log 记录西域分步升级、升级版历史回放、回退与再次回放。west-upgrade-replay.png 显示两个站点。
- 三域 journal.json 各有五个不同实例和十步记录，最终为 old。东、西域的 ereplay.log 和 wreplay.log 分别回读四条消息，验证工具成功回执和制图产物路径。isofinal.log 确认双向拒绝跨域读取会话、发布地图和绑定。
- plugin2.log 对应 npm test，340 + 878 项通过，架构检查覆盖 537 个模块。平台单测见 test2.log（Java 6 项）、vitest2.log（Workbench 8 项）、layers2.log（5 项）。修改涉及的 TS 文件 ESLint 和 Workbench tsc --noEmit 通过。nav4.log 记录个人工作台、智能体平台、本体管理器三个入口打开结果。未跑平台全量套件。
- eui.log 与 elive.log 记录东域回退后的历史交互地图及发布地图，均检测到两个 canvas。浏览器拦截外网，详细底图离线。轮次、会话图片或刷新设置文件请求出现 404，打开地图成功，缩略图生成完成情况未确认。
