# 地理 Chora
## 术语表
工作区版本指 chora-workspace 组件包版本。面板修订指平台登记的 revision。二者独立。通用 Skill 与附带 tiles.cjs 的站点 Skill 区分交付。
## 同义词集
地理 Chora、Chora Geography 是 applications/chora/build.mjs 中的本地化名称，不能据此判定安装身份。
## 实体定义
应用由 appId 标识，入口由应用、workbench 和路径标识。面板与投影使用宿主登记 ID。正式地图组件声明为 chora-editor:ChoraPublishedMap。地图配置与数据源协议沿用 portable/protocol.mjs 和 src/multi/model.mjs。
## 不变量
公开包与私有登记分离。旧域、会话和轮次以摘要核对，摘要不能代替身份和授权。测试夹具使用合成编号。见 ADR-013。
M1.13 仅重装应用时保留原地图投影及宿主修订，四项依赖实例保持不变。离线候选文件名不构成市场版本。见 ADR-011。
授权以当前域、访问者和真实投影为准。历史页面同时匹配路径、pageKey、会话与智能体。见 applications/chora/access.mjs、history-reader.mjs。
## 关系与引用规则
一个工作台入口引用其面板，面板成员引用目标投影。重定位从 manifest.members 取 ID，不能按投影顺序推断。见 installation.mjs。市场应用的 publishedMap 成员用于查看器依赖登记，实际地图使用域包组件 ID，详见 ADR-003。
市场交付要求应用的 chora-spatial 引用、Skill、智能体预载及当前用户属于同一业务域。以 namespace.domainId 和当前身份核对，见 portable/market-binding.mjs 和 applications/chora/market-agent.mjs。市场版通过 ontoplato.json 声明 page-control，在安装应用前预载。旧的六文件通用包不包含会话制图入口。
市场产品用 instanceId 关联安装实例，版本及市场内容摘要用于识别交付物，归档文件摘要另行核对。回退沿用原实例，见 docs/verification/m16/guards.mjs。
隔离平台在域组件升级预检中按域、包名和托管产品类型查找唯一安装记录，核对实例、产品及原版本后检查成员编辑权限。仅限 ADR-005 的测试补丁。
插件版本由 chora/plugin/versions.json 定义，等于组合中的应用版本。每个版本锁定三个组件和完整 Skill 的版本。域和发布者限定可用目录，原生产品身份与安装实例沿用平台登记。见 ADR-006。
## 状态机
沿用原工作台会话切换与恢复流程，见 sessions.mjs、session-sync.mjs 及其测试。M1 不新增地图业务状态机。
商店卡片按五个产品的域、标识、版本和摘要计算未安装或完整版本。仅允许相邻版本切换。完整安装且没有相邻版本时显示已安装，无切换动作。恢复记录指向缺失的版本或不匹配的归档摘要时停止。混合状态可凭同账号同域匹配的本地记录续做。已有五个实例且缺少本地记录时，可导入切换前保存的恢复单。仅接受原实例、原绑定、目录摘要和相邻版本写入顺序均匹配的部分结果，需再次确认。首次安装不支持通过恢复单换设备续做。见 chora/plugin/plan.mjs。
M1.12 的本地重装演练从五项完整安装到零库存再恢复五项。应用和安装实例 ID 改变，地图逻辑标识不变，存储修订重新计数。编辑日志保留旧编号，不据此推导新投影的修订。见 ADR-010。
## 规则清单
ADR-030，主图层 presentation 可选 immersive（单球面查看时辅助组件悬浮）或 dashboard（保留常驻布局）。仅适用于 globe、fleet、voyage、follow、tour。未设时单球面查看优先悬浮，明确的主图表或分栏保留。编辑、自由画布及多地图沿用原布局。无人值守等业务意图允许模型选 tour，不强制开启。浮窗默认明细排除船位内部采样列，保留明确指定的显示列。见 geo-agent/map-scene.mjs、src/multi/globe/presentation.mjs。
ADR-026，tiles.cjs 新建图层的可选 scene 取 flat（二维）、globe（球面）、fleet（三维船模）、track（二维船位回放）、voyage（三维船位回放）、follow（近景跟随）或 tour（自动运镜）。船位回放需唯一可用的有序采样列，末点与各行位置一致。自动船型依据可读船舶标识与类别码，示意见 ADR-024。配置只记录字段与视角，选中目标不代表业务排名。未指定场景的旧附件沿用原设计。见 geo-agent/map-scene.mjs 与 src/multi/globe/voyage.mjs。
原 ADR-245 规定按同一可见范围和授权字段补全统计、分布、明细，见 geo-agent/map-report.mjs。M1 未变更该规则。
1.1.0 的地图标题搜索按空白分词，忽略大小写，所有词都须出现在同一标题。仅筛选已有可见记录，顺序不变。见 applications/chora/map-search.mjs。
M1.11 覆盖分析兼容同源、无额外筛选的自动计数、分布和明细组合。需求占比仍按原始行和距离分组计算，不使用报表结果重复计数。见 portable/coverage.mjs、coverage-report.test.mjs。
## 口径定义
平台船舶图层按来源主键识别船舶，samples 指定授权的采样列，每条采样为 [UTC 毫秒, 经度, 纬度, 可选航向, 可选航速]，同船时间严格递增。以各船采样时间并集为帧，统计和筛选读取当前帧，图形仅在相邻帧均有该船时插值。样本 fintraffic_ais_20261229 使用快照时间、真北顺时针度数和节，791 为全时段不同 MMSI 数，当前帧数随时间变化。详见 ADR-019 与 chora/src/multi/globe/voyage.mjs。
芬兰 AIS 编辑器回放使用 Fintraffic / digitraffic.fi 历史快照（CC BY 4.0），以 MMSI 标识船舶。时间轴为 UTC 快照时间，属性与统计取游标所在帧，船位报告时间取 reported。图形仅在相邻快照均有船位时按快照时间线性插值，缺帧断开，未外推。三维船模为类别示意，自动模式按 ship-types.mjs 的 AIS 船型码匹配，未匹配时使用通用船体，尺寸、外观不代表实船。自动运镜按当前可见船位选船，不改变快照或数据来源，见 ADR-024。三维 zoom < 10 显示全时段发光航迹，近景及二维描绘游标前连续航迹和当前插值段。光晕宽度按屏幕像素显示。缺船、超过配置间隔或 AIS 位移跳变的航段断线，原点保留。全时段轨迹不参与当前帧计数。海面与船尾浪花为视觉示意，建筑按底图属性拉伸。整日样本口径、覆盖变化及断线规则见 ADR-020。卫星影像拍摄时间与 AIS 报告时间相互独立。见 ADR-017 和 chora/src/multi/globe/ais-clock.mjs。
地球验证版按 USGS metadata.generated 前 24 小时回放，时间为 UTC，地图只显示游标时刻及之前的地震。右侧 M ≥ 4.5 为全窗口索引，自动联动阈值 M ≥ 5，均为演示设置。民航与航运模拟行程按大圆分段等距采样，非观测。见 chora/examples/globe/README.md。
P0 采集失败回执的 attempts 统计主来源实际发起的请求，预算不足未发起不计。elapsedMs 从主读取开始到失败，含退避，不含后续写入。最近失败原因取监控窗口中最近一次失败的计划执行，不改变断档和恢复判定。见 ADR-008。
刷新单位为秒。面板按 0、10、30、60、300 处理，0 为手动。跟随发布设置与个人偏好区分，见 applications/chora/panel.mjs、portable/author.mjs。
## 时效约定
早期发布比对至 1.46.238 回执。M1.11 另核对原工程本地 1.46.248 归档记录，未核对真实站点当前状态。
