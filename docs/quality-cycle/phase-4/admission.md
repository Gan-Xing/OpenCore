# 第四阶段业务域准入与验收范围

依据 [六个交付阶段](../../strategy/product-roadmap.md) 和 [业务域准入要求](../../development/business-domain-admission-template.md)，本次从已合并的 `b654205` 开始。交付对象是一家有销售、采购、审批、库管和财务岗位的企业。销售签约后能发现缺货，采购能核准供应商和数量，仓库在同一份商品目录上收发货，财务能核对应收、应付。第二家企业使用同一套代码和独立的单据、权限及库存。

## 边界与所有权

- 注册 `business.supply`，代码归属 `apps/api/src/modules/business/supply`、`packages/contracts`、`packages/sdk`、`apps/admin/src/pages/Business/Supply`。复用已有 Business Commerce、协作审批、工作台。主平台的完整套餐在初始化时提供模块。自定义套餐需显式启用，普通成员按角色授权，不自动获得读写权。
- 新表 BusinessSupplier、BusinessWarehouse、BusinessOrder、BusinessOrderLine、BusinessOrderEvent、BusinessStock、BusinessMovement 全部强制 tenantId。企业内供应商、仓库和单据编码唯一。复合外键约束企业边界，库存按仓库和商品唯一，单据行保留商品快照，流水保留操作人、变动前后数量和单据号。审批增加可空的单据绑定，旧审批保留。无业务样例种子。
- 采用事务和并发版本检查。禁止超量收发、超额退货、负库存、超付和重复记账。相同请求重试不得再次入账。所有核算使用十进制定点数。审批人、操作者和企业来自当前授权，拒绝冒用、跨企业引用和审批自己的采购。审批通过后才能正式下单。不可硬删已过账历史，使用撤销、退货、结单和差异调整。
- 接口 `/api/business/supply`，OpenAPI 标签 Business Supply。采购、库存、履约、应付各有读取和操作权限，路由分别为 `/business/procurement`、`/business/inventory`、`/business/fulfillment`、`/business/payables`。采购审批走协作审批接口并与原单同事务更新。读写 DTO、SDK 方法、列表分页和授权导出对应契约。格式、权限、不可见和并发冲突分别用 400、403、404、409。仅使用实际 SDK 结果，覆盖空态、加载、错误重试和操作反馈。
- 采购以人民币计价。达到一万元还需独立财务复核。合同发货沿用合同币种。付款和退款仅登记已发生的线下业务。本阶段不调用银行、支付渠道，不做总账、税票、成本结转、批次序列号或跨单位换算。无新增队列、缓存、外部消息或附件路径。审计隐藏请求正文。
- 回退由部署管理员负责。先停写并备份数据库、对象和配置。遇到迁移或复验失败，在隔离的新资源恢复匹配的旧快照，核对库存、待办、附件和客户权限再切回。已写入新业务时须先对账并保留增量，禁止直接删除新表回退。

## 有限交付清单

1. 先迁移数据模型，校验从三阶段已有数据升级及空库安装。
2. 实现注册、菜单、权限、事务、API、OpenAPI 与 SDK。补齐 CRM 合同与商品引用约束和 OA 审批同步。
3. 完成四个管理界面及从合同和审批进入对应单据的入口，使用 Ant Design Pro 和双语文案。
4. 加入租户守卫、单元测试、双企业 SDK 及浏览器测试。验证采购审批、部分收货、退货、盘点、调拨、销售发货、收付款、操作重试和越权拒绝。
5. 完成 `pnpm release:gate`、原有回归和 `pnpm verify:phase4`。在隔离环境演练恢复，提交、合并并复测。验收证据和未覆盖条件归入本目录及 PR。
