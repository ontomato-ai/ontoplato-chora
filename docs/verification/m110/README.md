# M1.10 单版本安装与数据保护

## 范围

使用 M1.9 的独立 Compose 项目 chora15，固定访问本机 19315 端口。两套专用域 clean、blank 使用独立数据库中的模拟经纬度和相同的 m15site 本体。以 blank 为主域，clean 为跨域对照。所有账号从本地测试配置派生。安装及回退通过应用广场市场卡片提交，验证从库存、投影、授权和会话接口独立读取。

浏览器禁止外部请求。M1.5 的 driver.mjs 只在 Compose 内网返回固定工具调用，实际执行已安装的 tiles.cjs 并核对 ExploreReady 及生成文件。历史回放不重新发送消息。界面上的 M15 验收文字沿用已有驱动协议。这里没有模型推理或真实业务数据。

## 复跑

仅适用于尚未创建上述两个域且已具备 M1.5 本机沙箱、M1.9 私有目录挂载和三份通用平台补丁的测试环境。依赖当时单独部署的测试 Workbench。OP 指向独立平台副本。先完成仓库首页的构建与依赖安装。请勿在已跑过的域重复执行初始化、编辑或发送命令。prepare.mjs 遇到已有域或登记文件时停止。

```sh
set -e
export DOCKER_CONTEXT=colima-chora-m15
export OP="$(cat dist/m15/host.path)"
cmp docs/verification/m15/driver.mjs dist/m15/driver.mjs
docker start chora15-driver
V=docs/verification/m110
B=docs/verification/m15
for side in clean blank; do
  node "$V/prepare.mjs" "$side"
  node "$V/store.mjs" install "$side"
  node "$V/verify.mjs" "$side"
  node "$B/sample.mjs" "$side"
  node "$B/map.mjs" "$side"
  if [ "$side" = blank ]; then
    node "$B/ui.mjs" blank edit
    node "$B/ui.mjs" blank live
    node "$V/maps.mjs"
  fi
  node "$B/replay.mjs" "$side" send
  node "$B/ui.mjs" "$side" replay
done
node "$V/candidate.mjs"
node "$V/cycle.mjs" --ui
docker stop chora15-driver
```

单版本目录完成安装后，完整库存对应当前版本且没有可切换版本，卡片显示已安装并隐藏操作按钮。仍有未完成记录时，版本或摘要不符继续拒绝。对应 chora/plugin/plan.mjs 的 targets 和 plan.test.mjs。

candidate.mjs 仅在 dist/m15/m110 生成临时版本表、组件和归档。对五项分别递增补丁号，沿用同一业务实现，检查五个市场摘要均发生变化。仅向 blank 的本机私有目录追加 1.1.1。禁止将该测试包用于正式发布。已有正式版本表和公共清单保留 1.1.0。安装记录可回退，测试目录仍保留两个版本。

## 权限与证据

同域使用地图所有者、查看成员和分析成员。两位成员均先验证无权和缺字段时不可用，再关联字段策略。查看成员保持只读，分析成员获得分析权限。跨域验证双向拒绝，产品共享目录以当前域为边界，不向其他域授予本域身份。测试使用独立业务域，未修改平台跨域政策。

cycle.mjs 复用 m16/snapshot.mjs 的 snapshot，记录安装实例、输入与授权、应用入口、智能体、地图修订及配置、历史消息和产物信息。分别核对成员对象授权与有效数据权限，读取授权后实际站点编号。业务快照摘要保存在 dist/m15/m110，执行失败时以最终目录、当前库存及授权回读为准，不直接重装。两位成员的临时授权在 finally 中分别撤销。

## 实测记录

2026-12-31 本地证据在 dist/m15/m110。首域 clean 初次安装的五次 apply 均成功，卡片在无相邻版本时误报恢复包缺失。readback.log 已独立核实实例与绑定。修复后构建 chora15/fe:m110，第二域 blank 在零库存下点击一次安装，install2.log 记录五次 200 且刷新仍为 1.1.0。verify2.log 核对完整 Skill、应用与智能体。before-replay.png、../clean-replay.png、../blank-edit.png 和 ../blank-live-member.png 为页面证据。底图外网被隔离，首次读取未生成的编辑历史、刷新偏好、命令轮次和会话图片文件出现 404。

首轮升级后，验收进程出现 UND_ERR_SOCKET，未取得连续快照，已在 finally 回读撤权，单独核对版本和地图后回退。后续改用异步子进程等待浏览器，具体断连原因未单独复现。旧测试检出的外部依赖链接失效后，已在独立副本按 pnpm 锁文件恢复依赖。将只读快照抽到 m16/snapshot.mjs，原 transition.mjs 继续导出相同接口。复跑前重新授权，初始快照与首轮相同。rebuild2.log 验证原交付链，重新生成的 blank 域 ZIP 与实际安装包逐字节一致。

最终 cycle.log 中升级和回退各有五次成功写入。before-digests.json、upgrade-digests.json、rollback-digests.json 逐字节一致。两个域的五项实例、绑定、草稿、发布地图、会话、成员权限检查通过。主域浏览器保存后草稿 v3 与发布 v1 的标题分别核对。upgrade-replay.png 和 rollback-replay.png 为相同历史会话的回放。两位成员撤权后均无法再读正式投影，测试字段策略关联已解除。已停止固定响应驱动，保留测试域和地图。npm test 通过 340 + 887 项，538 模块无依赖违规。未做公网发布、模型推理或授予外域用户本域角色。
