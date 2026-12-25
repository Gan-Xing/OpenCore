# 第五阶段验收 · 扩展与二次开发

[六阶段路线](../../strategy/product-roadmap.md) · [准入](admission.md) · [设计参考](references.md) · [企业操作手册](../../development/business-extensions.md) · [开发包](../../../tools/extension-kit/README.md)

基线为第四阶段 [PR #10](https://github.com/Gan-Xing/OpenCore/pull/10) 的 `54290d2`。交付目标是让外部开发人员在仓库之外创建和升级一份可复用的业务扩展，让企业在原有后台安装和配置它，让另一家企业独立使用相同代码。私有化交付候选版为 `0.6.0-rc.1`，扩展接口版本为 `1.1.0`。示例数据只在隔离测试中产生。

## 验收矩阵

| 场景       | 通过条件                                                                                                                                                   | 持续复核                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 开发与交付 | 独立目录生成 TypeScript 项目，增改字段，模拟审批、生成文件、核对摘要，接入真实 API，升级后用同一个模块和游标继续处理                                       | [仓库外联测](../../../tools/smoke/smoke-extension-kit.ts) · [开发包用例](../../../tools/extension-kit/kit.test.cjs)                              |
| 安装与依赖 | 检查扩展接口范围、发布者、依赖与反向依赖、版本递增、角色与岗位。并发提交只成功一次，旧数据不兼容时无部分写入。停用、卸载、重装后仍有原始单据               | [接口用例](../../../tools/smoke/smoke-extensions.ts) · [契约](../../../packages/contracts/src/studio-extension.spec.ts)                          |
| 企业与权限 | 未授权员工无安装入口，平台访问模式无法代办，跨企业读取、导出和审批受阻。账号失效时不能继续审批，管理员可带原因转办                                         | 接口用例 · [权限与事件](../../../apps/api/src/modules/tool/studio/studio-extensions.spec.ts)                                                     |
| 审批与升级 | 6,150.25 元差旅费须有票据编号，预览显示主管和会签。审批期间升级扩展，保留原审批票和操作记录，再转办完成。另测退回、驳回、撤回、或签和指定人数              | [浏览器](../../../tools/smoke/smoke-admin-extensions.ts) · [配置与报表](../../../tools/smoke/smoke-extension-reports.ts)                         |
| 报表与导出 | 12 笔单据合计 18,651.70 元，十月差旅 2 笔合计 6,360.40 元。下钻到两张单，Excel 与页面一致。验证空值、加权平均、日期分组、筛选、越权、分组上限              | 配置与报表 · [聚合测试](../../../apps/api/src/modules/tool/studio/studio-pivot.spec.ts)                                                          |
| 界面与契约 | 中英文界面、390 像素窄屏、摘要不一致、空状态、重装恢复、普通用户入口裁剪。对齐菜单、两项新权限、11 项接口、SDK 与 OpenAPI                                  | 浏览器 · [契约检查](../../../tools/scripts/check-tenant-extension-scope.ts)                                                                      |
| 订阅       | 导出与订阅权限分开检查，元数据按单据权限过滤，不含业务值。游标全程使用十进制字符串，单条处理成功后才前进。删除原单清除相关事件                             | 仓库外联测 · 权限与事件                                                                                                                          |
| 核心升级   | 升级前使用目标程序逐企业检查已安装扩展及本地配置，拦截不兼容的生效扩展。跨页、跨企业的同名依赖不能混用。没有扩展表的旧版仍可升级                           | [升级预检](../../../tools/scripts/distribution/extensions.test.cjs) · [升级与恢复演练](../../../tools/scripts/delivery-recovery.integration.cjs) |
| 故障恢复   | 新装空库、旧角色目录升级和本地菜单保留。8,150.60 元会签单经重启、故障注入、异库恢复后核对原始投票和事件指纹，余下两人完成审批，订阅从第 4 条续读第 5、6 条 | 升级与恢复演练                                                                                                                                   |

## 复验方法

按[第一阶段验收环境](../phase-1/acceptance.md)准备独立的 PostgreSQL、Redis、S3 兼容服务、测试收件箱与 Chromium。所有写入和故障演练均只在本机一次性资源中执行。不要使用生产账号、客户库、共享存储或第三方令牌。命令在干净工作区执行，完整门禁会构建和部署本地服务。

```bash
pnpm install --frozen-lockfile
pnpm prisma:generate
export OPENCORE_ENV_FILE=.env.opencore.local
export OPENCORE_PHASE1_DISPOSABLE=true
export OPENCORE_STUDIO_DISPOSABLE=true
export OPENCORE_SUPPLY_DISPOSABLE=true
export OPENCORE_EXTENSIONS_DISPOSABLE=true
export OPENCORE_SMOKE_CHROME_BIN=/usr/bin/chromium
pnpm release:gate
pnpm verify:phase1
pnpm verify:studio
pnpm verify:phase4
pnpm verify:phase5
```

`verify:phase5` 单独运行时需要已部署的本机实例和有效测试账号。它依次检查类型、企业范围、业务审批、透视报表、仓库外开发和 Chromium 界面。使用 `OPENCORE_PHASE1_EVIDENCE` 指定受控输出目录保存截图和工作簿。开发包、私有部署以及故障演练的操作分别见[开发包说明](../../../tools/extension-kit/README.md)、[私有化部署](../../deployment/opencore-distribution.md)和[恢复手册](../phase-1/delivery.md)。

### 版本间兼容如何判断

1. **扩展包升级**。在同一核心上从费用报销 1.0.0 升至 1.1.0。重读单据、投票、企业自定义流程及报表，核对模块 ID、版本和审批路径。
2. **核心接口升级**。用第五阶段内部两个构建分别提供扩展接口 1.0.0 和 1.1.0。保留一张会签中的单据和两个生效扩展。一个扩展的区间上限不包含 1.1.0，先确认目标预检拦截。更换兼容版本后升级服务，使用旧账号完成 6,150 元的审批，复核原始历史和事件。两个构建用于研发验证。
3. **产品安装包升级**。旧候选版 `0.5.0-rc.1` 尚无扩展中心。用该包新建员工、供应商和仓库，发布两版模板和模块，留下待审单，停服、备份、校验摘要，再用新包升级。核对原始角色、模块、模板、业务值、历史、仓库和供应商，完成在审单。此路径单独验证旧客户数据迁移。

## 暂未覆盖

- 扩展以声明和独立 TypeScript 程序交付。未引入任意服务端脚本、第三方前端插件、远程 SQL、插件商店、代码签名或自动付费。集成方自行管理进程、密钥、业务去重和持久化检查点。
- 审批限工作台中的有序节点及节点内投票，保留原有轻审批。未提供完整 BPMN、跨模块事务或自动付款。透视报表面向单模块的有限数据集。
- 测试使用隔离资源和程序生成的账户。生产环境容量、真实云存储差异、客户网络、分发许可和商业条款仍归第六阶段。内部候选包不表示已具备正式销售与转授权条件。
