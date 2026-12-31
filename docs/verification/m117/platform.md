# Stock market component preflight / 原版组件预检

Observed on unmodified OntoPlato 5.1.0 development build dffdf34b9849 (ARM64). No platform changes were made.

| Managed component | Installed | Synthetic target | POST /api/market/preflight |
| --- | --- | --- | --- |
| chora-history | 1.0.11 | 1.0.990 | 403 OBJECT_FORBIDDEN |
| chora-editor | 2.18.3 | 2.18.990 | 403 OBJECT_FORBIDDEN |
| chora-workspace | 1.46.250 | 1.46.990 | 403 OBJECT_FORBIDDEN |

In an isolated domain with a complete installation, prepare a private test package with the same product identity and an incremented version in both manifests. Inspect each archive, then request upgrade preflight using the existing installation instance and the inspected artifact. Compare the installation inventory before and after. The three independent probes did not call apply. The inventory was unchanged.

该构建的 DomainComponentPackageService.prepare 对已有成员调用 requireEditAll(subject, members, null)，正式写入使用 installationId。参考 ADR-004 和 ADR-005。插件已提交原实例标识，无法在客户端补齐平台内部的预检上下文。建议平台维护方分别验证合法托管实例、错误实例、跨域与普通编辑的授权语义。不要通过放宽用户权限或卸载重装规避预检。平台修复后仍须复测组件内容改变的升级、回退和数据保护。
