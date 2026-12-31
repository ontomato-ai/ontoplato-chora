# M1 独立迁移核验

2026-12-31，核验截止到 1.46.238 和面板 34。依据原工程发布历史定位到历史工作目录 live。只读取制品、快照、校验脚本和回执。其他流程在本轮期间继续发布，本轮没有登录、更新站点或改写原工程。没有在线等价结论。

## 发布版本与源码差异

| 工作区 | 面板 | 工作区 SHA-256 前缀 | 证据与主要变化 |
| --- | --- | --- | --- |
| 1.46.233 | 31 | 8a1b6eb29968 | speed31 的包与面板候选对照 publish31/current.json。历史打开、个人刷新设置 |
| 1.46.236 | 32 | e2f22316da9a | stable31 的包和 publish31 的面板对照 monitor31/current.json。发布时配置刷新、跟随发布设置和历史回放优化 |
| 1.46.237 | 33 | 4f320c179dba | monitor31 对照 monitor31/fix/current.json。任务健康监测、预览和目录请求合并 |
| 1.46.238 | 34 | ded2543f6deb | near31 工作区回执和 monitor31/fix/pub.log。预览卡片重试、历史读取超时及快速重试。面板使用候选文件和回读成功日志，无下一轮完整快照对照 |

[compare.json](compare.json) 保存完整发布摘要、面板分项摘要、Skill 成员摘要、文件差异。按平台 release.ts 的算法对 ZIP 内文件名排序，先算文件 SHA-256，再算紧凑 JSON 清单的 SHA-256。四个工作区制品均与各自回执吻合，四次七文件 Skill 清单相同。与新候选相比，工作区各版本只有 package.json 和 dist/editor.mjs 字节不同。主逻辑集中在后者，不能按相同文件比例推导功能等价。

- 原工程脚本停在 1.46.73。发布脚本使用 preview 下的独立 work 副本修改版本并按批次复制文件，直接替换版本号不能重现线上包。
- 233 至 236 的 work 副本差异共 9 项。除打包脚本，8 个业务与测试文件均与本地一致。迁移后 portable/entry.mjs 额外传递查看器绑定。237 和 238 的新增工作区变更也已核对，差异清单见 monitorChanges、nearChanges。面板在发布时单独组装，work 里的 panel.mjs 不能代表实际发布面板。
- 针对 applications/chora、portable、src、geo-agent 的源码和静态文本，按 compare.py 后缀统计 739 份，本轮 714 份字节一致，25 份适配，缺失 0。包含测试与文档。该口径不含外部数据、依赖、demo 环境、其他目录和发行产物。没有把历史工作副本独有且无静态引用的 chart-mini.mjs、comparison-references.mjs 重新接回产品。保留本地更新的历史读取、样式、MapLibre worker 和 Skill 路由，未以老副本覆盖。
- 原始开发工具、旧宿主联调脚本和平台补丁不在独立构建范围。portable/check.mjs、portable/browser.mjs 及部分 evaluation 脚本仍依赖历史宿主路径，未运行。旧 README 的部署、示例目录和外部文档引用仅作历史参考。

## 资产来源与构建

保留主仓 chora 的目录结构。历史 contracts 来自 artifacts/map-speed-1216/build-deps/ontomato/packages/contracts/src。src/compatibility/chora.ts 和 workbench/analysis/analysis-series.ts 在本地编译。geo-agent/bindings-source.ts 只保留 discoverBindings 所用校验和关系逻辑，使用锁定依赖的 zod/v3。workbench/render.py 来自 artifacts/chora-style-1228/joint 里的 compose-analysis，geo-agent/build-renderer.py 提取地图校验器。evaluation/host-contract.js 与 chora-members.json 是同批旧宿主契约测试材料，不写入平台。旧 check-bundle 对候选和最终图表一律要求相等，与原 ADR-245 冲突。修订后逐一断言候选、实际完整组件序列及原筛选与补充筛选，未改生产补图算法。

## 复跑与结果

按根目录 README.md 在 git checkout-index 的空目录重新安装依赖、打包、测试。两次构建的四个 ZIP 逐文件内容摘要相同。Node 测试为 340 + 863 = 1,203 项通过，失败、跳过、取消均为 0。依赖检查 534 个模块、1,807 条依赖，原规则无违规。check-skill.mjs 解包实测通用 Skill 的本地创建、保存、重开、权限阻断与空间分析，使用本地模拟服务。另用合成登记生成七文件私有 Skill，检查文件集合、指引和 tiles.cjs 语法。未执行真实站点主聊天。

官方离线探针采用独立的 OntoPlato develop 检出 e4a707320d3a393a2a44bbc13feb3441532edbf7，需预先安装该版本依赖并构建 apps-sdk。OP 指向这份独立检出，LIVE 指向授权的历史发布目录，SOURCE 指向原工程中包含 workbench 的地理源码目录。以下命令在新仓库根目录运行。历史数据不随仓库提交。

```bash
D=docs/verification/m1
python3 -I -B "$D/compare.py" "$LIVE" "$SOURCE"
L="$OP/packages/contracts/node_modules/tsx/dist/loader.mjs"
node --import "$L" "$D/packages.mjs" "$OP"
node --import "$L" "$D/probe.mjs" "$OP" 22222222-2222-4222-8222-222222222222
node --import "$L" "$D/probe.mjs" "$OP" 44444444-4444-4444-8444-444444444444
node --import "$L" "$D/market-trial.mjs" "$OP" dist/m1/chora-{history,workspace,editor,spatial}.zip
```

- [三个组件](packages.json) 均通过官方 inspectComponentPackage。版本带 -m1.0，为离线候选。面板 261,928 字节，距 256 KiB 上限只剩 216 字节。
- [目标一](target-2.json) 和 [目标二](target-4.json) 均未残留源应用或智能体标识。聊天投影、面板脚本、入口和授权投影引用已检查。重定位计划模拟 Java 规则，未启动数据库。查看器声明用于历史与地图权限检查，未做真实宿主挂载验收。
- [商店回读](market.json) 使用真实生成的 ZIP 和合成安装记录。stage、domain plan 依次解析 editor、Skill、history、workspace、应用。站点输入为 AGENT。执行绑定后技能仍指向 audit-source。离线证据只覆盖 TypeScript 绑定阶段，不能断言服务端最终落库也如此。

## 未通过现场验收的边界

下文为 M1 初始对照。[M1.4](../m14/README.md) 新增按域构建与完整技能预载核对。

跨域交付需核对安装后 delivery.skills 与智能体预加载的 namespace.domainId。与目标不一致时停止启用，保留旧站。可先独立安装目标域 Skill 并核对归属，待验证后再选择是否需要平台调整。通用包缺少 tiles.cjs，私有构建包含站点 ID，禁止直接跨域复用。需在隔离域使用真实安装记录验证主聊天与原生 ChoraMap 两条路径，以及地图保存、发布、重开、撤权、升级和界面表现。当前无模型、性能或业务等价验收结论。

迁入的旧提示词、指南和第三方 coordtransform 保留原始字节。git diff --check 提示 3 处文件末尾空行和 1 处行尾空格。未改写原提示词与第三方文件。发布前还需复核第三方授权、历史站点标识及原始兼容样例。
