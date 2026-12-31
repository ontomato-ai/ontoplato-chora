# M1.9 本地交付与恢复

## P0 版本与平台

由用户确认采用建议坐标。发布者 ontomato-ai，应用和完整 Skill 均为 1.1.0，历史 1.0.10，编辑器 2.18.1，工作区 1.46.238。兼容范围 ~5.1.0，实际平台基线 e4a7073。版本来源为 chora/plugin/versions.json。1.0.0、1.0.1 沿用同域旧 ZIP。新版在“我的地图”支持标题多关键词检索，空格分隔，词序不限。

- 公开构建路径采用 chora/、widgets/、chora-react.mjs。旧地图协议、历史样本、第三方色带及署名保留。见 plugin/release.test.mjs。
以下为历史隔离环境记录。平台改动与镜像部署脚本不随 Chora 交付。原版限制见 [兼容性说明](../m113/README.zh-CN.md)。

## P1 发布

从仓库根目录开始。OP 为已准备依赖的独立平台路径。OLD 为相同域的原始双版本目录，OUT 为新的绝对路径，ROOT 为本地目录根。新域没有旧归档时省略最后的 OLD 参数，仅发布 1.1.0。严禁用新域成品覆盖存量域。

```sh
cd chora
npm run package
npm test
KIT=$(node applications/chora/market.mjs "${DOMAIN_ID:?}")
npm run plugin:pack -- "$KIT" "${OUT:?}" ontomato-ai "${OLD:?}"
node plugin/publish.mjs private "$OUT" "${ROOT:?}" "$DOMAIN_ID"
node plugin/publish.mjs public "$OUT" "$ROOT" "$DOMAIN_ID"
cd ..
node docs/verification/m19/publish.mjs "$OLD" "$OUT"
node docs/verification/m19/rebuild.mjs "$KIT" "$OLD" "$OUT"
```

最后两项为有旧版本时的临时目录测试。发布工具按目录加锁、校验历史前缀与文件摘要，先追加 ZIP，再原子替换单份清单。两份清单独立发布，中途出错需核对后重跑。异常退出遗留 .publish-lock 时先确认没有发布进程。签名、跨域共用安装包和公网分发均未实现。公共清单只含 id、publisher、version、platformRange，要求市场读取权。原生单包公共源与此清单分开，隔离环境仍显示原生源连接告警。

## 页面复跑

使用 M1.8 的 shop 域、地图、快照和 1.0.1 库存。在 docs/verification/m19 下运行，浏览器只允许本机站点。先发布旧目录并运行 node isolation.mjs 2，再追加新目录并运行 node isolation.mjs 3。两次目录查询之间检查容器 ID。后续步骤如下。

```sh
node ui.mjs before
node ui.mjs interrupt
node ui.mjs resume
node --import "$OP/packages/contracts/node_modules/tsx/dist/loader.mjs" verify.mjs upgrade
node ui.mjs rollback
node --import "$OP/packages/contracts/node_modules/tsx/dist/loader.mjs" verify.mjs rollback
node ui.mjs upgrade
node --import "$OP/packages/contracts/node_modules/tsx/dist/loader.mjs" verify.mjs upgrade
```

interrupt 保存恢复单，在 ZIP 下载阶段模拟断网并验证另一窗口无法重复操作，刷新续做，首项成功后关闭上下文。resume 在新的浏览器进程中登录同账号，导入恢复单并确认，只应写余下四项。恢复单没有登录凭证，含内部标识，请私下保管。无恢复单、数据漂移或未知混合状态应停止，由管理员核对。恢复单不涵盖首次安装。正常升级和回退各检查五次写入。verify 与 M1.8 基线比对实例、授权、输入、应用入口、智能体、地图和已有会话。此域未专门创建成员授权或历史对话用例，不能替代 M1.7 双域测试。

## 本地证据

2026-12-31，测试环境为 chora15，证据目录 dist/m15/m19。未调用模型。

- iso.log、iso3.log 和 isolated-zip.log 记录原两版与新增版本，发布前后比对 workbench 容器 ID 一致。其他域读取私有目录和 ZIP 返回 404，普通成员均为 403，非法文件名 400。公共目录在另一域仅返回四个字段。pub.log 与 rebuild.log 验证拒绝截断、重复发布、归档损坏、单版与三版链中的五个产品一致。
- 首轮在宿主目录移动后，恢复阶段写入四项，刷新返回 EPERM。重建挂载后 final-first-check.log 核实五项一致。复跑 final-rollback.log 和 final-rollback-check.log 验证五次回退和业务快照。final-interrupt.log、offline.png、partial.png 与 final-resume.log 记录并发阻止、下载中断、首项提交后关闭以及新进程恢复剩余四项。final-resume-check.log 确认升级后五个实例、授权、绑定、草稿与发布地图和基线一致。rollback-map.png 与 resume-map.png 对照同一地图，搜索“监测站 shop”在 1.0.1 无结果，在 1.1.0 命中。
- testfinal.log 记录 340 + 886 项通过，538 个模块无依赖违规。平台 Vitest 9 项、分层 5 项、路由 ESLint 和 Workbench tsc --noEmit 通过。未跑平台全量回归。1.1.0 新装仅核验打包，页面安装沿用 M1.8 用例。未测试两台物理机并发写入、首次安装跨设备续做或真实公网源。
- 1.1.0 复跑 node docs/verification/m15/ui.mjs shop live，live19.png 显示两个模拟点位，live19.log 记录两个 canvas。刷新偏好文件仍返回 404，和 M1.8 一致。浏览器禁用外网，在线底图不可用。
