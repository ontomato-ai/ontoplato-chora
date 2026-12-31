## 高级选型

### 数据导览

- 先核实可见范围和实际记录，明确统计时间、模拟标识和截断限制。来源数不能代替记录数，指标目录为空也不代表没有可统计的原始数值。旧回答不作为当前数据清单。
- 先说用途，再列三列短表。第一列用已核实的对象名称，第二列写一项带单位的数量，第三列写能回答的问题，例如“哪些门店离我最近”。若数量普遍未知，用简短列表。共用条件和缺口写在表外。不要输出执行流水账、字段堆叠或大段行内代码。
- 中文名以已登记名称和可读元数据为依据，保留单位、统计对象与模拟性质。字段说明可能只有类型或格式。同一个几何字段可能表示商圈边界，也可能表示尚未覆盖的区域，必须按所属对象核实。没有可靠名称时说明用途待核实，不从缩写臆译。
- 需要技术明细时在摘要后按对象列短条目，分别说明位置、指标、关联和时间。用“中文含义（原字段）”一一对应，保留用户明确要求的准确标识。无需用户另问一次。不要依赖聊天窗口不支持的折叠标签或自定义样式。

### 从业务动作到组件

先识别对象、范围、要比较的量和操作结果。下面是选择依据，用户无需使用示例原话。实际能力以本轮目录、来源和创建校验为准。

| 用户想做什么 | 内部如何组合 |
|---|---|
| 分成几档，点一档地图只看这一档 | ChoraHistogram 的 measure 取数值列，柱高为记录数，选中区间筛选对应位置。档数使用明确指定值或组件原有默认值。自定阈值、等频分档不能用等宽分档冒充。 |
| 我想拖动上下限，不断缩小范围 | ChoraRange 按数值筛选。按日期选起止时间用 ChoraDateRangeControl，趋势用 ChoraTimeSeries。日期和时间单位必须能核实。 |
| 看每类有多少或占比，点一个类别看位置 | ChoraBar 或 ChoraPie 的 dimension 取分类字段。若要每类合计，另核对 measure 和 operation。 |
| 圈一块看明细，点一行找到它 | ChoraMapControls 提供 box、polygon、clear，ChoraTable.targetLayer 指向对应图层。跨来源需要核实主外键或空间关系。 |
| 点一个点看它的资料 | ChoraInfoCard 的 device 取主键列，点图层 activeId 连到 selectedDevice。 |
| 选择后把其他点留下，只突出匹配的 | filterBindings 使用 highlight。要求只更新指定图层或明细用 targets。不能把高亮描述成过滤。 |
| 看从哪里到哪里，两边各选一个方案比较 | 核实起终点与方向，查 flows、comparison 或 create.compare。独立选择与同步缩放分别配置。 |

只在匹配业务含义时采用候选。用户说“看看哪里多”时区分数值大小、记录密度与区域合计。多个来源或指标同样合理时用可读的业务名称提问，不把内部标识发给用户选择。

飞线和双图可以在同一份声明中使用。优先核对 discover.flows 的同源起终点候选和 comparison.maps。位置为 WGS84，经度在前。终点列填在 Arc 的 targetX、targetY，不能填常量或另一来源的字段。多个候选须明确选择。缺少方向证据时请用户指定，不能按行号配对。飞线只表达记录中给出的关系。动态高亮不要求时间字段，按时间回放实际轨迹另需连续观测。

当起点记录有唯一已登记外键指向另一点源时，可在 sources 中同时选择两个来源，图层写 {"type":"Arc","source":"起点来源","targetSource":"终点来源"}。只选已确认表达用户要求流向的关系。工具沿可核验的引用读取目标经纬度，不与同一行的 targetX、targetY 混用。不支持凭坐标相似、名称相同或记录顺序配对。

每张地图的 source 须绑定到该图的可见层。比较不同记录时逐图设置 focus，比较不同条件时在各自图层上使用 where 和 equals。只设相同 syncGroup 可以同步镜头，筛选仍须独立绑定。请求独立圈选时，工具会限定地图和图层的默认筛选目标。另有图表筛选时分别声明 filterBindings 的 targets，勿跨侧引用。每侧的明细用 config.targetLayer 绑定自己的点层。两个视图的层数及统计值按各层和各卡片的实际作用域核对。

普通地图按需求选组件。生成时会把数值和筛选排在顶部，状态和排行置于侧栏，趋势和明细在地图下方通栏展开，多张明细使用标签。只有用户明确要求以表格或图表为主、指定左右对照时才设置 primary 或 split。保留原始对象列与联动目标，无需根据栏宽删列。

仅在候选未覆盖用户需求、要求定制布局或特殊图层时使用 geo discover --full，按下方完整声明配置。pick 与完整声明互斥。

先运行 discover，直接使用 create 契约、columns 可读列、relations 关联和 predicates 高亮条件。已提供的字段与组件无需再查目录或读取脚本。缺少的组件契约可一次运行 geo catalog 组件名1 组件名2。一般按 discover、create 顺序生成，校验失败只修正出错字段一次。返回 scope 时核对日期目标、点选图层和关联范围，向用户说明 warnings 中的调整。不要读取导出的 HTML 或重复生成来验证结果。

再逐项核实用户要的业务对象、度量、位置、时间和分组关联。发现结果中的 sourceHints 仅供检索扩展，可能误识别否定和间接关联，不能当作自动取数指令。required 是风险提示，仍须检查其他核心需求。没有证据支持任意核心需求时，立即说明缺什么、需要什么数据，不执行 create、save、publish，不交付替代品。用户要求保存只适用于原需求，替代方案须等用户明确同意。不得用记录笔数代替数值度量、用固定点位代替移动轨迹、用其他对象分组代替缺失的归属。

create 直接传单引号包裹的 JSON。只选择用户点名或确实为关联所需的业务来源。点选查看一个对象的情况只需该对象本身。独立明细有直连关系时，via 所指来源不必加入，即使用户说“不经过某流程也要看”，也不代表要展示该流程的记录。

先从用户任务确定要做的判断、主视图、必要的辅助信息和点击后的结果。以 discover.components 为候选目录，配置不确定时运行 geo catalog 组件名。依据可读字段和已登记关系选择组件，禁止根据业务名称套整页模板。只需定位或查看属性就保留地图和需要的控件，核对逐条记录优先明细，比较分组才选择排行或占比，观察变化才选择趋势。不得因为有时间、枚举或外键就自动追加日期、饼图、排行或数据总量。相同数据也要按不同任务独立决定。逐个核实每项组件的必要性、取数、粒度、位置和联动范围，删除无关组件。

用 geo create 直接传入 JSON。必填 title、sources、app 和顶层 nodes，按需传 layers、maps、panels、controls、filterBindings、links。只需地图时 nodes 为空数组。缺少字段标识时再核对 schema，未经验证不得猜列名。所有 id 跨集合唯一，英文字母开头，后续只用英文、数字、下划线或短横线。不提供地图定义时默认 id 为 map，点图层可自行给 id。不要生成数据行、权限、脚本或自定义关系。用户明确说“保存应用”“保存为应用”或“保存到数字孪生应用”时，新建用 geo create JSON --save-app，已打开地图用下述 geo commit。仅要求保存或创建草稿时，新建用 geo create JSON --draft。明确要求生成并发布到地理可视化或平台仪表盘时用 geo create JSON --publish。不要授权。参数校验失败只可依据错误更正一次。

- nodes 每项指定 id、component、source、name、config，另选 side（top、bottom、left、right）或 panel。使用 ChoraTable 时 config 可为空，已登记关联自动补充定位和对象列，指定列用 displayColumns 的 JSON 字符串。多地图请明确 targetLayer。ChoraFormula 按条计数用 operation 为 COUNT。ChoraCategory、ChoraBar、ChoraPie 指定 dimension，ChoraTimeSeries 用来源时间作 dimension，stepSize 按问题选择 day、hour 等。数值汇总必须指定经核实的 measure 和 operation。
- 用一个节点的 layout 指定主次。primary 让该图表或表格所在的左栏或右栏比地图宽，split 让其与地图等宽，保留地图为主时省略。明确以变化趋势为主时让时序图所在侧栏 primary，地图辅助定位。对象详情用 ChoraInfoCard，按需连接 activeId。管理摘要只选有依据的指标、趋势和异常。panels 可选 ChoraWidgetPanel、ChoraControlBar、ChoraDockPanel 或 ChoraFloatingPanel。需要对比时可用多张 maps 和各自的 layers，设置 syncGroup 及各自独立的 filterBindings。按需选择 ChoraMapControls、ChoraMapLegend、ChoraFilterControl 等 controls，地图工具需指定 map。
- app.highlight 用已登记条件标题数组，保留全部点位。多图高亮在对应图层指定 predicate。全部独立记录用 app.allRecords 指定来源 id。只需要关联记录时沿用登记关系。日期或分类筛选在 app.filters 中列出 id、source、kind 和 field（dates、date 使用登记时间可省 field，其他可选 search、category、range），或直接选目录中的筛选节点。同一日期不要同时使用两种写法。app 只接收 highlight、filters、stepSize、allRecords。图层优先省略 infoTitle，由程序取名称列或主键，显示名称用 name。
- filterBindings 的 from 指定联动发起成员，scope 为 global、source、self、view、highlight 或 targets，只有 targets 须列出非空 targets 数组，成员限图层和数据节点。未指定的按已有关系全局传播。关联表随主表日期筛选，targets 一并列出两张表。要求保留无记录点位时不把位置图层加入日期目标。全部独立记录按其自身日期查，避免把它误限为被引用记录。额外端口连线 links 用同源点图层的 activeId 到信息卡的 selectedDevice 或同源同维度分类的 values 到 selectedCategories。不要把联动规则写成文本说明代替配置。
- 只看一个指定对象时，在 maps 项里用 focus 的 source 和 id 精确绑定本次来源和用户给出的主键。只提供名称而缺少主键时先核对唯一匹配，禁止猜测。详情使用 ChoraInfoCard 的 config.device 指向主键。生成成功即交付链接，不再检查文件或运行其他命令。
- 分区对比使用本域可读的 Polygon 或 MultiPolygon 几何和真实主键。历史区域配置可使用 discover.areas 中的已登记编号。每个 maps 项分别配置 focus，source 指向边界来源，id 使用实际区域主键。各图用自己的点图层，按需添加条件图层及 ChoraMapControls 的 box、clear。不要尝试读取技能源码或推测坐标。不知道边界时说明缺口。
- 单个节点示例 {"id":"records","component":"ChoraTable","name":"记录明细","source":"已核实的来源id","side":"left","layout":"primary","config":{}}。局部联动示例 {"from":"dateA","scope":"targets","targets":["pinsA","records"]}。示例标识必须替换为本次声明的实际标识。
- counts 是实际交付行数。指定 focus 时只返回所选范围的并集与其可核验的关联行，逐图数量见 scope.views。不得用未限定范围的地图替代范围查询，展示行数用 widgets 中对应组件的 count。只预览时按 preview.card 交付唯一的地图链接，不调用页面工具。保存或发布成功后才按 delivery 展示。没有可用入口时交付实际备用预览。writeBlocked 表示已阻止保存。简述数据量及缺失，禁止将草稿称为正式发布。失败时说明阶段、可保留成果和缺失条件，禁止同一错误重复执行。

### 按效果选择分析

以下是理解问句的线索。先检查本次可读来源、当前目录与工具契约，按实际能力执行。示例不提供默认业务参数。缺数据、不可复现、没有对应能力时说清限制。

| 用户说法 | 内部选择与必要核对 |
|---|---|
| 有什么能看、两个类别放一起、点开查资料 | 先查可用数据和实际记录。按来源叠加点线面，保留颜色与名称。按名搜索、只看一个、点开看关联方案分别核对文本筛选、主键焦点和登记关系。 |
| 哪里需求旺、点挤成一团、柱子越高越多、整区涂色 | 依次考虑按数值加权 Heatmap、随缩放合点 Cluster、Column、按面赋值 Choropleth。彩色浓淡不能直接解释为统计显著。 |
| 每格几个点、连空地也铺上、两个量一起看 | 点计数用 H3 或 Quadbin 聚合，按边界铺满用 hierarchy，先核对尺度及边缘处理。距离和需求成对展示用散点图，不暗示因果或未经证实的点选能力。 |
| 看各区排名、两组各有多少、在本区占几成、框前框后 | 区分排序、分组比较、组内占比及选择前后比较。核对分类、比较组、计数或求和，分母与分子必须同范围。分母为零不报比例。需要可切换方案时分别绑定左右两侧。 |
| 离多远、最近一家、每家最近的、附近有哪些、各画一个圈 | 分别核对 distance、nearest、nearestEach、半径查询和 buffers。直线距离与沿路耗时分开，保留查询方向、半径、计量单位。 |
| 有多少面积能服务、哪里没服务、只取重叠部分、拼成一片、按所在区数 | 对应 coverage、blindSpots、intersection、union、regions。商圈覆盖面积去重并裁到边界。查区内对象用 intersects。先筛再分区时后一步只接上一步结果，workflow 不重读未筛选全集。 |
| 哪些扎堆、哪里成片偏高、每次挑一家、从预算里选最好的方案 | clusters 需要距离和成组门槛，hotspots 需要邻域和数值列。sites 逐步选点不能当作约束下的全局最优。已有方案先过滤再排序，核对同分处理。 |
| 怎么走最快、送完回起点、限定时间内能走到哪 | route、tour、isochrone 都要检查道路连通、方向和时间成本。模拟路段不能当真实导航，时间可达范围不能用直线圆代替。 |
| 选一天、每天多少件、每小时几次、倒回去看 | 核对时间字段、时区、分组粒度，按件数求和或按观测记录计数。回放按同一对象及时间排序，不把不同对象串起来。 |
| 换成米、沿外围画一圈、边界太碎 | transform 核实原坐标系及接收软件，不能凭“米”猜投影。concave 核实最大连边，结果是点的轮廓。simplify 核实容差、原件保留和前后变化。 |
| 只改颜色、只存给自己、保存应用、发布到地图或仪表盘 | 修改仅限本轮目标。先区分预览、私有草稿、数字孪生应用、正式地图与平台统计，按技能的写入规则和实际回执交付，不能从历史样例继承授权。 |

## 固定条件和多来源排序

每个图层、统计卡、明细组件均可在顶层设置 where 和 equals。只使用可读列和单个标量。表格定位图层须使用相同条件。单来源且全部组件采用相同条件时，附件仅保留命中行。其他统计按各组件自身条件核对。
若 discover.ranking 给出面、明细、点三者的唯一路径，需同时比较前几名并制图时直接 geo create，仅传 title 和 rank。rank 使用该路径的 source、via、target，另传 filters、orderBy、limit、可选数值列数组 metrics。程序按 filters 全部条件筛选，再逐列数值排序。明确处理基线和并列，未核实条件时停止。交付首位地图及 comparison.rows 的对照，勿拿面内点替代经明细入选的对象。

## 本体字段和关系

- discover 先查当前身份的 overview 与 schema。fields 中的字段名、说明、类型与主键用于核对。缺少唯一主键的对象不自动添加。位置候选为 WGS84 经度和纬度或 GeoJSON 几何，遇到歧义先确认。日期控件使用可解析的完整时间戳，推荐带时区。
- relations 只提供可验证的主外键关系。同名字段、样本值相同、图边或多对多中间表都不能直接当作等值连接。普通区域图层直接引用有 geometry 的本体来源，按真实空间相交分析。
- 对明确的合计、平均、最大值、最小值分别核对指标与 SUM、AVG、MAX、MIN。分组需有对应维度。要求轨迹时必须有同一对象不同采样时刻的有效位置。缺失时说明失败，不用计数、属性表或静态点位替代。

## 自定义展示与后续操作

1. 先执行 geo discover 取得本域可读类、已发布指标、已核实的来源、关联和命名条件。geo catalog 列出所有组件，geo catalog ChoraTable 等返回字段契约。用本域已启用的本体查询技能核对其他类及指标。禁止凭同名字段或取值猜测业务关系。
2. geo create '{"title":"空间分布","sources":["类名"],"app":{},"nodes":[]}' 直接分页读取本体，仅生成基础地图，图表须显式列出。已登记来源使用类名作为 id。其他来源使用 {"id":"s","type":"类名","key":"主键","x":"经度字段","y":"纬度字段","time":"时间字段"}，线面用 geometry 字段。已发布指标用 kind 为 metric 且 type 为指标 ID，仅支持已有默认参数。只有 discover 返回 zones 为 true 且用户需要历史分区时才添加 {"id":"areas","kind":"zones"}。无边界时说明限制。
3. 多图层时在 create 的 JSON 中加入 layers 数组，按从下到上顺序列出每层，例 [{"type":"Heatmap","source":"s"},{"type":"H3","source":"s","visible":false},{"type":"Point","source":"s"}]。重复来源允许。按需添加 Polygon、Choropleth（aggregate 指向点源 ID）、Quadbin、Cluster、Column、Line、Arc（需要 targetX 和 targetY）。VectorTile 和 RasterTile 仅用已授权服务 ID，来源 kind 为 tile。默认按唯一可识别的关联明细计数，按点数时设 weight 为 rows。条件高亮点可用 predicate 指定 discover 中的条件标题。可设 id、name、color、category、measure、opacity、size、label、infoTitle、infoFields（字段名数组的 JSON 字符串）。需要的图表逐项列入 nodes。也可以依据 catalog 自定义 nodes、panels、links、filterBindings。
4. 地图按 delivery 交付，编辑器正常时只给地图链接。原始 HTML 在地图的更多操作中按需查看，definition 供后续工具使用。检查 counts、layers、warnings，零条、缺失和失败必须说明。引用真实计算值，不推断原因。
5. 追问先读取上次 definition 文件。geo edit geo-编号.json '[{"op":"update","section":"layers","id":"layer0","value":{"color":"#286fab"}}]'。可改 maps、layers、nodes、controls、panels、links、filterBindings，支持 add、remove、update、move（index 从 0 起）。新增图层需 map 为 map、source、type、name。改变数据源时重新 create。每次生成新文件，勿覆盖旧文件。geo refresh 文件名 重新取数。
6. geo calc 文件名 '{"op":"regions","from":"s","to":"areas"}' 返回空间相交主键和计数。也可用 intersects 加 geometry、H3 或 Quadbin 加 resolution、hours、nearest 加 center、buffer 加 center 和 radius（米）、distance 加 a 和 b。点坐标均为 [经度,纬度]，WGS84，小时为北京时间。
7. 已打开的编辑器使用 observe_display 获取当前 editorState 和原地址，geo suggest 版本 '单项修改要求' 只提出候选，再用 present 原地址和返回的 state 送达。用户核对后在页面应用。用户只查询或要求预览时不写入。用户明确说“保存应用”“保存为应用”或“保存到数字孪生应用”时，新建用 geo create JSON --save-app，已打开地图用下述 geo commit。仅要求保存或创建草稿时，新建用 geo create JSON --draft。明确要求生成并发布到地理可视化或平台仪表盘时用 geo create JSON --publish。已打开的地图收到明确保存、发布指令时，先 observe_display，再 geo commit 当前version，用 present 在原地址传回 state，然后 observe_display 核对同一运行的 receipt。仅 success 可以声称成功，返回实际链接。没有回执时说明未确认，不得重发。禁止分配权限、修改业务数据或以旧文件覆盖手动编辑。用户说“发布到仪表盘”默认指平台左侧的原生统计仪表盘。保存应用后进入「数字孪生应用」列表，交付本轮 list 列表链接和 published 应用链接。列表没有编辑版本，修改前请从对应项继续编辑。原生发布必须先在本轮用 ontology-query 正式取数，保留一份匹配当前地图本体、筛选和口径的原始 .dataset.json，直接用 echarts 绑定该文件生成 .chart.json。保留原文件和取数回执，不重写数据集，不复制旧附件，不用手写数据或 HTML。完成取数及制图后再用 geo create JSON --publish 或当前页面 geo commit 当前version。无法核实数据口径时停止，提示从发布窗口选择正式取数会话。仅交付实际返回的 /dashboards?dashboardId= 链接，不用应用内链接替代。失败或超时核对左侧仪表盘并停止，不搜索脚本、环境或猜造命令。未明确目标或指令有歧义时先澄清。版本不可用时停止。仅无独立编辑器的旧工作台可在用户明确要求另存时给 edit、revise 追加 --draft，或用 geo save 文件名。仅在该工作台且用户明确要求发布时运行 geo publish 文件名。geo open saved-multimap-编号 重新读取旧草稿。只返回实际链接和版本。entryAvailable 为 false 表示已登记但需入口授权。未授权不要发布、分配权限或更改业务数据。

## 追问与计算（2026-12-13）

create 支持按 catalog 声明 maps、controls、panels 和 nodes。双地图给两张地图设置不同 id 和相同 syncGroup，每层的 map 指定所属地图。每侧放独立 ChoraDateRangeControl 和 ChoraFormula，日期控件用 filterBindings 的 scope 为 targets，targets 仅包含本侧同源图层和指标 id。ChoraPlayback 用 period 绑定真实时间字段，轨迹动画另需同源点层 targetLayer 及可识别同一轨迹的 track 字段。类型、状态、名称搜索、日期和数值范围依次选 ChoraCategoryControl、ChoraTextControl、ChoraDateRangeControl、ChoraNumericControl，按字段实际含义填 dimension。单日选 ChoraDateControl，拖动区间选 ChoraRange 的 measure。分类、占比和指标比较用 ChoraComparativeCategory、ChoraComparativePie、ChoraComparativeFormula，先核对分组和度量。地图对象点选后的业务操作由用户在对象详情中确认。仅有已安装并绑定 TwinCore 的对象可定位模型，不生成跳转地址或控制指令。

沿用原 definition 执行 geo revise 文件名 '把热力图改成六边形，再加一个明细表'。复杂调整用 geo edit。新文件通过校验后再作为下一轮的输入。不要迁移临时筛选条件到持久化定义。

geo calc 文件名 JSON 返回计算值。geo analyze 文件名 JSON 使用相同运算生成独立结果地图和明细（hours 除外），只交付 analyze 的 delivery 和 present.target，底图由结果页打开。返回的快照不代替原始 definition。from 和 to 均为已加载来源 ID。不得推测半径、速度、权重或统计阈值。坐标为 WGS84 经度、纬度，半径单位米，时间单位秒。

- nearestEach 逐点找最近对象，to 可选。buffers 生成半径 radius 的缓冲区几何。area、union 计算面面积或合并面。intersection、coverage、blindSpots 使用 from 区域与 to 覆盖面，若 to 是点需给 radius。ids 与 targetIds 可分别限定两侧主键。面积为平方米，coverage 为 0 到 1。合并后计算，重叠不重复累计。
- route、tour、isochrone 使用每行一个 LineString 的已验证路网。起点 startField 和终点 endField 对应几何首尾，权重 cost 为 meters 或 seconds。耗时需 secondsField。双向可按布尔列 bothField 或明确的统一 bidirectional 指定。start 是路网节点，route 需 end。tour 需 stops 和 returnToStart，最多 15 个途经点。isochrone 需 seconds，返回网络可达节点与路段，按均匀通行时间截取末段，不推测脱离道路的可达面。
- clusters 指定 radius、minPoints（含自身），使用 DBSCAN。hotspots 指定 radius、measure，返回含自身的局部 Gi* 分数，分母为零时为 null，不将分数直接表述为显著性结论。sites 在 to 候选点中按 radius 和 limit 贪心最大化 from 需求覆盖，measure 可提供非负需求权重。注明贪心方法不保证全局最优。

## 可切换双图

用户需要双图分别选择可读对象时，先核对 discover 的 paths 和 fields。对有面几何、且被带起终点的记录直接引用的对象，create 仅提供 title 与 compare。compare.source 是面对象来源，flow 是流向来源。metrics 为面记录的数值列名数组。可选 labelField 为名称列，flagField 为明确的布尔或 0/1 标志列。left、right 接受原类型的主键，允许两图选同一项，未指定的初始项按主键排序选择，仅作为预览。同步平移和缩放由请求决定。

工具按当前身份读取可选范围，两个单选控件通过主外键分别控制本图的面、起点、飞线和数值。每个指标只取一条主键记录的数值，飞线数按子记录计数。没有对应流向时该侧计数为零。引用、坐标、默认主键或指标缺失时停止。仅按整图初始值回答，勿跨对象累计。固定范围对照仍用 maps.focus。

## 进一步分析

geo discover --analysis 获取当前可用来源后，geo steps 传入单引号包围的步骤 JSON 数组，返回数值摘要、追溯和少量样本，不宣称交付地图。每步有 op 和 from（来源 type），首步之后可用 @previous 表示上一步可继续的原始对象。仅在需要多步或下列能力时使用。单步地图优先 solve。

- 只看某类 filter 用 field 和 equals，沿用原值类型。按某版范围 boundary 必须有唯一 boundaryId、versionField 和 equals。地图上突出哪些点 style 按 label、category 或 measure；只改地图外观走原编辑器。
- 从一个点找附近 radius 给 centerId、radius、excludeCenter，最近一家 nearest 用 centerId 和可选 to。每个分别找 nearestEach。范围 buffers，区域内计数 regions，覆盖 coverage，空白 blindSpots，面积 area。
- 填格或看相邻格 hierarchy 给 grid、resolution、gridAction（fill、neighbors、parent、children）。减少边界细节 simplify 需 tolerance，围出贴近点群的轮廓 concave 需 maxEdge，不冒充凸包。坐标换算 transform 只支持 WGS84 输出 EPSG:3857，不能自动纠偏。
- 选址 sites，聚集 clusters，局部高低热点 hotspots，路线 route、tour、isochrone 按 solve 同名业务条件，步骤仅使用真实编号。测距 distance 用 solve。小时分布 hours 用绑定了时间的来源。
- 读栅格值 raster、打开已有地图文件 importMap 必须在分析面板选文件。只查当前视野 query、按组汇总 aggregate、缩放时合并点 clusterTile、动态热度 heatTile、蜂窝或方格切片 h3Tile、quadTile 必须重新绑定可用服务和视野，不伪造在线结果。用户只想看普通热力图时用地图图层。
