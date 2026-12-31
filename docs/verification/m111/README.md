# M1.11 归档回归与应用重装

## 范围与结论

2026-12-31，使用原工程本地归档及其 ADR-300 工作区 1.46.248 记录。未访问线上，未调用模型。1.2.0 是本轮本地候选，未发布。M1.10 的 1.1.0 构建应从 fdd571b 复现。保留原实验 ZIP，禁止用后续源码产物覆盖该归档。

| 核对项 | 证据与边界 |
| --- | --- |
| 归档 | compare.py 只读逐文件比对，参数为归档、归档内项目目录名和原组件子目录名。2197 个普通文件，原 216 个 .test.mjs 路径全部可定位，内容有差异的需结合回归判断。缺失由 1235 降为 1224，包括历史文档、输出、示例资源、站点检查和 workbench/saved 旧快照。未将旧站点检查当作离线测试。 |
| 功能补齐 | applications/chora 下的采集断档、恢复提示、实时输入复核、展开诊断与读取重试，portable/entry.mjs 的通知接线，tools/data-feed 下的新鲜度巡检与快照工具，examples/ais 的独立事务候选。未切换业务采集任务。 |
| 组件与 Skill | chora 下 npm run package、npm test 通过。最终一次 340 + 917 项，零跳过，架构检查覆盖 538 模块。含地图编辑、分析、历史、权限、组件和插件测试。七文件 Skill 校验通过。 |
| 真实商店和工作台 | 新域 retain 在空库存点击一次，五次 apply 成功，刷新后 1.2.0。两个模拟站点，编辑草稿、发布地图、固定驱动触发工具和已有会话回放。浏览器检查监控详情和交互地图画布。仅访问本机，外部底图未验。 |
| 覆盖分析 | 原自动报表使 coverageProfile 返回空，导致重开草稿缺失仪表盘链接。兼容同源计数、分布和明细组合，保留跨源和筛选拒绝。portable/coverage-report.test.mjs 覆盖正反例。独立 Chrome 普通模式及同名冲突模式都走完预览零写入、保存、重开和 800 米至 1000 米更新，保留三张卡片。使用真实加载器和测试接口，未接真实原生仪表盘。 |
| 事务 | snapshot.mjs 在无网络的一次性 PostgreSQL 18 容器实测写入、约束失败回滚、旧批次拒绝和移除接收表后保留最新目标。未在平台安装定时任务。 |

上述商店包先于覆盖关联修复及工作区并行 P0 改动生成。后两项不计入商店实测。当前源码需另出新版本重新进行整包验收。

## 卸载边界

应用预检无阻塞。三个组件包预检为 403 OBJECT_FORBIDDEN。Skill 返回 OBJECT_IN_USE。保留组件、Skill 与原智能体，未删除引用。只在本机新建的 retain 域执行市场应用 DELETE，再从原 ZIP 取 application.zip 预检和重装。没有整包安全卸载结论。不得以生产数据尝试本脚本。

| 对象 | 原生结果 | 验收操作 |
| --- | --- | --- |
| 草稿、正式地图和会话 | 卸载期间仍可读，重装后业务摘要不变 | 校验投影、消息、运行成果，重新打开原会话并核对真实工具回执 |
| 智能体与其他四项 | 定义摘要、依赖实例不变 | 重装时显式传入原智能体，回读应用输入、域、Skill 内容和预载 |
| 应用与编辑日志 | 新应用和安装实例 ID，原有一条编辑日志在新应用不可读 | 同账号按原路径创建，If-None-Match 防覆盖并回读内容。未认定旧文件已物理删除 |
| 查看成员 | 8 项对象授权仅保留 3 项，原角色和策略仍在 | 核对专用角色、唯一使用人、策略、剩余对象、字段权限，再按新面板清单恢复到 8 项。验证只能读 W1、W2，不能读草稿，异域无权。最后撤销测试授权并回读拒绝 |

首次恢复请求使用 JSON 被应用文件接口拒绝，旧共享策略清理异常掩盖了写入错误。核实后以二进制请求体恢复并回读，完成成员页面、草稿、回放和撤权。第二轮 cycle2.log 连续跑通。恢复针对单一隔离域、一份编辑日志和一位查看成员，不适用于任意应用文件、多成员、分析权限、组织策略或全量备份。详见 ADR-009。

## 复跑和证据

在 M1.10 相同本机环境准备从未建过的 retain 域，OP 指向独立副本。商店安装前先按仓库首页完成构建。仅发送步骤需要 M1.5 固定驱动。其余步骤不再发送。命令在仓库根目录执行。

```sh
export DOCKER_CONTEXT=colima-chora-m15
v=docs/verification
node "$v/m110/prepare.mjs" retain
node "$v/m110/store.mjs" install retain
node "$v/m110/verify.mjs" retain
node "$v/m15/sample.mjs" retain
node "$v/m15/map.mjs" retain
node "$v/m15/ui.mjs" retain edit
node "$v/m15/replay.mjs" retain send
node "$v/m15/ui.mjs" retain replay
node "$v/m111/preflight.mjs" retain
node --import "$OP/packages/contracts/node_modules/tsx/dist/loader.mjs" "$v/m111/reinstall.mjs" --retain-only
node "$v/m15/replay.mjs" retain
node "$v/m15/ui.mjs" retain replay
node "$v/m111/snapshot.mjs"
```

不带 --retain-only 会演练授权和撤权，不删除应用。实际重装按实例创建专用快照，失败后先核对安装库存和权限，禁止直接重复删除。dist/m15/m111 下的 before 文件、ZIP 和现场标识仅限本机。证据包括 store.log、health.png、cycle2.log、replay2.log、ui2.log、postgres.log、complete-test.log。首次读取缺省的命令轮次、刷新偏好、缩略图等应用文件可出现 404。

独立浏览器复跑在 chora 下执行，使用全新临时目录。

```sh
out=$(mktemp -d)
node examples/retail/build.mjs "$out/retail"
build=$(node portable/build.mjs --map-group)
node portable/browser.mjs "$build" "$out/retail" --natural --chrome
node portable/browser.mjs "$build" "$out/retail" --natural --chrome --fast --deliver --collision
```

## 独立平台补丁

历史卸载试验 基于 M1.7 预检补丁。普通删除不携带托管证明。市场预检与删除前复检均传独立 marketDelete，在平台核对操作、域、唯一托管实例、产品、版本和成员权限。保留原 marketUpgrade 不能用于删除的测试。git apply --check 通过。在 scratch 副本编译并执行 DomainComponentPackageServiceTest 6 项和 Workbench market-owner、upgrade 8 项通过，Workbench tsc --noEmit 通过。未部署，尚未验证运行时 403 是否解除。即使通过预检，仍须处理原生引用及应用数据保留。
