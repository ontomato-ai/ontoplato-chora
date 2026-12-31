# Chora P0 隔离回归

在 chora 目录执行 `npm run package`、`npm test` 和 `node ../docs/verification/p0/browser.mjs`。浏览器脚本使用本机 Chrome，以 Playwright 拦截网络，用合成站点和保存图驱动真实 ExploreCard、design、Composer 和 healthView。无外部站点、模型、数据库或平台写入。截图只用于检查过渡状态和监控，不验证底图内容。

- 首次历史卡片显示时，业务分页读取 0 次。随后一次展开新增 1 次业务分页、1 次对话回执、1 次私有文件目录读取、0 次图片下载。受控暂停业务响应时显示 [保存图](transition.png)，后方控件 inert。放行后显示 2 个实时对象。额外 30 次收起与展开逐次检查相同增量、过渡图移除和快照文案。
- 本次本机 30 轮点击进入 load 至下一动画帧挂载记录，中位 19 ms，P95 24 ms，最大 31 ms。按排序后向上取整分位。计时含脚本等待过渡层的时间。未测公网耗时、瓦片完整绘制或线上长稳。没有相同环境的旧版性能基线。
- 收起后延迟响应不会重开应用。已显示历史图后改为受限数据权限再次展开，过渡图和原缩略图均未出现，允许的当前行可正常显示。
- [监控](health.png) 中 3 次请求、31000 ms 为模拟失败回执，非线上事故时间。examples/ais/server.test.mjs 在 HTTP 边界注入读超时、连接超时、流式读取异常、限流、TLS、HTTP 和格式错误。失败不进入本体读写。task-health.test.mjs 验证仅提取白名单原因，恢复状态仍由原监控逻辑计算。
- npm test 两组 340 和 915 项通过，架构检查 538 个模块无违规。生成动作 main.py 与 fintraffic.py 在临时目录使用 query_runtime 接口类型桩和 types-requests 执行 mypy --strict 通过。未验证真实平台的异常传递。
