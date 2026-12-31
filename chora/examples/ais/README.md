# 地理 Chora · 芬兰湾 AIS 船舶动态

示例使用本地样本。部署前请自行核实目标域、数据授权及采集任务。

## 本地 HTML 示例

直接用支持 WebGL 2 的桌面浏览器打开 `Chora-AIS.html`。第一次打开使用内置样本。默认视角为赫尔辛基与塔林之间的芬兰湾。选择“全部船位”可以查看本批次更广的覆盖范围。地图、观测和分析组件都能离线打开。

## 操作

- 搜索 `MYSTAR` 或 `276859000`，点击船舶，再点“放大航迹”。拖动底部时间轴或播放快照。时间均为 UTC，帧按采样顺序播放，间隔不等。相邻船位之间没有插值。
- 图例筛选船型，下拉框筛选航行状态及相对该帧的报告时效。箭头优先表示对地航向，缺失时用艏向。圆点表示自报锚泊或系泊，菱形表示方向未知。绿色为货船，红色为液货船，蓝色为客船。船名、目的地、状态和航速为上游报告，可能有缺失、过时或矛盾。
- “仅列出视野内”只控制左侧列表。搜索、导出和“Chora 分析”跨视野应用当前筛选。分析页用原生图例配色，可以点条形图筛选，矩形圈选核对总数、分类与明细。返回主图时保留主图原有条件，分析页选择不写回。
- “在线更新”向 [Digitraffic](https://www.digitraffic.fi/en/marine-traffic/) 的 `/api/ais/v1/locations` 与 `/api/ais/v1/vessels` 请求近 24 小时的结果。每次取完等 60 秒再请求，最多两个并发读取，超时 15 秒。失败保留上次成功数据，页面可重试。回放、切换到分析、隐藏页面会停更。在线新增最多保留 60 帧在本页内存，重开后恢复原样本。在线与内置航迹分开，不跨这两组连线。

## 数据和口径

固定样本于 2026-12-29 09:23:53 至 09:36:22 UTC 取得 11 批船位。该时段为接口快照的时间范围。每帧包含各船最后一次报告，因此部分报告早于首帧。按 MMSI 和报告毫秒去重共 4,786 个观测，覆盖 791 个常规船台编号。598 个编号有多个报告时刻，其中 591 个出现坐标变化。坐标变化可能包含定位抖动，无法据此判断实际作业或完整航路。结果来自 `audit.mjs` 和 `counts.json`。

末帧原始 790 条，排除两个以 111 开头的航空器编号，保留 788 个常规 MMSI。719 个匹配到静态资料，其中有未报告有效船型的记录。未匹配的 69 个保留位置。614 艘在该帧之前 30 分钟内有报告。未核实全海域覆盖率或专业精度。

| 文件 | 用途 |
|---|---|
| `positions.geojson` | 末帧船位，WGS84，经度在前、纬度在后，单位为度。对地航速为节，方向为度 |
| `tracks.geojson` | 有坐标变化的单船采样连线。每个顶点与 `reportedUTC`、`sogKn` 同下标 |
| `frames.json` | 全部快照，`time` 为响应的 `dataUpdatedTime`，`reported` 取 `properties.timestampExternal`，`metaTime` 取资料的 `timestamp`，统一为 Unix 毫秒 |
| `chora-map.json` 与 `chora-snapshot.json` | 末帧的 chora-map-v1 声明及分离的数据集，可分别传给 Composer 的 plan 和 snapshot。没有生产本体绑定 |
| `source/`、`provenance.json` | 两批静态资料与 11 批船位原始响应，接口地址和 SHA-256。初始资料供前 10 帧关联，末帧用结束时另取的资料。静态资料时间单独显示 |
| `counts.json` 与 `browser-checks.json` | 固定样本核对和单次浏览器交互实测。在线检查结果会随时间变化 |

[ITU 船台标识说明](https://www.itu.int/en/ITU-R/terrestrial/Pages/by-categories-faq.aspx?categorizedby=17)用于区分普通船台和航空器。样例按九位数字且首位为 2 至 7 筛选，未核验逐船注册信息。依据 [USCG AIS 字段说明](https://www.navcen.uscg.gov/ais-class-a-reports) 和 [船型码表](https://navcen.uscg.gov/sites/default/files/pdf/AIS/USCG_Encoding_Guide_7_1_26.pdf)，102.3 节、360° 对地航向和 511° 艏向作为缺测，102.2 节显示为下限。60–69 为客船，70–79 为货船，80–89 为液货船，31、32、52 归为拖轮及拖带。此分组供本例展示。

## 实现与复验

本例直接复用项目的 `src/multi/state.mjs`、`features.mjs`、`page.mjs` 和 `src/basemap.mjs`。船位图叠加按方向绘制的船形图标。分析页用 Chora 原生 Composer 渲染快照、图层、工具、联动条形图、总数和明细。组件由示例代码显式组合，没有调用模型，未写入任何平台域。

在 `chora` 目录安装依赖并执行 `npm run build` 后，再运行下列命令。将 OUT 指向含有 source 目录的交付目录。构建还需要该目录内的 `source/tiles.json` 和 `source/tiles/`。浏览器测试通过 PLAYWRIGHT_MODULE 指定本机 Playwright 的 index.mjs，默认离线。加 `--online` 会另做一次真实读取。

```sh
node examples/ais/build.mjs "$OUT"
node examples/ais/audit.mjs "$OUT"
node --test examples/ais/ais.test.mjs src/multi.test.mjs src/playback-link.test.mjs src/geo-effects.test.mjs
npm run architecture:check
node examples/ais/browser.mjs "$OUT"
```

## 署名与限制

AIS 数据由 [Fintraffic / digitraffic.fi](https://www.digitraffic.fi/en/marine-traffic/) 提供，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可使用。已按 MMSI 关联、筛选、去重、标记缺测、按船型分组并连接采样点。参见[使用条款](https://www.digitraffic.fi/en/terms-of-service/)。数据按现状提供，限演示和分析参考，不用于航行或避碰。

底图采用 [OpenFreeMap](https://openfreemap.org/) 的区域离线瓦片，© [OpenMapTiles](https://www.openmaptiles.org/)，数据来自 [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。瓦片只覆盖样例及周边，芬兰湾局部精度较高。未使用 MarineTraffic 的船位、用户资料或图形资产。
