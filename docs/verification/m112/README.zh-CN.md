# M1.12 五产品保留数据重装

[English](README.md) · **简体中文**

2026-12-31，在当前仓库管理的 chora15 环境新建 vault 隔离域。1.2.1 为本地候选，工作区 1.46.249、编辑器 2.18.3、历史读取 1.0.10、Skill 1.2.1。初装使用浏览器商店，卸载和重新安装使用原生市场 API。未连接线上，未调用模型。

## 实际结果

| 阶段 | 本机证据，均相对 dist/m15/m112 |
| --- | --- |
| 空域初装 | store.log 五次 apply 200，刷新后仍为 1.2.1。vault-install-result.png |
| 数据准备 | map.log、edit.log、replay.log。两个合成站点，草稿、正式地图、固定驱动调用已安装工具产生会话成果 |
| 备份 | backup.log、snapshot.json。查看 8 项、分析 10 项，均能读取 W1 和 W2，不能读取私有草稿。原会话留在平台，快照保存摘要用于比对 |
| 卸载 | uninstall.log。应用卸载后临时解除原智能体的 Skill 引用，删除 Skill。按修订条件移除已归档的分析投影、正式地图和草稿。随后移除工作区、编辑器、历史组件，库存回读为 0 |
| 自动恢复 | restore.log。按原归档依次装回历史、编辑器、工作区和 Skill，绑定原智能体再装应用。按原逻辑 ID 恢复地图，按新应用 ID 恢复编辑日志及分析标记。原应用、面板和投影授权在校验后按新清单映射 |
| 独立复核 | verify.log、readback.log、draft.log、member.log、history.log。五个实例均已更换，原智能体定义摘要一致、完整 Skill 预载、原会话消息和工具成果通过。两种权限及跨域拒绝通过。restored-journal.png、../vault-live-member.png、../vault-replay.png |
| 不等价项 | 草稿存储修订由 3 重置为 1，原一条编辑日志的内容、时间和原编号保留。修改后的草稿和发布地图内容分别核对。未验证跨修订引用长期一致性 |

## 本地命令

仅限当前工程的专用测试样本。先按 AGENTS.md 检查本机服务和 host.path。已存在的 vault 域应只执行 verify 或 probe。probe 只读探测五项卸载能力。无通用修复的环境预期在组件上拒绝请求。

```sh
export OP="$(cat dist/m15/host.path)"
node --import "$OP/packages/contracts/node_modules/tsx/dist/loader.mjs" docs/verification/m112/cycle.mjs verify
```

首次实验使用 m110/prepare.mjs vault、m110/store.mjs install vault、m110/verify.mjs vault 和 m15 下的 sample、map、ui edit、replay send。发送前核对仅存在内网固定工具驱动。准备好会话后再运行 cycle.mjs 的 seed 模式，创建两位专用用户。已有成员用 backup 模式。首次准备时会话尚未就绪，备份因缺少 session.id 停止，等待真实工具回执后重做备份，没有重复授权。

在具备平台能力的专用空域首次实验中，使用相同 loader 依次运行 uninstall、restore 和 verify。卸载默认先生成或核对快照。恢复命令自动完成五项安装、原智能体绑定、数据与授权恢复。安装进度写入 restoring.json；中断后先核实实际库存、实例和原快照，不可直接重复卸载。已存在的编辑文件不会被覆盖。权限或实例变化时停止。根目录下的 dist 不入库。

## 边界

本次仅验证一张地图、一个所有者的编辑文件、一条会话和两种单成员专用策略。未覆盖组织共享、多地图、其他人的应用文件、跨客户端并发修改或任意步骤崩溃。没有开放正式商店卸载按钮。读写均通过本机平台 API。脚本不是生产备份工具。浏览器完成断言与截图后，部分 Node 进程没有自动退出，已结束本次启动的残留进程。

通用变更沿用 M1.11 单独整理的组件卸载预检修复。使用临时测试镜像期间，预检从 403 变成真实的 OBJECT_IN_USE，解除引用后逐项预检通过。不修改原工程和在线环境，不将本次结果作为未修改官方版本的兼容证明。详情见 [ADR-010](../../adr/ADR-010-五产品保留数据重装.md)。

## 环境还原复核

恢复测试前的 chora15/be:m17 和 chora15/fe:m110 镜像，Compose 覆盖配置与测试前逐字节一致。健康检查正常。recheck.log 再次通过五个实例、数据、原绑定和多用户校验。只读 probe.log 在组件预检返回 403 OBJECT_FORBIDDEN，说明卸载能力依赖测试镜像中的通用修复。整组前置探测在首次完整演练之后接入卸载入口，已用还原镜像验证拒绝，未再次执行删除。verified-test.log 为 340 + 922 项，零失败零跳过。
