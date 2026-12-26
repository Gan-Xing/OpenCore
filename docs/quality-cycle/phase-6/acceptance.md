# 第六阶段验收 · 企业交付

范围见[立项清单](./admission.md)。管理端入口、使用限制、升级顺序和接口路径见[企业交付手册](../../development/business-delivery.md)。本阶段五项研发以可复现的企业操作为验收单位。正式商业发行条件另列。

## 验收矩阵

| 项目     | 正常路径                                                                                             | 必须拒绝或保持不变的情况                                                                         | 自动化依据                                                                                                                                       |
| -------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 升级预演 | 将同一版本应用于两个企业，列出依赖顺序、各自的在审数及中英文建议。对一份不兼容清单定位直接和上游影响 | 清单不混入其他企业、单据值或人员。禁用审批人的企业单独受阻。失败的清单请求仍可独立预演           | [规则](../../../packages/contracts/src/studio-impact.spec.ts) · [部署命令](../../../tools/scripts/distribution/extensions.test.cjs)              |
| 采购套件 | 两个独立会话按不同顺序选择相同角色同时安装，核对一次新增、一次复用、两个版本和零条业务数据           | 缺少人选、跨企业账号、同码冲突或第二次发布失败均不保留部分结果                                   | [安装与试算](../../../tools/smoke/smoke-delivery-planning.ts) · [数据库注入故障](../../../tools/scripts/delivery-recovery.integration.cjs)       |
| 批量试算 | 4,999.99 元不加审，5,000 元和低额培训费都多一轮复核。真实审批一票待审、两票通过                      | 覆盖缺少收据、人员失效、表单错误、过时版本和越权申请。试算前后的模块、单据、事件和待办保持一致   | [流程测试](../../../apps/api/src/modules/tool/studio/studio-delivery.spec.ts) · [真实审批](../../../tools/smoke/smoke-delivery-planning.ts)      |
| 月结存档 | 0.10 和 0.20 合计 0.30，后录 41.75 后重算为 42.05。历史仍为 0.30。Excel 复核汇总及第二张口径表       | 拒绝重复覆盖、不完整月份、客户端伪造总计、跨企业导出、数据范围缩窄及撤权后的查询和下载           | [存档与授权](../../../tools/smoke/smoke-delivery-controls.ts) · [工作簿](../../../packages/system/src/export-xlsx.spec.ts)                       |
| 对接授权 | 两个程序独立消费，单独暂停、过期、续期、从已确认位置接收。失败重发，成功整页确认                     | 拒绝未声明事件、无效成员、过期授权、过时确认、跳过未发事件。审计记录不包含令牌、表单值或请求正文 | [确认与成员](../../../apps/api/src/modules/tool/studio/studio-subscriptions.spec.ts) · [独立处理程序](../../../tools/extension-kit/kit.test.cjs) |

[Chromium 端到端测试](../../../tools/smoke/smoke-admin-delivery.ts)使用可丢弃的企业和独立账号，通过登录页操作五个入口，包含中文桌面、390 像素窄屏、英文授权页、低权限员工、下载和网络失败恢复。月结页面使用独立数据，归档 10.25 元，补录 21.75 元后重算 32 元。测试会读取下载字节并比较工作簿内容。

## 如何复跑

仅在本机隔离且可丢弃的 API、管理端、PostgreSQL、Redis 和对象存储上执行测试。先检查配置文件中的地址与固定端口实例匹配。需要能新建验证企业的测试平台账号。以下命令从仓库根目录运行。

```bash
export OPENCORE_ENV_FILE="$PWD/.env.opencore.local"
export OPENCORE_PHASE1_EVIDENCE="$(mktemp -d)"
export OPENCORE_SMOKE_CHROME_BIN=/usr/bin/chromium
export OPENCORE_STUDIO_DISPOSABLE=true
export OPENCORE_DELIVERY_DISPOSABLE=true
pnpm verify:phase6
```

该命令依次执行类型检查、企业范围静态校验、`smoke:delivery-planning`、`smoke:delivery-controls` 和 `smoke:admin-delivery`。测试自动创建企业、账号和单据，结束后清理。保留截图、影响报告和月结工作簿时，确认输出目录仅供验收人员访问。

发布前另跑 `pnpm release:gate` 和 `verify:phase1`、`verify:studio`、`verify:phase4`、`verify:phase5`。前四组回归分别需要 `OPENCORE_PHASE1_DISPOSABLE`、`OPENCORE_STUDIO_DISPOSABLE`、`OPENCORE_SUPPLY_DISPOSABLE`、`OPENCORE_EXTENSIONS_DISPOSABLE`。按所需组设置为 `true`。合并后在干净主线核对提交和 Git 树，再次执行。避免把同一组反复执行的通过数相加。

## 私有部署与恢复

1. 用上一版 `0.6.0-rc.1` 的安装包建两家企业，各留一张待审费用单及一组事件。在新包目录执行[只读影响预演](../../deployment/opencore-distribution.md#升级影响预演)。模拟某一扩展不支持目标接口，检查只标出该企业。用默认引擎再次检查。对比前后业务表摘要、输出文件权限和清单内容。
2. 停服、备份并验证后从新包执行升级。复核旧账号仍能审批、原接口可按已保存的游标继续、已存在的企业所有者能在不重跑种子的情况下进行月结。再为相同账号开启托管确认，验证未授权事件不外发。另在空资源新装一次。
3. 按[故障与恢复手册](../phase-1/delivery.md)准备两个隔离空库。执行 `node tools/scripts/delivery-recovery.integration.cjs "$source_env" "$target_env" "$new_private_directory"`。该测试只允许专用回环资源。它会模拟采购套件第二次发布失败，使用跨事务的序列证明第一步已执行且第二步已触发，再检查业务模块和版本都已回滚。
4. 在同一演练中保存待审单、8,150.60 元月结、已确认进度、附件和品牌，重启后复核。注入数据库迁移失败，在另一套空资源恢复，核对指纹、附件和账号。继续审批，核对历史报表、重算值和续读位置。测试不接触真实客户资源。
5. 开发包在仓库外解压，按[说明](../../../tools/extension-kit/README.md)执行检查、打包、模拟和真实 API 测试。验证处理失败时不确认，重新授权后保留服务器检查点。

## 发行前仍需完成

- [ ] 确定产品源码、二次开发和转授权范围，确认拟分发件中第三方代码、字体、图标和构建工具的义务，随最终产物复核许可证与声明。内部候选物不等于商业分发授权。
- [ ] 由发行方确定正式版本、签名与公钥发布渠道、支持周期和服务条款。摘要可用于检查文件一致性，不能代替发布者签名。
- [ ] 在实际客户网络、对象存储、邮件服务及备份设施上做现场验收，确认容量、监控、恢复时限、密钥保管和对接方去重。内部演练只使用生成的测试数据。
- [ ] 正式签发生产许可和对外发布前，由有权人员确认以上事项。未在真实生产环境发布，也没有连接银行、支付或总账。

设计决策和参考范围见[参考记录](./references.md)。
