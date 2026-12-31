# 完整 Skill 与业务域绑定

## 离线验证

以下命令在仓库根目录运行。先按首页完成构建。OP 指向按 [M1](../m1/README.md) 准备好的独立 OntoPlato 检出 e4a707320d3a393a2a44bbc13feb3441532edbf7，仅作为外部验证和导出工具使用。

```bash
L="$OP/packages/contracts/node_modules/tsx/dist/loader.mjs"
trial() { node --import "$L" docs/verification/m1/market-trial.mjs "$OP" "$@"; }
trial dist/m1/chora-{history,workspace,editor,spatial}.zip
for domain in audit-east audit-west; do
  KIT=$(cd chora && node applications/chora/market.mjs "$domain")
  trial "$KIT"
done
```

[旧包对照](control.json) 保留来源域。[东域](audit-east.json) 和 [西域](audit-west.json) 记录 M1.4 当时独立构建的七文件 Skill。M1.5 市场版增加 ontoplato.json，见[本地实测](../m15/README.md)。脚本校验 ZIP、成员及应用源码摘要，使用官方 Schema 解析合成回执，对比导出清单，拒绝错域回执，并调用官方 stage、plan 与 bindApplicationInputs。五项依赖计划中应用最后安装，站点输入仅 AGENT。另见 [组件摘要](packages.json)、[重定位一](target-2.json) 和 [重定位二](target-4.json)。M1 目录中的旧摘要为当时记录。

## 隔离站点交付流程

以下操作仅适用于已获授权的目标环境。不要将 audit 样例、合成回执或 application.source.json 直接用于站点安装。

1. 每个域在 chora 目录独立执行 `npm run market -- "$DOMAIN_ID"`，记录输出的绝对路径 KIT。不要设置旧站登记变量。将该目录中的三个组件 ZIP 与完整 Skill 作为四个市场依赖交给目标域私有市场的发布流程。发布者、版本、来源和安装授权由站点确认。同一市场不能复用同一版本号发布不同字节。
2. 先创建或选择目标域已启用的地理智能体，在 chora 目录检查预载。SITE 使用 HTTPS，密码通过交互终端输入。若返回 needs-preload，按第 5 步备份并授权后在此命令末尾追加 --apply，再只读复核 ready。平台在安装应用时检查 page-control。

```bash
npm run market:check -- "$KIT" "$SITE" "$LOGIN" "$DOMAIN_ID" --before-install "$AGENT_ID"
```

3. 取得该域四条已安装依赖记录的 JSON 数组 RECORDS，符合平台 marketInstallationSchema。META 为 marketApplicationExportRequestSchema 对象，填写 id、version、platformRange、title、description、sourceLevel 和 maintainer 的 name、contact。sourceLevel 使用 private，省略 inputs，由平台从依赖和应用源码生成。在仓库根目录执行下列命令。输出文件必须不存在。

```bash
node --import "$L" docs/verification/m14/export.mjs "$OP" "$KIT" "$RECORDS" "$META" "$OUT/package.zip"
```

4. 在目标域按官方私有市场流程安装导出的应用，选择已启用的地理智能体。平台会替换源码中的占位 ID。记录实际 APP_ID 和 AGENT_ID。站点根地址 SITE 使用 HTTPS。以下命令在 chora 目录执行，密码仅通过终端输入。

```bash
npm run market:check -- "$KIT" "$SITE" "$LOGIN" "$DOMAIN_ID" "$APP_ID" "$AGENT_ID"
```

5. 维护者须能读取交付信息或本域市场安装记录、技能文件和智能体定义。检查返回 ready 表示该智能体已预载匹配的技能。needs-preload 表示尚未预载。取得写入授权并备份原技能选择后，才可在同一命令末尾追加 `--apply`。工具会预检、复读、写入并回读，保留提示词及其他设置。不会创建智能体、导入 Skill、替换同名异域技能或自动发布。预检与写入之间仍存在并发窗口。回读不一致时先核对现场，不要盲目重试。回退时核对当前版本与备份差异，仅恢复本次修改的技能选择，市场应用和依赖按平台原有版本管理回退。

## 验证边界

离线回归覆盖身份、域、入口、会话、技能摘要、重复绑定及并发变更。实际执行解包后的 tiles.cjs components，并检查两条命令在错误域阻断，HTTP 使用本机模拟服务。没有连接线上站点、写入真实智能体或调用模型。后续本地验证范围和未覆盖项见 [M1.5](../m15/README.md)。保留原有私有构建入口 `CHORA_MAP_PROJECT="$PROJECT_FILE" node geo-agent/build.mjs "$DOMAIN_ID"`，旧登记包含 domain、owner、appId、agentId，保存在工作树外。
