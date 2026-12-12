# OpenForge Studio 业务模块生成与交付

从仓库根目录运行。先安装工作区依赖，使用仓库指定版本的 Node 和 pnpm。生成过程离线读取 Studio 定义、模块注册表和 OpenAPI 快照，无需启动 API 或连接数据库。原有 OpenForge V1 命令继续使用原有 schema。

## 1. 选择定义，检查差异

[设备台账](../../tools/generator/examples/studio-equipment.json) 和 [供应商台账](../../tools/generator/examples/studio-supplier.json) 可直接运行。也可从 Studio 导出单个定义文件。按 [StudioDefinition](../../packages/contracts/src/studio.ts) 提供 JSON 对象，使用与服务端相同的 [规则](../../packages/contracts/src/studio-rules.ts) 校验。

```bash
schema=tools/generator/examples/studio-equipment.json
pnpm openforge:studio plan --schema "$schema"
pnpm openforge:studio diff --schema "$schema"
pnpm openforge:studio apply --schema "$schema" --dry-run
pnpm openforge:studio apply --schema "$schema" --yes
pnpm scripts:ts generated/studio/equipment/module.test.ts
```

以上只有带 `--yes` 的 `apply` 会写入文件。第二套示例使用 `tools/generator/examples/studio-supplier.json` 和 `generated/studio/supplier/module.test.ts`。保存每次写入返回的 `manifestPath`，后续按写入顺序逆序回滚。

| 输出                                              | 用途                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| `generated/studio/<code>/model.ts`                | 字段、必填项和枚举对应的 TypeScript 类型，以及服务端共用的输入校验 |
| `client.ts`、`controller.ts`                      | 指向既有 Studio API 的类型化客户端与可选 Fetch 路由适配            |
| `install.ts`、`index.ts`                          | 含定义、依赖、入口地址的安装清单和统一导出                         |
| `module.test.ts`、`README.md`                     | 可执行的模块测试与使用说明                                         |
| `apps/admin/src/pages/Generated/<code>/index.tsx` | 绑定当前模块的 React 页面，复用 Studio 设计器、记录、审批和报表    |

`plan` 列出每个目标动作。`diff` 额外给出正文的差异区间，摘要头变动记录在 `entries`。输入路径必须是仓库内相对路径。目标存在手写文件、人工改动或链接时，整批写入会停止。重新生成相同定义不会重复写入。把自定义代码放在生成目录外，避免自动格式化这些带摘要的文件。

## 2. 安装到指定租户

写入源码后，由有权限的管理员在目标租户发布。目标 API 必须已应用 Studio 数据库迁移，租户套餐启用 `tool.studio`，管理员拥有 `tool:studio:read` 和 `tool:studio:manage`。发布前检查依赖、审批人和读写角色。示例中的空角色列表允许所有具有对应操作权限的租户成员使用，`scope: "all"` 允许查看本租户该模块的全部记录。交付时按实际需要缩小范围。

以下示例文件放在仓库根目录。宿主传入已配置的 `SdkRequest` 和当前用户令牌。管理端已有 `@/services/opencore/client` 提供的 `opencoreSdkRequest` 和 `getRequiredAdminToken()`。把发布操作与普通用户访问分开，避免页面刷新重复安装。

```ts
import type { SdkRequest } from '@opencore/sdk';
import {
  installModule,
  openModule,
  createHandler,
} from './generated/studio/equipment';

export async function publish(request: SdkRequest, token: string) {
  return installModule(request, token);
}

export async function addEquipment(request: SdkRequest, token: string) {
  const equipment = await openModule(request, token);
  return equipment.create({
    asset_no: 'E-001',
    name: '钻床',
    status: 'active',
    cost: 2800,
  });
}

export function equipmentHandler(request: SdkRequest) {
  return createHandler(request);
}
```

`installModule` 先保存草稿，再发布启用。发布失败时检查 Studio 里的草稿和错误提示。已启用的模块可直接在 `/tools/studio?code=equipment` 使用，共用租户数据表。需要专用路由时，将生成的 React 页面接入 Admin 路由，使用和 Studio 一致的访问控制。生成器不会改写现有路由、菜单、权限或数据库结构。

`openModule` 支持列表、详情、新建、更新、删除、审批流转、报表、导入和导出。每个请求都要使用调用者的凭证。可选的 `createHandler` 接收标准 Fetch `Request` 并返回 `Response`，从 `Authorization: Bearer …` 获取调用者身份。服务端的 `SdkRequest` 应转发这个令牌，失败时抛出带数字 `status` 的异常。宿主按需设置请求大小和访问频率限制。

| 请求                                         | 行为                               |
| -------------------------------------------- | ---------------------------------- |
| `GET /equipment?page=1&pageSize=20&search=E` | 搜索并分页，单页最多 100 条        |
| `POST /equipment`                            | 请求体为一条记录的完整字段对象     |
| `GET /equipment/<id>`                        | 读取详情                           |
| `PATCH /equipment/<id>?revision=1`           | 替换全部字段值，传入当前记录修订号 |
| `DELETE /equipment/<id>?revision=2`          | 按当前修订号删除                   |

## 3. 升级、回滚与验收

1. 保持 `code` 不变，修改定义，检查 `diff` 后再次 `apply --yes`。对有历史数据的模块先在隔离环境验证兼容性。
2. 用 `createStudioClient(request).catalog(token)` 读取当前模块。确认没有待处理的草稿，检查已发布定义，调用 `installModule(request, token, current.revision)`。修订号不匹配时重新核对，禁止自动重试覆盖。升级后重新调用 `openModule` 获取新版客户端。旧字段定义失配将返回冲突。
3. 文件回滚只恢复生成源码。检查清单与备份的可信来源，在 `manifest` 变量中填入对应 `manifestPath`，从最近一次写入开始执行。当前输出与清单不匹配时回滚会被阻止。

```bash
pnpm openforge:studio rollback --manifest "$manifest"
pnpm openforge:studio rollback --manifest "$manifest" --yes
```

4. 线上版本单独处理。需要回退业务定义时，先备份数据、核对兼容性，再将前一版定义作为新版本发布。已经有数据的字段不能直接删除或改变类型。先安排数据迁移，避免损失历史记录。
5. 真实回归只可连接本机一次性 API 及其匹配的 PostgreSQL 测试库。要求 `/api` 前缀、`system.full` 套餐、已完成初始化的管理员。通过环境注入 `DATABASE_URL`、`OPENCORE_SMOKE_ADMIN_USERNAME` 和 `OPENCORE_SMOKE_ADMIN_PASSWORD`。

```bash
OPENCORE_STUDIO_DISPOSABLE=true OPENCORE_SMOKE_BASE_URL=http://127.0.0.1:39173 pnpm smoke:openforge-studio
```

回归复用 Studio 测试租户，现场生成设备和供应商套件，验证发布、跨租户隔离、用户权限、字段校验、增删改查、报表、冲突保护、版本升级与回退。结束时清理本次创建的临时目录、租户和测试用户。真实浏览器还应检查 Studio 入口及对应模块的操作流程。
