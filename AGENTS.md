# ontoplato-chora

## 角色
维护 OntoPlato 地理插件源码与离线交付验证。
## 目标
按用户要求独立迁移现有 Chora，核对 1.46.233 及后续已发现版本。
## 范围边界
所有会话统一在当前 `ontoplato-chora` 仓库开发 Chora。续作先用 `git rev-parse --show-toplevel` 和 `git status --short` 核对位置及已有改动。不要按会话、版本或验证任务另建、复制或重新克隆 Chora 工程，也不要按历史记录重建旧目录或软链接。

OntoPlato 源码仅供查阅。不得修改、打补丁、复制进 Chora 交付物或提交到 GitHub。历史验证中使用的平台补丁仅说明当时的验证条件，不授权后续会话修改平台。

不改原项目和线上环境，不调用模型。M1.7 仅在独立本地测试平台副本验证通用预检补丁，见 ADR-005。M1.8 的目录接口和市场挂载位置也仅部署在独立副本，见 ADR-006。M1.9 使用 chora/plugin/publish.mjs 分离公共版本信息和私有归档，恢复单仅用于已有实例的版本切换，见 ADR-007。
M1.11 仅在 retain 域执行应用重装，见 ADR-009 与 docs/verification/m111。卸载补丁仅在临时源码副本测试。
M1.12 的五项重装仅限 vault 测试域，见 ADR-010 和 docs/verification/m112。保留现有平台只读约定。
## 成功标准
独立检出构建与测试、版本差异和官方离线探针见 docs/verification/m1。完整现场等价仍待验证。
## 架构约定
沿用 chora 现有分层。src 保存地图与分析逻辑，applications/chora 组装面板，portable 提供查看器，geo-agent 构建 Skill。守卫为 .dependency-cruiser.cjs 和 npm run architecture:check，覆盖范围见 package.json。未引入 LangChain。
市场交付使用 npm run market 和 npm run market:check，具体契约见 ADR-002 和 ADR-003。隔离域安装和升级使用 npm run market:local，见 ADR-004 和 ADR-005。按域组合交付使用 npm run plugin:pack 和 chora/plugin/versions.json。导出工具和探针使用指定的外部检出，见 docs/verification/m18。
## 禁用清单
用户要求保留原环境。禁止从构建脚本写入平台、提交站点凭据或将测试身份用于发布。
## 可复用资产
仓库根目录下的 `.local-reference/OntoPlato/` 是本机只读参考快照。整个 `.local-reference/` 由本机 `.git/info/exclude` 排除，禁止强制添加。提交前用 `git diff --cached --name-only` 核对暂存清单，确认不含平台源码和本地归档。

workbench/build.mjs 生成目录，src/compatibility 保存旧契约，applications/chora/installation.mjs 校验安装归属。
## 确定性边界
版本、摘要、授权对象由代码核对。智能体建议不构成权限或发布依据。
## 降级约定
错误身份阻断授权。跨域 Skill 未验证前停止安装。未验证真实模型不可用时的现场行为。
## 关键约束
保留旧回归与授权校验。禁止记录登录凭据。面板大小由 applications/chora/panel-size.mjs 检查。
## 项目约定
命令在 chora 运行。dist 是本地输出，站点登记保存在仓库外。
## 启动顺序
M1.14 在 chora 内运行 npm run release:offline 和 node plugin/check-release.mjs。候选以对应提交的 CI 产物为准。详见 ADR-013。
M1.13 在 chora 内运行 npm run package、npm test 和 npm run release:offline。仅 docs/verification/m113/cycle.mjs 使用已由 chora15 接管的原版专用域，默认只读核对。见 ADR-011 与 docs/verification/m113/verification.md。
本地集成验证优先复用现有环境。从仓库根目录进入 `dist/m15/deploy/`，执行 `docker --context colima-chora-m15 compose -p chora15 ps`，再检查 `http://127.0.0.1:19315/api/health`。环境不可用时先查现有配置和服务状态，不默认新建环境。验证脚本需要 `OP` 时，按对应验收说明核对仓库根目录的 `dist/m15/host.path`，不要指向只读参考快照。

统一使用 `chora15` 开发验证，目标为同一构建的官方原版 OntoPlato，固定镜像摘要，不打平台补丁。迁移状态见 MEMORY.md，验收前不得把旧环境作为原版通过证据。日常验证复用现有域，恢复演练或破坏性测试确需隔离时才使用临时资源，记录用途和清理范围，不另建工程或常驻环境。

`chora15` 已切换到官方原版 OntoPlato。统一使用 19315 和数据库 19432。实际挂载的 `restore15-jan1-*` 是正式外部卷，禁止按名称当作临时卷清理。保留 dist/stockarm 内的域登记、验证脚本与证据，禁止另起旧部署。

按 README.md 安装两套锁定依赖，npm run package 后运行 npm test。官方兼容性验证另见 docs/verification/m1。本地集成验证见 docs/verification/m15、docs/verification/m16、docs/verification/m17、docs/verification/m18、docs/verification/m19 和 docs/verification/m110。
