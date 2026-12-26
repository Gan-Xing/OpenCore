# 第七阶段验收 · 业务正确性与稳定性

本次针对同一企业的多币种应收、受限岗位和客户目录，以及私有实例的故障判断与恢复。沿用原有业务表、权限码和单据；不迁移历史状态，不补造文件，不引入汇率或自动收款。

## 员工可见的变化

| 场景            | 操作和预期                                                                                                                                  | 回归依据                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 分币种核对      | 同一客户签人民币和美元合同，各应收 100。美元先收 25。商务与生命周期分别显示 CNY 100.00、USD 75.00，没有 175.00 这个跨币种合计。导出保留币种 | [真实 API 与导出](../../../tools/smoke/smoke-receivable-aging.ts)                                                                                                     |
| 跨到期时点      | 到期后刷新即可看到逾期，不必编辑单据。部分收款仍显示「部分收款」并标明逾期；按逾期筛选也能查到。取消或收清后退出账龄统计                    | [账龄边界](../../../apps/api/src/modules/business/commerce/receivable-aging.spec.ts)                                                                                  |
| 按岗位进入      | 无首页权限时，登录和返回首页进入有读权限的工作区；已有深链接仍交给路由守卫。仅有商务写权限不能改客户；客户岗无需销售或商务权限              | [权限](../../../apps/admin/src/access.test.ts) · [登录落点](../../../apps/admin/src/core/postLoginPath.test.ts)                                                       |
| 企业导出        | 只有同一业务域的读取和导出权限同时具备时才显示按钮。企业账号不必拥有平台工具权限；按名称或编号查询后，导出的仍是筛选页                      | [角色矩阵与四个域下载](../../../tools/smoke/smoke-admin-workspaces.ts) · [乱序响应](../../../apps/admin/src/pages/Business/components/useBusinessPageExport.test.tsx) |
| 客户超过 100 家 | 在联系人、商机、报价、合同中按名称或编号查找，滚动继续加载。合同列表展开筛选后也可搜索客户。多客户不默认选第一家，编辑时保留已选客户        | [选择器](../../../apps/admin/src/pages/Business/components/CustomerPicker.test.tsx) · [浏览器](../../../tools/smoke/smoke-admin-workspaces.ts)                        |

### 接口口径

- 商务汇总的 `acceptedQuoteAmounts`、`activeContractAmounts`、`receivableBalances` 按币种排序，金额为十进制字符串。旧的单值字段在没有记录时为 `"0.00"`，单币种时为该币种金额，多币种时为 `null`。旧客户端应先升级再显示多币种数据。生命周期汇总使用同一应收余额口径。
- 仅计算当前企业未取消、未结清且有正余额的应收。账龄卡是全企业汇总，不随当前列表分页或搜索条件变化。`receivablesAsOf` 是汇总计算时点。到期时刻本身不算逾期，超过后按每 24 小时向上取整。筛选参数 `aging` 取 `current`、`days1To30`、`days31To60`、`days61To90`、`over90`。多项条件取交集，先筛选再分页。
- 详情、列表及应收导出新增 `balance`、`isOverdue` 和 `overdueDays`。`status=overdue` 表示所有已逾期的未结余额，与 `status=partial` 可以重叠，不能把两类笔数相加。未按时付款不触发历史单据写入。
- 仅有 `business:sales:read` 时，销售概览返回线索、商机及销售管道。没有 `business:core:read` 时不查询或返回客户数、联系人、任务及客户分级；缺少这些字段表示无读取权限，不等于零。
- 客户资料（`core`）、销售（`sales`）、商务（`commerce`）及生命周期（`lifecycle`）使用各自的 `GET /api/business/{域}/export`。同时检查 `business:{域}:read` 与 `business:{域}:export`；仅持有导出权限的旧集成需由企业管理员核对读取范围。核心资料与销售不共用可导出资源。标签和动态也可从客户资料域导出。
- CSV 由服务端在点击时重新查询，沿用最后一次成功加载的当前页、页大小与条件；如有并发编辑，以导出时的记录为准。列名使用接口字段名。生命周期的客户检索同时匹配名称、编号和负责人，公海检索包含名称和来源。供应链的 XLSX 全量筛选导出规则不变。

## 部署与故障判断

| 检查            | 通过条件                                                           | 故障时                                                                            |
| --------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `/health/live`  | HTTP 200，服务 `opencore-api`，状态 `ok`，进程正常                 | 只判断进程，不能替代就绪检查                                                      |
| `/health/ready` | HTTP 200，状态 `ready`，进程、启动配置、PostgreSQL 和 Redis 均正常 | 任一关键依赖失败或超时返回 HTTP 503、`not_ready` 和失败项，不输出连接串和异常细节 |

API 与后台静态服务都应返回 JSON。HTTP 200 的首页、跳转、缺少依赖项的旧响应均不能放行。静态服务没有代理目标时探针返回 503。就绪检查不代替附件下载或队列验收。

在独立测试实例分别暂停数据库和 Redis，逐次对比 API 与后台代理的两个端点，恢复依赖后再次请求确认能自行恢复。不要暂停共用服务或在真实客户环境注入故障。参考[探针测试](../../../packages/monitor/src/monitor/monitor.spec.ts)与[代理测试](../../../tools/scripts/health.test.cjs)。

## 如何复跑

使用隔离可丢弃的 API、后台、数据库和 Redis，测试账号须能创建临时企业。环境文件指向回环测试端口和对应数据库，不能指向线上实例或使用生产模式。后台构建使用本机 API 或同源代理。以下命令从仓库根目录运行：

```bash
export OPENCORE_ENV_FILE=/secure/test-only.env
export OPENCORE_STUDIO_DISPOSABLE=true
export OPENCORE_SMOKE_CHROME_BIN=/usr/bin/chromium
pnpm verify:phase7
```

此命令校验两条访问路径、类型和业务范围，运行探针与快照测试，再用独立企业执行 API 和浏览器验证，完成后清理测试数据。单独运行 `pnpm smoke:admin-supply` 可复核报价、合同、履约、采购、审批、出入库及收付款；该套件还需在当前 Shell 中导入上述测试环境（`set -a; source "$OPENCORE_ENV_FILE"; set +a`），并设置 `OPENCORE_SUPPLY_DISPOSABLE=true`。

## 独立恢复演练

先读[停写与恢复步骤](../phase-1/delivery.md)。使用已构建的 API，分别为本地目录和 S3 执行：

```bash
node tools/scripts/delivery-recovery.integration.cjs "$source_env" "$target_env" "$new_private_directory"
```

每次提供两个空库（名称以 `opencore_rehearsal_` 开头）、两个不同的空 Redis 逻辑库以及可用的回环端口。两端使用相同驱动和前缀。S3 需不同专用空桶；本地需不同、已创建的专用空目录，配置绝对 `FILE_STORAGE_LOCAL_ROOT`。演练桶名或目录末级以 `opencore-rehearsal-` 开头，后接小写字母、数字或短横线。PostgreSQL 客户端主版本须与服务器匹配。

演练通过 API 上传二进制附件，核对重启，模拟的一次迁移失败后恢复到另一套空资源；比较文件字节、分币种金额、库存、审批、月结存档、对接游标与账号。生产切换只运行非破坏性检查。发行包安装器仍使用独立 S3 桶；本阶段不改变商业授权、正式发行和客户现场验收条件。
