# Chora 时空地球验证版

在 chora 目录使用仓库锁定依赖，执行 sh examples/globe/prepare.sh。首次准备从 npm 获取 cesium@1.124.0，复用 dist/globe 的校验归档。执行 python3 -m http.server 18372 --bind 127.0.0.1 --directory ../dist/globe/site 后打开 http://127.0.0.1:18372/ 。仅限本机验证，不依赖在线底图、平台账号或模型服务。ZIP 解压后也可在 index.html 所在目录启动同一静态服务。
执行 node --test src/multi/globe.test.mjs 和 node examples/globe/check.mjs [Chromium可执行路径]。后者需要本地服务。截图在 dist/globe。

## 组装
entry.mjs 在本机示例中挂载 Chora Composer 的 globeReplay 插槽。仅外部刷新、纯快照、非平台成员和非项目工作区适用。ChoraGlobe 注入原有 state 并在二维使用 MapCanvas，三维使用 CesiumJS。新插槽不更改地图配置协议。未安装到市场，未在现有用户业务地图上启用。
## 数据与资产
- quakes.json 为 https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson 原始快照，日期取 metadata.generated，事件取 properties.time。按 UTC 回放。右侧显示整个窗口的 M ≥ 4.5 索引。橙色圈仅表示选中，非影响范围。NASA Visible Earth Blue Marble 2004 年 8 月 world.topo.200408.3x5400x2700.jpg 取自已有本机素材，二维转换成墨卡托影像。
- vendor/gev 取自 https://github.com/bilawalsidhu/gods-eye-view/tree/28debdaf2fba6f00ca866d9ebac1ea18cbed5c73 。源路径 src/geoDistance.js、public/models/README.md、public/models/fleet/aircraft/a320.glb、public/models/fleet/ships/container_ship.glb 及 LICENSE。保留原始 MIT 声明。README 为上游模型总说明，仅引入上述两款模型。
- 民航和货船为模拟，行程、速度、显示高度、模型大小均用于视觉验证。真实地震数据与模拟行程之间无因果含义。未引入上游在线追踪服务。
