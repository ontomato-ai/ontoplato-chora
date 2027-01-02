# 托管域组件包原实例升级预检返回 403

[English](platform.md)

## 影响和复现范围

官方原版 OntoPlato 5.1.0 开发构建 dffdf34b9849（ARM64）上，有市场变更权限的管理员升级已有托管域组件包时收到 HTTP 403 OBJECT_FORBIDDEN。两个组件分别验证 2.18.3 ↔ 2.18.4、1.46.250 ↔ 1.46.251，四次均拒绝。以下为共用授权路径的分析，其他构建和其他原因的 403 需单独核实。

## 最小复现

1. 在隔离域通过市场安装一个包含组件的域组件包。确认账号有市场变更权限，记录原安装实例。
2. 准备同市场产品标识、同包名、保留原组件标识的新版本，确保载荷摘要有效，无依赖冲突。
3. GET /api/market/installations 获取库存。POST /api/market/inspect 识别目标 ZIP，确认根产品身份和版本。
4. 用相同 packages 文件及 request 字段提交 multipart POST /api/market/preflight。请求使用 upgrade、原 instanceId 和目标 artifact 的 id、version。无需调用 apply。比较前后库存。
5. 在另一独立域先安装新版，再对旧版执行同样的预检。合法归属应获得计划或明确的兼容性问题，普通编辑仍须遵守权限限制。

## 定位与建议

DomainComponentPackageService.prepare 第 151 行检查已有安装成员时传入空实例，第 143 行属于删除分支。正式写入第 296 行传入安装实例。AuthorizationService.decidePackageMemberEdit 经 JdbcAuthorizationStore.deniesPackageMemberEdit 调用 MarketInstallationStore.blocksProductWrite，托管归属与写入实例不同即阻止。空实例无法匹配原安装。文件位置见英文版。

建议由平台维护方评审以下通用处理。

- 在市场服务端依据当前账号与域解析原安装。核对产品类型、市场产品标识、包名、原版本、实例及唯一归属。不能单凭客户端提供的实例号放行。
- 仅对托管升级在 Workbench、内部契约和数据引擎的预检链路传递已核实的实例。保留成员鉴权、内置对象限制和正式写入时的所有权复核。
- 测试合法双向变更、无权限用户、错误实例、跨域、错包、过期版本、多个归属、普通编辑、新装、删除及预检后归属变化。成功路径需确认实例、引用和授权保持不变。

本记录未修改平台，也未向上游提交问题。复现无需扩大权限、卸载重装或对特定插件放行。
