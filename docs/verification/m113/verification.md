# M1.13 原版验证记录

## 环境

2026-12-31。复用当前仓库管理的 chora12arm，网关仅在本机 19327。docker ps 确认 gateway、workbench、data-engine、agent-runtime 均为官方 ghcr.io/ontomato-ai 镜像，标签 5.1.0-dev-ci50766328930.1-gdffdf34b9849-arm64。包生成和解析使用本机 dist/stock12/host 的导出工具。未使用带补丁的 chora15 或混合构建作为原版通过证据。没有调用模型。

## 验证与复核

- 在该实例新建 retain 隔离域。使用按域 1.2.1 包原生安装五项，不启用商店扩展。使用 W1、W2 两站点数据创建并发布两张地图，各在浏览器编辑保存。工具与域登记仅留本地。安装记录见 dist/m15/m113/install.log，地图及页面见 map.log、map2.log、edit.log、edit2.log。
- 两轮应用重装见同目录 cycle.log 与 repeat.log。第一轮草稿和正式版为 [3,1,3,1]，编辑历史 [2,2]。浏览器追加编辑后第二轮为 [4,1,3,1]，历史 [4,2]。逐条核对旧记录仍在，另一张地图及两张正式版投影均未变。每轮核对四依赖实例、智能体定义、八文件预载、应用绑定和重试回读。第二轮另建空会话，重装前后会话响应摘要一致。仅测空会话，不覆盖带消息的回放。截图 dist/stockarm/retain-edit.png。页面地图允许本地数据，未验收联网底图。
- 两轮均由测试工具为一名查看成员建立授权。应用重装后原生保留 3/8 项，按新清单恢复并校验 8/8。成员可读 W1、W2，异域拒绝。最终撤销测试授权并验证拒绝。未覆盖全组织授权或所有个人文件。
- dist/m15/m113/upgrade.log 为 trial 域原生预检，未执行 apply。1.2.0 的 ZIP 与追加 1.2.1 后目录中的旧文件经 cmp 核对一致。历史包未变化无需升级。若出现 403 请保留原版本，不要继续部分升级。
- 两次 npm run package 后分别执行 npm run release:offline，外层 SHA-256 均为 13ff870703b81a8a235a04ff8ed320ca3a48eb8a65605104ba1be8345b075e92。校验方法见双语 README。三个组件共 25 个文件与新装私有包逐文件一致。按域 Skill 有额外的 tiles.cjs 和 ontoplato.json，geo.cjs 与 SKILL.md 也与通用版不同。dist/m113/retain-new 和 trial-new 分别保存本地新装和升级目录，private 子目录禁止对外提供。

## 只读复核

仅适用于既有本机环境，需有 dist/stockarm 中已准备的 retain.kit、retain-new、两张地图和日志，以及导出工具及其依赖。从仓库根目录执行以下命令。默认仅登录、读取和预检，不执行卸载。

```sh
export OP="$PWD/dist/stock12/host"
node --import "$OP/packages/contracts/node_modules/tsx/dist/loader.mjs" docs/verification/m113/cycle.mjs
```

带 --apply 的开发入口只用于一次性实验，存在 snapshot.json 会拒绝再次运行。不要删除快照强行重跑。完整授权流程仍依赖隔离域测试夹具。中途停止时保留原归档、快照和新实例登记，先核对库存与数据，禁止再次卸载。recoverApplication 可对已确认的新实例补齐缺失日志，权限和会话仍需单独复核。没有生产自动恢复入口。

## main 建议

目前限候选验证。稳定版仍需可支持组件升级、回退和完整卸载的官方构建，并验证整组切换、非空会话与多人权限。主分支发布前单独核对历史平台补丁与本机路径的公开范围。此次离线 ZIP 使用固定文件清单，不包含源码树或验证脚本。
