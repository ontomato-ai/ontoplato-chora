# 地理Chora

## 使用

### 晴川增强专题预览

演示站的增强包部署状态见[核验记录](../../docs/verification/chora-enhanced-20261215.md)。域配置是只读的 `chora-profile`，只挂到原「地理 Chora」，不预加载。仍预加载 `chora-spatial`。未配置专题时按原流程做普通分析。每个专题单独开始一条对话，要求只读增强版时可以说“增强版，回放晴川车队轨迹，带尾迹、时间轴和异常停留”。也可用“晴川门店服务圈叠加需求热力，500 米、800 米和 1000 米可切换”。支持的题目以 `domain-profiles/qingchuan/showcase.json` 为准。会话展示时点开附件交互，新发请求会重新读取模拟行。增量更新、另存草稿、保存应用和发布使用普通地图流程。

在项目根构建和本地验证。最后一条命令使用已有模拟表目录和临时回环服务，不访问演示站或真实模型。旧技能包和新技能包需先核对文件摘要再切换。

```sh
BUILD_DIR=$(node chora/geo-agent/build.mjs sample_qingchuan --profile chora/domain-profiles/qingchuan)
node --test chora/src/geo-enhanced.test.mjs
node chora/geo-agent/check-bundle.mjs "$BUILD_DIR"
node chora/evaluation/check-geo-domains.mjs "$BUILD_DIR" "$BUILD_DIR"
node chora/evaluation/check-geo-enhanced.mjs "$BUILD_DIR" artifacts/chora-remote-20261214/sample-domain/showcase-v2/tables
```

### 可以直接这样说

查看[按业务场景整理的 60 种问法](../evaluation/geo-questions-60.md)，覆盖门店、配送、服务范围、选址比较和成果保存。

“把望京的需求网格按每天的需求量分几档，点一档，地图就只看这些网格。”

每根柱子代表一个需求范围，柱子越高，这一档的网格越多。点一根柱子看对应位置，点「重置筛选」回到全部网格。示例用的是模拟需求，单位为单/日。

| 想做的事 | 可以这样说 |
|---|---|
| 随时调整范围 | 望京的需求网格，我想拖动滑块选需求量范围，地图只留下选中的点。 |
| 按类别找位置 | 望京的需求网格按分区看各有多少个，点一个分区就看它们在哪儿。 |
| 看占比 | 看看望京的需求网格各分区占多少，点一块，地图跟着变。 |
| 从地图查清单 | 在望京需求网格的地图上圈一块，下面只列出圈里的明细。 |
| 查看单个对象 | 望京需求网格，点一下地图上的点就能看它的资料。 |

不需要知道组件名、数据表或命令。没想好怎么说，可以先问“这张地图能怎么操作？”有多种可能的指标时，先核对业务含义。默认只预览，需要留用再说“保存应用”。[交互映射说明](../docs/adr/ADR-080-日常说法与地图交互映射.md)

### 合并后的独立分析命令

`geo workflow <地图声明文件> @<分析配置文件>` 按 [独立配置契约](../docs/adr/ADR-065-独立空间分析配置.md)检查来源、绑定与参数。只提供步骤需要的来源。配置使用 `chora-analysis-v1`，最多 12 步，后续步骤可引用 `@previous`。加载前检查范围，按当前可读数据重算，返回结果、摘要和步骤记录。权限撤回、来源不符或参数错误时停止。需要本机文件或服务的操作须回到面板绑定。此命令不保存、不发布。

### 建图和编辑

编辑器中选择「仪表盘（平台左侧）」即可查看范围与指标。确认时，`geo dashboard` 读取已存草稿并正式取数，表格回读后 `geo bind` 复用该表的指标生成图表。两个命令仅消费编辑器的完整受控请求，不要求用户输入参数。双图采用当前主键选择，同一组指标展示一张对比图。只需保留交互地图时使用「保存应用」。详见 [ADR-082](../docs/adr/ADR-082-从地图自动准备仪表盘统计.md)。

可切换的双图需要可读的面对象主键、数值指标和一条从流向记录指向面对象的直接引用，流向记录自身需要完整的起终点坐标。可要求“左右图分别下拉选择对象，显示对应的面、动态飞线和指标，同步平移和缩放”。只有单侧选择发生变化时，对照侧的选择和指标保持原值。参见 [ADR-071](../docs/adr/ADR-071-全方案流向与独立双图选择.md) 和[线上会话验证](../../docs/verification/chora-plan-switch-20261215.json)。

v6.3.0 使用 `discover` 返回的可核验面对象和流向引用，通过 `create.compare` 选择两侧面对象、数值指标和显示字段。下拉框、图层和指标按侧独立绑定。未指定初始项时按主键排序选取，仅用于预览。见[编排校验](compare.mjs)及[合并实测](../../docs/verification/chora-merge-20261215.json)。

v6.2.2 可以直接要求“用起点和终点绘制动态飞线”或“同页左右两张地图，同步平移缩放，各自框选和清除”。`discover.flows` 给出成对坐标候选，`flowReferences` 给出可供核对的直接引用。目标点来源须由使用者按实际含义选择。已有终点列的 Arc 使用 `targetX` 和 `targetY`，显式跨源使用 `targetSource`。双图在同一份声明内分别设置 `map`、`focus` 和筛选目标。用户开启系统减少动态效果时飞线停在静态画面。见 [ADR-070](../docs/adr/ADR-070-通用飞线和双图校验.md) 和[在线验证](../../docs/verification/chora-effects-20261215.json)。

2.3.0 组件、统一 Skill v7.3.0 与 prompt-v8 使用单一会话地图入口。会话按原运行附件展示快照，编辑与刷新按需启用，备用 HTML 位于「更多操作」。保存和发布继续按当前身份重新核验数据，独立草稿和正式地图按访问者取数。见 [ADR-078](../docs/adr/ADR-078-会话地图快照与按需刷新.md)。

2.2.0 组件与统一 Skill v7.2.0、prompt-v7 支持「保存应用」。当前地图用 `geo commit 当前版本`，新建并明确保存应用用 `geo create JSON --save-app`。成功后进入「数字孪生应用」列表，旧应用编号不变。见 [ADR-077](../docs/adr/ADR-077-保存应用与数字孪生应用列表.md)。

2.1.1 组件配合 v7.1.1 和 prompt-v6，在当前运行使用正式取数与绑定图表发布至平台左侧仪表盘。见 [ADR-076](../docs/adr/ADR-076-平台原生统计仪表盘发布.md)。下文 v7.0.1 为历史版本。
「地理 Chora」通过同一份 `chora-spatial` v7.0.1 完成分析、改图和发布。首问明确发布时用 `geo create JSON --publish`，当前地图用 `geo commit 当前版本`，回读同一运行的操作结果。改图回执、仪表盘与本地验收见 [ADR-075](../docs/adr/ADR-075-地图编辑与仪表盘展示及操作回执.md)。统一入口见 [ADR-074](../docs/adr/ADR-074-地理可视化统一成果与应用内仪表盘.md)。需要免工作台补丁的编辑能力时安装[配套组件](../portable/README.md)。在 `chora` 运行 `node portable/build.mjs` 默认保留「地图」分组（兼容原参数 `--map-group`），只交付所选目录内的 `Chora-Editor-Kit.zip`。确认编辑器入口后返回 `present.target`，原 HTML 预览继续保留。已有智能体复用原编号。旧工作台的预览工具栏和应用构建项目仍沿用原路径。见 [ADR-072](../docs/adr/ADR-072-地理智能体与地图编辑共用同一技能.md)。

v6.1.1 的 `discover.ranking.paths` 列出按登记关系可核验的面、明细和点位组合。若需比较已有记录并展示首位对象，`create` 可以只传 `title` 和 `rank`。参数见 [技能说明](SKILL.md)，计算与兼容范围见 [ADR-068](../docs/adr/ADR-068-焦点成员与空间范围.md)。图层和图表节点可在顶层声明成对的 `where`、`equals` 固定条件。

商业样例的回归使用 [先前真实问句](../../docs/verification/chora-retail-generation-20261215.json) 和独立生成的样例。下面在仓库根目录执行，使用临时目录并通过回环服务替换平台读取，无需连接真实模型。

```sh
BUILD_DIR=$(node chora/geo-agent/build.mjs)
CASE_DIR=$(mktemp -d)/retail
node chora/examples/retail/build.mjs "$CASE_DIR"
node "$CASE_DIR/check.mjs"
node chora/evaluation/check-geo-retail.mjs "$BUILD_DIR" "$CASE_DIR"
```

直接安装通用技能 `chora-spatial.zip`，在地理Chora 中仅预加载它，另选本域的本体查询、数据分析和分析报告技能。配置目标域自己的模型与分析助手。只有本体字段、关系和术语不足时才补充独立配置。见 [ADR-064](../docs/adr/ADR-064-地理Chora通用技能与域配置分离.md) 及 [v6.0 核验记录](../../docs/verification/chora-skill-v6-20261214.json)。

最小输入是一个有唯一主键的可读空间对象类，位置用 WGS84 经度、纬度或 GeoJSON 几何。关联表可没有位置，须有可验证的业务关系。时间控件使用完整时间戳，建议带时区。数字统计须明确度量与聚合方式。空域返回缺少可用来源，既不加载演示位置，也不创建示例应用。下文旧版会话保留用于回归。

对话地图打开后直接查看业务内容。用附件标题栏的全屏图标放大。有应用构建权限时，点铅笔「编辑与保存」展开操作，点勾返回查看。查看历史附件时无需重新提问。见 [ADR-058](../docs/adr/ADR-058-对话地图默认查看与按需编辑.md)。

### 新对话的地图与明细

见 [ADR-057](../docs/adr/ADR-057-对话地图的通栏明细与布局核验.md) 和布局验收记录（原工程存档）。

### 只生成这次需要的内容
直接本体地图在会话预览点「保存应用」，核对应用名称、来源和完整读取范围，再进入应用构建。新建项目是私有草稿。发布后在「访问与分享」核对权限。对话中的「打开应用草稿」仍打开原地图工作区。详见 [ADR-056](../docs/adr/ADR-056-最小应用复测与预览保存应用.md) 和 分版本实测（原工程存档）。

上一版本 v5.3 package-uEQcw3。普通单图先用 geo discover 查看 choices，geo create 的 JSON 只传 title 和 pick，选中 id 来自当轮候选。明确保存时追加 --draft。精简候选不满足要求时用 geo discover --full、geo guide 和完整声明。原组件契约和显式空 nodes 保留。见 [ADR-050](../docs/adr/ADR-050-按业务需要选择最少来源与组件.md)和验收记录（原工程存档）。

### 历史部署与运行入口

2026-12-14 复核时园区域已继续更新至 v5.2（package-ZJAIOz）。实际部署以同域文件摘要为准，见下方核验记录的 subsequentVerification。

本机园区域已安装 v5.1 与地图 0.37.1（原工程存档）。同名技能按目标域覆盖，安装和回退核对方法见 [ADR-049](../docs/adr/ADR-049-正式地图工作区与生成联动检查.md)。下文旧包及旧对话用于追溯当时结果。

按单个对象查看时，maps 的 focus 使用可读来源标识和实际主键。比较不同区域时，各图可以引用 discover.areas 中不同的分区编号，分别配置圈选。按日期查看关联明细时同时核对 scope.dates、scope.tables 与 warnings。不要把未筛选来源总计当成关联明细数量。

### 园区多场景实测

本轮对实付、供应商和人员轨迹增加缺失提示。在没有对应依据时说明需要补充的数据，等用户确认后再做其他分析。见[重复与异常实测](../../docs/verification/spatial-stability-20261213.json)、[适用边界](../docs/adr/ADR-045-同问复测与缺失事实检查.md)。原测试的两份替代草稿仅作失败留证。

按需编排从 discover 返回的目录中选择组件。给 create 传 app 及顶层 nodes，只看地图时用空数组，筛选器在 nodes 或 app.filters 明确选择。主视图使用左右栏数据节点的 layout，primary 放宽一侧，split 等宽。完整示例见 [固定输入](../evaluation/composition-v4.mjs) 和 [ADR-047](../docs/adr/ADR-047-按需编排与地图修改建议.md)。旧验收链接仍展示生成时的配置。

在 chora 目录构建并验证，浏览器回放使用本机 Edge、工作台的 Playwright、核心运行时的 tsx 加载器及合成记录，不调用真实模型。

```sh
npm run package
node --test src/*.test.mjs workbench/analysis/*.test.mjs
node --import ../OntoPlato/ontomato/packages/agent-runtime/node_modules/tsx/dist/loader.mjs evaluation/check-composition-v4.mjs
```

普通建图使用 discover 和 create。要求保存时加 --draft。编辑后需另存时在 edit 或 revise 命令末尾加 --draft，交付本次返回的两个链接。新增业务域需核对自己的关系，补充绑定按域配置，见 [ADR-043](../docs/adr/ADR-043-一问建图的独立明细与关联明细.md)。

### 一句话创建园区巡检应用

> 帮我建一个园区巡检应用并保存成草稿，地图上要能看到所有设备，正在告警的标红，能按日期查巡检，点设备就能看它的巡检记录和关联工单。

此次使用 package-miGcZL，摘要见实测记录（原工程存档）。智能体使用 create 的 app 选项自动编排，--draft 额外保存私有草稿。前端需包含 [ADR-040](../docs/adr/ADR-040-一句话创建可重开地图应用.md) 中的内部链接修复。仅预览不写工作区，不自动发布或授权。

### 多图层与后续修改

在本机园区泵组演示域以 admin1 进入。以下是按新名称更新的示例，原会话保留当时的提问。

> 用 Chora 给我做一张园区设备巡检交互地图，同一张图叠加园区分区、巡检热力、H3 六边形网格、全部设备和当前告警设备。网格默认关闭。点设备看信息卡，联动巡检时间趋势、设备排行、告警分类和关联工单明细。再统计各分区的设备数。

## 构建与核对

地理Chora 沿用原智能体 ID，本地新版使用 `chora-spatial` 和 `prompt-v8.md`。从旧名称升级前先留存并核对旧技能。下方安装命令加 `--apply` 会校验既有配置并原位切换，旧技能的归档另见 [ADR-062](../docs/adr/ADR-062-Chora内部标识迁移.md)。仅同名技能更新时，使用 `install(api, dir, {domain, analyst, previous, apply:true})`，其中 `previous` 指向已安装的同名旧构建。

从项目根运行。先按项目 README 准备 OntoPlato、依赖、Python 3.9 以上版本和地图构建产物。构建脚本复用平台关系契约和渲染器，无需目标域文件。每次输出独立目录。用于迁移的通用 ZIP 只含六份文件。

```sh
BUILD_DIR=$(node chora/geo-agent/build.mjs)
node chora/geo-agent/check-bundle.mjs "$BUILD_DIR"
node chora/evaluation/check-geo-domains.mjs "$BUILD_DIR"
node --test chora/src/geo-*.test.mjs
```

示例使用合成域标识。真实域需要独立的配置和授权，请勿直接安装样例。

## 统计与交互

2026-12-13 在原智能体上核对旧版后，更新为 artifacts/geo-agent/package-9JJDgX/，新会话身份回读 7 个文件摘要。旧版 package-IzuCtL/ 留作回退。仅当当前摘要仍匹配待回退版本时，才使用 install.mjs 的 previous 比对与已知旧包恢复。未重新提交真实模型请求。[本轮验证记录](../../docs/verification/auto-dashboard-20261213.json)。

运行 `node chora/geo-agent/check-bundle.mjs "$BUILD_DIR"` 可在临时回环指标服务上复验包内 create、revise、calc、analyze。计算入参和单位见 [SKILL.md](SKILL.md)。结果地图是运算时快照。实时应用仍须使用可重建的来源和已审核指标。地图点选可打开对象原生详情，模型与可操作项取决于部署的详情面板、实例绑定和当前身份权限。

真实地图采用 5 个图层和 5 个数据组件。未筛选的表格显示全部 352 张可读工单，341 张由巡检关联，另外 11 张没有巡检引用。点选时按设备和巡检关联筛选。原始对话未为工单表配置对象跳转。已核实重开和正式发布的定义与追问后附件一致。工具的默认表格规划可以通过 related 限定关联工单，独立选择全部工单时保留全量。

另一巡检域只以该域 admin1 读取并本地回放，未在该域创建新智能体、发布应用或调用模型。两域盘点时均无已发布指标，使用已发布指标的非空分支由接口边界样例验证。

### 统一覆盖统计验收

2.4.1 的统一 Skill 7.4.1 与 prompt-v10 使用 [自然语言验收](../evaluation/geo-natural.md)的业务问句。内部 stats 仅在明确要求发布统计或同步更新时提交当前运行的正式查询。sync 使用当前地图版本，要求已有匹配的正式地图和看板，不能从一份私有草稿直接创建两个正式入口。依据和限制见 [ADR-079](../docs/adr/ADR-079-覆盖地图和原生统计同步更新.md)。
