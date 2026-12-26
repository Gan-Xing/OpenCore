# OpenCore 产品化路线图

OpenCore 是基于 TypeScript 的通用企业管理平台，支持私有化部署、业务模块扩展、低代码配置和二次开发。判断通用性的一个办法是让两家企业用同一份代码上线相似业务，第二家能靠配置完成更多工作。

下面七个阶段用于产品交付。旧文档中的 S3、S9、R 系列和质量轮次沿用[工程里程碑](./staged-roadmap.md)的编号。

| 阶段                              | 面向客户的结果                                                                                     | 依据与边界                                                                                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 一 · 企业后台基础功能成品化       | 管理员可以开通企业、邀请成员、分配权限，员工登录后完成日常操作                                     | [第一阶段验收](../quality-cycle/phase-1/acceptance.md) · [PR #5](https://github.com/Gan-Xing/OpenCore/pull/5)                                                           |
| 二 · 低代码业务工作台与私有化交付 | 安装一套独立实例，通过表单、条件审批、报表、Excel 和代码生成搭建业务                               | [私有化候选版](../quality-cycle/phase-2/status.md) · [PR #6](https://github.com/Gan-Xing/OpenCore/pull/6) · [工作台 PR #7](https://github.com/Gan-Xing/OpenCore/pull/7) |
| 三 · 业务模板与模块化交付         | 复用设备管理、供应商管理、采购申请，按企业绑定本地角色和审批人，保留客户数据及兼容的本地定制       | [管理员操作](../development/business-templates.md) · [验收与边界](../quality-cycle/phase-3/acceptance.md) · [PR #9](https://github.com/Gan-Xing/OpenCore/pull/9)        |
| 四 · 成套业务模块                 | 从 CRM 合同发货，按缺口采购，通过 OA 核准，仓库收发，财务核对应收和应付                            | [操作手册](../development/business-supply.md) · [第四阶段验收](../quality-cycle/phase-4/acceptance.md) · [PR #10](https://github.com/Gan-Xing/OpenCore/pull/10)         |
| 五 · 扩展与二次开发               | 在仓库外开发业务扩展，按企业安装升级、配置多人审批、下钻报表和对接外部服务                         | [管理员操作](../development/business-extensions.md) · [开发包](../../tools/extension-kit/README.md) · [验收和兼容](../quality-cycle/phase-5/acceptance.md)              |
| 六 · 商业发行与客户交付           | 逐企业预演升级，一次安装采购套件，批量比较审批规则，存档月结并单独管理外部程序                     | [五项交付功能](../development/business-delivery.md) · [验收与发行待办](../quality-cycle/phase-6/acceptance.md)                                                          |
| 七 · 业务正确性与稳定性           | 按币种核对应收和账龄、按岗位进入业务页、检索完整客户目录，区分进程存活与依赖就绪，核验本地附件恢复 | [口径、验收与恢复](../quality-cycle/phase-7/acceptance.md)                                                                                                              |

## 当前交付边界

第三阶段的业务模板仍可独立安装和升级。第四阶段允许采购人按授权引用工作台中已批的供应商和采购申请，也可以从销售发货单的库存缺口直接发起采购。单据、审批、库存和线下收付款记录按企业隔离。

第五阶段交付[声明式扩展和外部 TypeScript 接口](../quality-cycle/phase-5/admission.md)。升级前预检启用中的扩展和企业配置，旧版在审单据保留原审批路径。业务模块未接入银行和会计总账，未提供库存预占、批次追踪或自动退款。

第六阶段由[五项研发范围](../quality-cycle/phase-6/admission.md)和商业发行条件组成。五项进入内部候选版，分发许可、正式发行和真实客户环境验收继续单独跟踪。每次交接以合入 `main` 的代码、对应 PR 的测试记录和未完成项为准。新阶段从已合并的主分支开始。

第七阶段修正现有工作流与交付检查，不扩展收款权限，不按汇率折算。已有本地文件实例可以使用[本地离线快照](../quality-cycle/phase-1/delivery.md#已有本地文件实例)，发行包安装条件保持不变。
