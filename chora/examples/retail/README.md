# sample-domain 商业网点智能选址 · 管理员操作单

2026-12-15 更新。目标域原六张表已安装，另已接入需求服务流向。下方一次性安装步骤仅供新环境使用。执行原六表卸载前，先检查并解除新增视图依赖。不要在现有域重新导入全量模型。

### 需求服务流向增量

[flow.sql](flow.sql) 为 800 米 B＋H 演示方案新增一个视图，和原建表脚本分开。仅在核实业务 schema、六表内容与专用只读角色后，以单一事务执行并校验。角色 `chora_demo_retail_reader` 需要底层表和视图的 SELECT 权限。该视图按调用者权限执行。只增量登记 [model.mjs](model.mjs) 中的 `flowDelta`，通过本体接口逐字段比较新视图，并核对原有类和关系。安装与回退证据见 示例说明。

目标域已执行 [flow-all.sql](flow-all.sql)。111 个方案有 108 个产生新增流向，3 个现状方案为零。600、800、1,000 米三组各 37 个方案，分别有 1,463、1,629、1,317 条流向。网格可能出现在不同假设方案中，统计时应先指定方案。核对原样本要限定 `WHERE plan_id = 'R800_BH'`，再按 `site_id` 分组统计行数及 `sum(demand_day)`，预期 B 为 27 个网格、2,114 单/日，H 为 28 个网格、1,053 单/日。

全方案增量依赖单方案视图。调用方须先核对原定义、版本、六表、只读权限并保留恢复副本，在事务中替换视图，以 [check-flow.mjs](check-flow.mjs) 的独立球面弦长算法核验每条记录和各方案的未覆盖需求。无需修改原本体或重新导入数据。现有目标域勿重复执行。验收和恢复步骤见 [ADR-071](../../docs/adr/ADR-071-全方案流向与独立双图选择.md)。

请仅在独立的演示业务库中使用此示例。

2026-12-14 已通过建模接口在该域登记 6 个对象类型、53 个属性、6 条关系。本体增量清单 `ontomap.delta.json` 仅供核对。无需重复建模、导入全域、安装组件或修改智能体。所有商圈内的业务数据均为演示模拟，采用 WGS84。此次未包含校园数据。对话模型由域负责人另行配置。

## 一次性安装

1. 解压后核对 `SHA256SUMS`（若随发行包提供），例如在包内执行 `shasum -a 256 -c SHA256SUMS`。确认业务库为 UTF-8，安装账号有新建 schema 权限，已有备份或可恢复快照，并留存原适配器参数。连接凭据由现有安全配置提供。以下示例使用已由管理员核准的 libpq 连接环境。仅在隔离 PostgreSQL 18.7 实测，无需 PostGIS。
2. 在同一目标库执行下列命令。首条输出应为目标业务库名和空的 schema 查询结果。如已有同名 schema，先做核对，勿覆盖已有数据。安装脚本在一个事务中创建 6 张表、主外键并写入 749 行。自检失败整笔回滚。重复安装会报错退出。

```sh
psql -X -v ON_ERROR_STOP=1 -c "SELECT current_database(), to_regnamespace('chora_demo_retail');"
psql -X -v ON_ERROR_STOP=1 -f 01_create_and_seed.sql
psql -X -v ON_ERROR_STOP=1 -f 02_verify.sql
```

3. 按平台权限流程给实际查询角色授予该 schema 的 USAGE 和 6 张表的 SELECT。脚本不创建角色，也不改变现有角色权限。进入 **系统设置 → 连接 → 数据适配器 → PostgreSQL**，配置该域的业务库，连接测试成功后保存。示例 URL 为 `jdbc:postgresql://<主机>:<端口>/<业务库>?currentSchema=chora_demo_retail`。已有查询参数时用 `&` 追加。如有其他已用 schema，请保留现有搜索路径并核对是否有同名表。详见 [pgJDBC 的 currentSchema 说明](https://jdbc.postgresql.org/documentation/use/)。凭据只填在平台安全配置处。
4. 用平台查询角色、相同搜索路径验证下面的无前缀查询。再在本体对象页打开“候选网点”和“选址方案”，查看 8 个候选、111 个方案及 `R800_BH` 对应的两条明细 B 和 H。只需回传核验输出或脱敏错误，不发送连接串或凭据。

```sql
SELECT p.id, p.site_codes, p.gain_day, p.rent_month,
       string_agg(c.name, '、' ORDER BY c.id) AS sites
FROM retail_plan p
JOIN retail_plan_site m ON m.plan_id = p.id
JOIN retail_candidate c ON c.id = m.candidate_id
WHERE p.radius_m = 800 AND p.rank_no = 1
GROUP BY p.id, p.site_codes, p.gain_day, p.rent_month;
```

预期为 `R800_BH | B+H | 3167 | 59900 | 北部商街、西侧商街`。主键为每表自身的 `id`。每个方案可能对应两条明细，汇总需求时按方案编号去重。

| 对象 | 表 | 行数 | 可核对的数据 |
|---|---|---:|---|
| 商圈 | retail_area | 1 | 边界、主半径、总需求和预算 |
| 现有网点 | retail_store | 5 | 五个已服务点 |
| 需求网格 | retail_demand | 432 | 中心点、日需求、最近距离、现状覆盖标记 |
| 候选网点 | retail_candidate | 8 | A 到 H、月租、800 米单点净增量 |
| 选址方案 | retail_plan | 111 | 半径、成本、需求、排名和剩余盲区 GeoJSON |
| 方案网点明细 | retail_plan_site | 192 | 方案与候选点的逐条关联 |

`02_verify.sql` 是只读核验。它核对结构、逐表内容摘要，以球面距离重算每个方案的新增覆盖和预算内排名。600、800、1,000 米的首选应依次是 B+H、B+H、B+D。若只要离线复核，使用 `node check.mjs`，无需数据库或网络。该程序另用球面弦长和面环积分复核需求与盲区面积。详见 [决策说明](decision.md)、[全部方案](plans.csv)、[模拟数据](retail.json) 和 [分区统计](results.json)。

## 回退与范围

仅在明确需要撤销本批数据时，先暂停相关查询、备份并确认无新增依赖、触发器或业务改动。恢复原业务库连接，随后在安装时的业务库执行 `psql -X -v ON_ERROR_STOP=1 -f 03_rollback.sql`。该脚本加锁，检查版本标记、列名与类型、行数和内容摘要，按外键逆序删除本批 6 张表及独立 schema，不使用 CASCADE。任何异常应保留数据并人工核查。脚本不回退平台本体元数据、模型、角色或智能体。保留的对象定义在无业务表时无法取数。

## 从源码生成

文中 plans.csv、retail.json 和 results.json 位于新生成的目录。生成时同时复制单方案与全方案流向脚本、核对程序和 model.mjs，构建不会执行 SQL。

代码在 `chora/examples/retail/`，不会随通用技能安装。开发者可在已按项目说明安装依赖的 `chora` 目录运行 `node examples/retail/build.mjs <新的输出目录>`，随后执行 `node <新的输出目录>/check.mjs`。本次用 Node.js 26.12.1。生成过程只写新目录。脚本、说明、静态结果与模拟参数按本批版本配套，变更数据后请重新计算、核验并更新说明。
