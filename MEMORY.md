# M1
## 待办
ADR-053，继续定位同标签高频刷新渲染器崩溃、全新标签页从解码到出图的额外等待和成员复核长尾。仍须用原版 fjord 双账号同时验证首图与立即展开各 <1 秒。恢复草稿和复杂应用完整画面未覆盖。
待平台评审 ADR-005 至 ADR-007 涉及的三份独立补丁。后续单独验证原生仪表盘、定时任务和联网底图。
M1.12 后续需验证多地图、组织与多人文件、修订号连续性、中断恢复，以及正式商店保留数据入口。
## 阻塞
M1.13 同构建原版三个组件卸载预检均为 403，Skill 被引用，1.2.0 到 1.2.1 工作区与编辑器升级预检为 403。尚无原版整组升级回退、完整卸载重装及多人非空会话恢复通过证据。
按域构建已在两个本地业务域验证。未打补丁的 e4a7073 上三个域组件包升级预检均返回 403 OBJECT_FORBIDDEN。独立副本已解除此阻塞。DomainComponentPackageService.prepare 以空实例检查现有成员，市场托管写入要求原实例，见 ADR-004。
M1.11 三组件卸载预检 403，Skill 为 OBJECT_IN_USE。独立通用补丁仅在临时副本测试，未部署。
## 进行中
本地测试服务保留，未操作线上环境。本轮按用户要求不调用模型。
## 已完成／变化
- 1.2.25 修复重新登录时已排队的 markCards 访问空节点。原版 lumen 复查历史、授权与重新登录后的跨标签缓存，见 docs/verification/conversation-globe/README.md 和 applications/chora/turn-scroll.test.mjs。
- ADR-054。lumen 1.2.20 经 1.2.23 升到 1.2.24，普通成员重开历史地图、跨标签读取公开卫星缓存、场景播放和授权撤回通过。原有数据按三账号比对，见 docs/verification/conversation-globe/README.md。
- ADR-053，原版 chora15 fjord 通过原生入口安装 1.2.21，历史 1.0.25、工作区 1.46.264，保持编辑器 2.18.9 与 Skill 1.2.13。按成员授权行与应用组件重绘预览，点击独立取数并复核。主线组合 1.2.22 仅构建。见 docs/verification/mobile53。
- ADR-049、051、052。1.2.20 汇合 1.2.13–18 的历史预览与工作区改动。官方原版 lumen 经 1.2.19 升级，三账号资产复核、admin 历史重开、场景播放及跨账号授权撤回通过。复打包摘要与验收安装包一致，详见 docs/verification/conversation-globe/README.md。

- 1.2.12 lumen 已按授权迁入 DeepSeek Flash。lumenAnalyst 和 admin 在同一业务问句下实际各 1 次选中 tour，856 条 AIS 记录复算、历史刷新、会话隔离、场景授权回放与撤权通过。见 docs/verification/conversation-globe。

- 4a3f86d 的 1.2.11 完整包复现 SHA-256 7c423ddce01172d65d1cd0b355fda92fee66f0a4b400f4fbcf5629685e899824。1.2.12 同步服务使用镜像和独立卷，见 ADR-050。原版 lumen 重试及 opal 空域一次安装均通过，双普通账号完成 AIS 场景保存、授权播放与撤权。

- 1.2.11 安装器接管、组件授权同步和清理见 ADR-048、docs/verification/conversation-globe。fjord 普通账号升级前后 46 条非空会话一致，15 个旧包均有策略引用并被官方拒绝卸载，保留。

- ADR-045。auris 官方原版从 1.2.8 升至 1.2.9，三组件自动版本化、应用及 Skill 原位升级。普通账号实测非空历史会话、发布地图、场景回放和授权，复打包同版核验后仍为 8 项。见 docs/verification/conversation-globe/README.md。
- ADR-043。官方原版新域 solis 从零安装 1.2.7，工作区等三个组件不变，应用与 Skill 升至 1.2.8，成员场景与角色授权保留。最终完整 ZIP 在另一空域 auris 经 node install.mjs 安装并同版复核，两个普通账号实测 V1 保存重开、授权回放及撤销。见 docs/verification/conversation-globe/README.md。
- ADR-041，19315 fjord 应用 1.2.7-assets.4，chora-workspace-synced，本地 chora15-scene-acl 19316。普通账号保存 AIS V2、公开历史事件 V4、双源 V1；新对话修改、快照切换、双源定时读 2 次、用户与角色授权及撤权实测。用户授权跨服务重启仍有效。原 37 个会话核验通过，包含调试共新增 5 个。证据 dist/stockarm/upgrade/{durable,dynamicui,fusionedit,syncededit,syncedfinal,syncedpack}.log。chora 内 package、test 358 和 1010 通过。
- ADR-039，19315 fjord 应用 1.2.7-assets.1，工作区 chora-workspace-assets。左栏我的场景、个人版本文件、示意缩略图、编辑事件、按本体字段生成、限时只读授权。原 35 个会话和 6 个投影回读一致，新增两次 DeepSeek Flash 分析。阻断会话详情读取后两个独立资产均可播放。历史示例 V1 增加备注事件到 V2、恢复后为 V3。单版本资源读取 200，撤销后 403。chora 内构建和两组测试 358、1005 通过。证据 dist/stockarm/upgrade/{assetsui,assetslive,assetsafter,sharecheck2,assetfinaltest}.log 及 asset-versions.jpg（仅本地）。
- ADR-038，19315 fjord 官方原版现用应用 1.2.7-story.5，chora-workspace-timeline 1.46.254，原应用升级，保留旧包。新增 public_exercise_events_24b 示例与成员只读策略。fjordAnalyst 新建 3 次 DeepSeek Flash 分析，原 32 个会话摘要和投影核对一致。我的地图 → 场景推演已保存芬兰 AIS 和历史事件两个场景，验证编辑、重开、跳转、巡游。chora 内 npm run package 与 npm test 通过（358、1002，架构无违规）。本机证据 dist/stockarm/upgrade/{timelinepack,timelineui,timelinefinal,studiogrant,timelinegrant,timelineretire}.log 和场景截图。
- ADR-037，19315 fjord 原应用经官方市场切换至 1.2.7-story.2，工作区 chora-workspace-recap 1.46.254，取代 orbit 绑定。按 ADR-035 保留旧包。fjordAnalyst 从我的地图打开联合利剑—2024B，验证五节点、切层、倍速至 40 秒、重播与退出。32 个原会话摘要和投影一致，授权按原始基线加单项工作区 USE 单独核对。证据 dist/stockarm/upgrade/{recapdata,recaprights,recapauto,recappack}.log 与 story*.jpg（本地）。chora 内 npm run package、npm test 通过。没有逐帧核验参考视频。
- ADR-035，接管后 19315 fjord 已通过官方市场在原应用切换新版工作区，绑定 chora-workspace-orbit。原 28 个普通成员会话逐个核对，新增 4 个。旧包原地升级 403 仍存在。勿按标准五项覆盖此域。详情见 docs/verification/conversation-globe/README.md、dist/stockarm/upgrade。
- ADR-034，fjord 普通账号 DeepSeek Flash 共 9 次真实会话，8 份产物经新构建复算。编辑器与工作区预检 403，旧版无法重开新航空方案，已恢复 1.2.7-scene.1 并回读摘要。未发布。见 docs/verification/conversation-globe/README.md 与 dist/stockarm/mobility。
- fjord 跨本体真实验证见 docs/verification/conversation-globe/README.md。航空、配送停靠、园区巡检共 6 个独立 DeepSeek Flash 会话，首轮出图 4 个，纠错后累计 5 个。巡检表格 columns 校验仍失败，未观察到飞机或车辆实体模型匹配。
2027-01-01 ADR-031，官方原版 19327 fjord 在原实例更新 chora-spatial 至 1.2.7-scene.1，普通成员已能调用 DeepSeek Flash。巡演刷新后自动展开并推进到第 3/246 帧，收起 16.5 秒后缩略图仍可见。已实看单船跟随和两张二维图。npm run package、npm test 353 + 982 项通过，567 模块架构检查无违规。见 dist/stockarm/scenes/ 下 test.log、ui*.log、results.json 和截图。未发布。
2027-01-01 已完成官方原版环境迁移。chora15 使用官方 ARM64 dffdf34b9849 同构建摘要及 restore15-jan1-* 正式外部卷。保留原版 61 个会话、342 条消息、51 个产物、5 个停用触发器；旧库 10 个会话归档，未导入。vault 新装、两份 AIS 数据、三张地图和普通成员权限复验通过。聊天及向量配置回读，未调用模型，语音转写仅归档。旧主库、原版、混合版已分别备份和恢复核验，仓库外的备份目录中有恢复说明和浏览器证据。清理后健康接口 200、六域各五项安装、样本编辑保存重开通过，fjord 三维刷新已验证。移除旧部署和临时自动任务，工作记录任务保持 ACTIVE。arm12-health、arm12-fixture、chora-mapqa 仍被 31 份配置引用，保留在主网络并维持停用。验证入口见 docs/verification/m15/local.mjs、access.mjs。
2026-12-31 Chora 1.2.6 新域五项安装完成，普通成员按已有真实方案复算 856 艘、刷新已发布地图通过。新域真实会话受 HTTP 422 MODEL_NOT_CONFIGURED 阻塞。原开发域两个历史会话展开、收起、刷新缩略图复验通过。npm test 353 + 979 项通过，架构检查 565 模块无违规，离线包核对 11 个成员。分项证据与限制见 docs/verification/conversation-globe/README.md。
2026-12-31 ADR-030，chora15 本地 vault 域原实例升级至 workspace 1.46.252-ais.18、editor 2.18.4-ais.18、history 1.0.12-ais.15、spatial 1.2.1-ais.15，应用仍为 1.2.1。admin 单独补会话地图使用权。DeepSeek Flash 新会话选择全天 856 艘、tour 与 immersive，原始入参与附件及复算摘要一致。首次提交的浏览器监听超时，后续用同一原会话实测自动展开、跟随、环绕、切船、浮窗、收起再开和刷新恢复，无另存地图。见 dist/ais-local/member/{check-artifact,tour-check,tour-accept}.log。npm run package、npm test 353 + 978 项通过，565 模块架构检查无违规；npm run market -- check-conversation 已核四个归档和应用源码摘要。见 dist/ais-local/agent/{test18,market18}.log、docs/verification/conversation-globe。未在全新平台安装，未发布。
2026-12-31 ADR-026。vault 原实例升级 editor、workspace、history、spatial 至 ais.14，见 dist/ais-local/agent/{install14,history14}.log。测试脚本 make.mjs 指定目录检索词，以原话走 sceneChoices、discoverFields、design、choose，saveNew 写入新私有地图“芬兰湾 · 船队航迹巡游”并更新至 v2，旧图仍为 v4。实测自动飞入、跟随、环绕、切换目标、全船和二维往返，见 revise.log、ui14.log、step5-14.jpg。npm run package、npm test 通过（351 + 971，无架构违规）。本次用户授权的 DeepSeek Flash 真实会话仍未验证，当前环境没有 OPENAI_API_KEY，测试域只有 fixture，未更改模型配置。
2026-12-31 见 ADR-024。本地 vault 的 chora-editor 2.18.4-ais.12 和 chora-workspace 1.46.252-ais.12 已在原实例升级，原芬兰湾 AIS 草稿 v4 及其他已核对修订保持不变。11 个船模核对 Git blob 与解码后网格。实测全球、进入海域、跟随、环绕、换船、跳过缺测、停止和二维往返，以及四种其他船模和港口近景。证据 dist/ais-local/cine/{assets.log,meshes.log,revision.log,check12.log,ships12.log,step3-12.jpg,tug.jpg}。npm run package、npm test 通过（351 + 964，架构 562 模块无违规），见 dist/ais-local/package12.log、dist/ais-local/cine/test12.log。未变更智能体或调用模型。
2026-12-31 见 ADR-020。vault 原地图 v3 → v4，原表保留，当前来源 fintraffic_ais_day_20261229。24 小时窗口 246 帧、856 艘、150390 个样本，末段只覆盖芬兰湾局部。已核对 4 个长间隔和 72 处异常跳变断线。原实例 chora-editor 2.18.4-ais.9、chora-workspace 1.46.252-ais.9，实测全时段航迹、海面、尾浪、楼体、跟随环绕、首尾、二维切回及重开。证据 dist/ais-local/day/{stats.log,continuity.log,revision.log,check9.log,open.log,orbit9.jpg,fleet9.jpg} 和 dist/ais-local/apply9.log。npm run package 与 npm test 通过，348 + 945 项，无依赖违规（559 模块）。短时补采已停止，未部署到其他域或线上。
2026-12-31 本地 vault 原实例 chora-editor 2.18.4-ais.7、chora-workspace 1.46.252-ais.7 已升级，芬兰湾 AIS 草稿保持 v3。卫星与地形、全船、近景点船播放、全球和二维见 dist/ais-local/{apply7.log,orbit7.log,board.log,boardverify.jpg,coast7.jpg,fleet7.jpg,planet7.jpg,flat7.jpg}。npm run package 和 npm test 通过（345 + 938 项，557 模块无依赖违规），见 package7.log、test7.log。未修改平台或线上环境。
2026-12-31 按 ADR-019 在本机 chora15 的 vault 域升级原市场实例 chora-editor 2.18.4-ais.4、chora-workspace 1.46.252-ais.4。该域原无芬兰 AIS，新增本体 fintraffic_ais_20261229 和“芬兰湾 · AIS 船舶回放”私有草稿，平台回读 791 条逐船采样序列，UI 保存至 v3。新浏览器及同页经“我的地图”重开恢复 09:31:23 UTC、SUOMENLINNA II、跟随与三维。其他已核对投影修订不变。证据 dist/ais-local/{apply4.log,verified.log,reopen4.log,from-directory.jpg,old-globe.jpg}。npm run package 和 npm test 通过，344 + 938 项，架构 555 模块无违规。未发布或修改平台源码。
2026-12-31 编辑器 MapCanvas 支持二维与球面切换。芬兰 AIS 归档 11 帧、791 个不同 MMSI、按 MMSI 与 reported 去重 4786 条。examples/ais/editor-build.mjs 直接组装 Composer，见 ADR-017。npm run package 与 npm test 通过，342 + 936 项，架构检查 550 模块无违规。Playwright 验证编辑、筛选、显隐、时间轴首尾、跟随、切换保留时间与选船，见 dist/ais-qa4.log、dist/ais-editor.jpg、dist/ais-ship.jpg、dist/ais-world.jpg。仅本地快照，未部署。
三维地球本地验证入口见 chora/examples/globe/README.md 和 ADR-012。npm run package、npm test 复跑通过 342 + 930 项，架构 547 模块无违规。浏览器二维切换、图层时间保持、客机与货船跟拍、事件定位及窄屏检查见 dist/globe/check.log 和截图。未部署。
2026-12-31 已调整自动任务，先检查开发状态及迁移条件。已备份数据库、三项服务持久文件、部署配置及五个回滚镜像。pg_verifybackup 通过，隔离副本切回原镜像后，9 个域各 5 项安装，快照、成员权限和跨域拒绝检查与基线一致。证据在本机仓库外的 chora15-original.oPW6pJbf 目录（checksums.json、baseline.json、trial-rollback.json）。这是在线演练备份，正式切换前须重新备份。
M1.14 已核实 M1.13 提交 5f3c2ac 的 GitHub Actions 第 12 次运行成功。公开候选改用 1.2.2-rc.1，保留旧包。见 ADR-013、docs/release 和 chora/plugin/check-release.mjs。
2026-12-31 M1.13 在官方同构建 dffdf34b9849 隔离域验证五项新装和两轮应用重装，两图修订保持，浏览器再次保存 v3 至 v4。查看授权由原生保留 3/8 恢复至 8/8 后验证撤权，第二轮空会话摘要一致。npm test 340 + 928 项通过，538 模块无违规。双语离线候选连续两次构建摘要一致。详见 docs/verification/m113/verification.md 与 ADR-011。
2026-12-31 已将开发与历史会话统一到当前仓库。网关已在本仓库 `dist/m15/deploy/` 重建，保留原数据卷和其他服务。可用 `docker --context colima-chora-m15 inspect chora15-gateway-1 --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}'` 核对工作目录。环境说明见 `docs/verification/m15/README.md`。

2026-12-31 独立打包、干净检出 npm test、官方组件解析、两组重定位和市场规划完成。证据见 docs/verification/m1。
M1.4 公开构建入口迁入 chora 和 widgets。干净检出 npm run package、npm test 通过，340 + 868 项，架构检查 536 个模块无违规。官方双域导出、绑定和反例见 docs/verification/m14。
M1.5 本地双域安装、预载、沙箱工具制图、地图编辑保存发布、历史回放和授权撤权完成。npm run package、npm test 通过，340 + 870 项，537 个模块无依赖违规。复跑见 docs/verification/m15/README.md。
M1.6 本地单命令安装并复跑。应用 0.0.1 → 0.0.2 → 0.0.1、Skill 0.0.2 → 0.0.3 → 0.0.2 均经过原实例验证。东域升级期间保留成员授权，回退后复核地图与会话，两域历史可打开。npm test 通过 340 + 875 项，537 模块无依赖违规。范围见 docs/verification/m16。
M1.7 在独立平台副本验证市场托管预检修复，五项预检通过。trial、west、east 已按原实例升级五项并回退，西域升级版和回退版都能回放旧会话。东域对象与数据权限在两端校验通过。试验域重复回退未写入。见 docs/verification/m17。
M1.8 在 shop 独立域浏览器商店页面完成安装 1.0.0、升级 1.0.1、回退 1.0.0，刷新后按库存核对。保存及发布两个模拟监测站的地图，三阶段快照一致。详见 docs/verification/m18。
M1.9 使用 1.1.0 和原有两版归档。发布前后容器 ID 相同，目录和 ZIP 跨域访问均为 404，普通成员访问私有目录和 ZIP 均为 403。单版重建、双版追加和复用归档的五项内容一致，见 docs/verification/m19。
M1.9 商店复跑 1.1.0 → 1.0.1 → 1.1.0，回退写五项，升级在首项成功后中断，另一个浏览器进程导入恢复单续做四项。两端均通过 M1.8 快照比对，搜索结果随版本切换。npm test 通过 340 + 886 项，详见 docs/verification/m19。
M1.10 两个本机空域安装 1.1.0，修正单版本商店状态后在第二个空域验证一键安装和刷新。三个和两个模拟站点按域隔离，浏览器编辑草稿至 v3，正式版仍为 v1。两域均完成固定脚本驱动的真实 Skill 制图和页面回放。见 docs/verification/m110。
M1.10 blank 域私有演练 1.1.0 → 1.1.1 → 1.1.0，另一个域保持 1.1.0。复跑期间双向隔离、只读与分析用户授权、会话回放均通过，三个阶段业务摘要完全相同，最后两位成员均已撤权。测试版未进入正式版本表。npm test 通过 340 + 887 项，538 模块无违规，见 docs/verification/m110。
P0 历史过渡图、同次展开共享读取、采集失败分型与监控展示已在独立仓库验证。证据与截图见 docs/verification/p0。未部署。
M1.11 对照本地工作区 1.46.248 补齐采集提醒、诊断、巡检和快照工具，修复自动报表导致覆盖关联缺失。npm test 340 + 917 项通过。专用域两轮应用卸载重装，地图和会话摘要未变，恢复日志和成员授权后验收撤权。详见 docs/verification/m111。
M1.12 本机 vault 新装 1.2.1，带预检修复的临时镜像实际移除五项至零库存并恢复五个新实例。复核原智能体、会话消息、工具成果、编辑日志、查看 8 项、分析 10 项授权和跨域拒绝。npm test 通过 340 + 922 项，详见 docs/verification/m112。英文首页与 README.zh-CN.md 互链。
## 关键决策
ADR-030，按工作台实际成员识别会话投影，实时结果和最新沉浸式历史直接展开，普通历史保留卡片。布局与运镜分别由 presentation 和 scene 声明。
ADR-020 保留 v3 旧来源和新增的整日来源，后续环境迁移需保留两者。整日线与游标统计分开，跨范围变化在原地图时间轴说明。
ADR-019 在地图定义中保存球面视图及点图层的船模、轨迹、时间轴与跟随设置。用原修订检查和本体权限，历史行不随配置保存。本地 vault 新增芬兰 AIS 地图须纳入 ADR-016 接管前的保留清单。
ADR-017 将投影和回放整合到同一地图，保留原图层与筛选链路，避免两套引擎重复维护编辑状态。
ADR-010 只允许专用样本保留数据重装，原智能体和会话留在平台，保护快照不入库。
2026-12-31 用户确认所有会话只用当前 Chora 工程，避免代码分叉和重复部署。OntoPlato 源码只读参考，不修改、不提交到 GitHub。本机快照在 `.local-reference/OntoPlato/`，已用 `git check-ignore -v .local-reference/OntoPlato/README.md` 核实本地排除规则。参考快照与 `dist/m15/host.path` 指向的验证副本用途不同，见 AGENTS.md 和 ADR-001。

统一复用当前仓库和 colima-chora-m15 上的 chora15（http://127.0.0.1:19315/）。官方原版不打补丁，优先隔离域，不另建常驻环境。旧测试数据完整备份后按价值选择迁移。

ADR-008 限单次展开、同账号同域同资源共享，不改 OntoPlato。未推进需要平台改造的 P1。
ADR-007 采用独立目录和手动保存恢复单，公共清单不含域标识或私有 ZIP。
ADR-006 用一个按域版本目录和插件卡片管理五个原生产品，保留商店原有权限与安装记录。
ADR-005 仅在隔离平台副本传递并核验托管实例，联合升级使用兼容两端的应用，恢复旧应用前先恢复依赖。
ADR-004 使用商店原实例升级和旧包回退，禁止以卸载重装规避托管检查。
ADR-003 先预载支持 page-control 的 Skill，查看器经投影登记，托管应用缺少 delivery 时核对市场安装输入。
ADR-001 固定本地构建资产，保留原平台和现网。
ADR-002 在导出前按目标域构建，不改平台，不重写市场归档。
ADR-009 保留被引用依赖，应用重装的恢复脚本限本机专用样本。
## 坑点清单
- 发布图可能低于已选包的矢量起始级别，选中状态不能证明瓦片已读。src/basemap.mjs 在该范围展示内置概览，放大后按实际请求检查瓦片。
- 旧会话无命令文件时读取返回 FILE_NOT_FOUND，成员直查管理权限返回 MANAGEMENT_FORBIDDEN。先看完整目录，再按用户身份选择受限预览。组件安装的 OBJECT_FORBIDDEN 属于独立的升级预检。
- 并行构建可改变共享 dist/m1 组件，导致同一版本产品摘要漂移。复打包使用原验收构建目录和组合包摘要，见 plugin/release-install.mjs。
- 场景授权面板需要先初始化版本引用。旧事件版本可能缺少 tour，按已有关闭语义处理。DeepSeek 可能在唯一 JSON 代码块后追加说明，scene-revision.mjs 只解析单个候选并校验，多个候选拒绝。
- 首帧 RAF 时戳可能早于初始化 performance.now()，负偏移会导致采样索引越界并中断播放。scene-replay.mjs 限制帧差下界，scene-data.mjs 限制时钟范围，scene-store.test.mjs 覆盖首尾越界。
DeepSeek Flash 曾把 scene、presentation 或 fleet 放进 view，导致 configureLayer 通用校验失败。新工具入口按 ADR-031 处理可确定归位并保留更正记录。新会话若在 fields 后以 Connection error 停止且无 design 调用，应单列连接失败，不能据此判断选图。
2026-12-31 首次 1.2.6 CI 在 npm ci 失败。本地已有 node_modules 时构建可通过，但 @deck.gl/mesh-layers 声明 9.4.3 与锁文件实际 9.4.2 不一致。按实测版本统一为 9.4.2 后两套 npm ci --dry-run 通过，见 dist/stockarm/ci-{check,corrected}.log。
对话有正文无地图先查 conversationMap 投影，不能只看 historyReader 或正式地图可用性。普通成员权限清单查询的 403 会使截图降级，和会话投影 403 分开判断。展开后无三维控件再查 explore-design.mjs 的 boardPreview 是否跳过 map.mjs 中的 earth.attach。见 ADR-030。
当前 MapLibre 监听注册返回订阅对象，不可链式调用 map.on(...).on(...)。本地 orbit5.log 报错后改用单独注册并在销毁时逐项解绑，见 globe/surface.mjs 与 voyage.test.mjs。
同页打开地图目录只卸载 MapCanvas，Composer 中的回放时钟和临时镜头仍存活。src/multi/map-surface.mjs 在目录收起地图时经 layer-clocks.mjs 暂停并恢复已保存的回放参数，重挂按原计划取景。详见 dist/ais-local/reopen4.log。
地球验证版 Chromium 软件渲染曾出现帧缓冲报错，改为直接创建 Cesium 模型并关闭动态环境贴图后复测未复现，底层原因未证实。见 chora/src/multi/globe/earth.mjs。
压缩完整面板会改写独立回放依赖的函数和状态名。保留函数名和回放所需绑定后，restore-text、session-purpose、panel-size、sessions 共 15 项通过。
M1.12 组件引用阻止卸载。先核对快照、按修订移除测试投影，重装后重建投影。原草稿 v3 重建后为 v1，日志原编号仍保留。临时镜像验收不代表官方原版通过。
单版本目录完成安装后无相邻版本。原卡片将空操作列表误判为恢复包缺失，即使五次 apply 已经成功。先回读库存与绑定，避免重装。见 chora/plugin/plan.mjs 的 targets 和对应测试。
M1.9 旧打包逻辑会根据是否有旧目录决定 Skill 注释和应用兼容范围。现由版本表决定产品内容，旧目录仅决定前驱和复用归档。用 m19/rebuild.mjs 对照。
运行中移动 Colima 的宿主机挂载目录会导致目录刷新 EPERM。保留卷并重新挂载，回读五个实例后再决定是否续做。
原生“从文件安装”入口不能直接处理组合 ZIP。使用已部署的私有目录和扩展卡片。升级、回退时不要覆盖目录中的旧归档，新增版本构建可传入旧目录原样复制。

原版应用依赖旧版本，依赖仍在新版时预检原版应用会收到 MARKET_INPUT_UNAVAILABLE。回退按 Skill、工作区、编辑器、历史组件、应用执行。见 docs/verification/m17/plan.mjs。
市场 checksum 带 sha256 前缀，校验市场内容与归档字节时须分别核对。组件预检错误并非由普通成员的地图权限引起，不能通过增加成员授权解决。
带数据读取的查看器不能挂在面板组件槽上。仅核对离线规划无法发现默认智能体回调检查。市场版的归档声明和域内投影组件 ID 不同，见 portable/viewer-id.mjs。工作区保存草稿直接提交，确认对话框仅适用于其他对应模式，见 portable/author.mjs。
旧工作区脚本的 1.46.73 与发布归档不一致。以发布回执和 ZIP 成员摘要为准。旧 check-bundle 预期未覆盖 ADR-245 自动生成的统计，已核对完整输出。
旧版本检查只接受纯数字版本，会把本仓库编辑器候选版误判为不支持选择器。portable/editor-version.mjs 和 market.test.mjs 仅识别本仓库候选版。安装回执缺少 title 时平台默认以市场 ID 显示，验证时保留该字段。
重装改变应用标识，原 8 项查看授权只剩 3 项。测试日志须以二进制请求体和 If-None-Match 写入新应用，校验策略后再恢复授权。见 m111/reinstall.mjs 和 rights.mjs。
## 评测基线
- ADR-053，mobile53/results.json，同页经空白页重进，各取前 24 轮，1.2.17 → 1.2.21 双达标管理员 18 → 23，成员 3 → 17。管理员首图中位数 419 → 473.5 ms。连续刷新发生渲染器崩溃，不能将存活样本当成完整通过。
2027-01-01 fjordAnalyst 同域同模型独立会话。固定 4 问按题核对附件摘要、授权数据复算和场景。修复前首次设计通过 2/4、最终 3/4，修复后首次设计通过 3/4、最终 3/4，另 1 次连接失败独立重试成功。修复后共 4/5，不推断总体成功率。样本与限制见 docs/verification/conversation-globe/README.md。
P0 本地 Chrome 合成实时站点展开 30 轮，挂载中位 19 ms、P95 24 ms、最大 31 ms，见 docs/verification/p0。线上长稳及实际故障原因 unknown。
本轮仅工程回归，未调用生产模型。双域样本为 sample.mjs 的合成点位，专业准确率和性能基线 unknown。
## 需要确认
用户已同意 ontomato-ai 和 1.1.0。本轮只做本地交付。公网发布和站点试装范围尚未确定。
