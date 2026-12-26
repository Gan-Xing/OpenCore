# 第一阶段 F 组交付与恢复

交付使用独立的版本目录和专用数据服务。客户环境只能使用下文带参数的安装或升级入口。普通本地部署、开发种子和完整发布门禁会写入验收数据，须在另外的可丢弃环境运行。

## 准备环境

- Linux、Bash、Node.js 22 或更高版本、pnpm 10.12.1、PostgreSQL 16、Redis 7、兼容 S3 的私有存储。使用与数据库同版本的 PostgreSQL 客户端工具。若直接使用数据库容器内的工具，设置 `OPENCORE_PG_CONTAINER` 指向该容器并核对 Docker 上下文，容器内连接地址固定为 `127.0.0.1:5432`，必须对应 `DATABASE_URL` 所指实例。
- 在已核对版本的独立目录执行 `pnpm install --frozen-lockfile`、`pnpm prisma:generate`。清除运行环境中其他实例的同名变量。当前目录及上级目录均不要留开发用的 `.env.opencore.local`。Node 的 `--env-file` 优先使用进程已有的变量。
- 在仓库外准备仅限部署账号读取的 `/secure/opencore.env`，权限设为 `0600`，从受信任来源填写纯 `KEY=value` 行。部署脚本会用 Bash 加载，包含特殊字符的值应加单引号。配置参照 [环境示例](../../../.env.example)，替换全部占位符，禁止将真实凭据放进仓库或日志。

| 资源       | 必填项及约束                                                                                                                                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PostgreSQL | `DATABASE_URL` 指向专用数据库，库名包含 `opencore`，使用 `public` 模式。首次安装及恢复各自提供空库。                                                                                                                                                   |
| Redis      | `REDIS_URL` 指向独立逻辑库。首次安装及恢复需要空库。为实例设置独立的 `REDIS_KEY_PREFIX`、`BULLMQ_QUEUE_PREFIX`。                                                                                                                                       |
| 对象存储   | `FILE_STORAGE_DRIVER=s3`，配置 `S3_ENDPOINT`、`S3_REGION`、`S3_BUCKET`、`S3_PREFIX`、`S3_FORCE_PATH_STYLE`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`。为每套环境预建独立空桶，授予列举、读写和删除权限。                                             |
| 安全及服务 | `NODE_ENV=production`、`API_SWAGGER_ENABLED=false`、可信的 `CORS_ORIGINS`、独立随机的 `AUTH_TOKEN_SECRET`（至少 32 个字符）。单独保管配置加密密钥、历史密钥及密钥服务访问权限。按需配置[找回密码邮件](../../deployment/opencore-account-recovery.md)。 |
| 首位管理员 | 设置 `BOOTSTRAP_ADMIN_USERNAME`、`BOOTSTRAP_ADMIN_DISPLAY_NAME`、`BOOTSTRAP_ADMIN_EMAIL` 和独立生成的 `BOOTSTRAP_ADMIN_PASSWORD`（至少 12 个字符）。仅首次安装需要初始口令。                                                                           |

## 安装

在仓库根目录用独立端口启动。下例将 API 和后台限制在本机，默认端口分别为 39172 和 39174。通过受控反向代理提供 HTTPS 时，还需在命令行导出 [公网地址及代理相关变量](../../deployment/opencore-local-deploy.md#environment)。后台所用的 API 地址不带 `/api` 后缀。

```bash
export OPENCORE_ENV_FILE=/secure/opencore.env
export OPENCORE_DEPLOY_PUBLIC_HOST=127.0.0.1
export OPENCORE_DEPLOY_API_HOST=127.0.0.1
export OPENCORE_DEPLOY_ADMIN_HOST=127.0.0.1
pnpm deploy:opencore --delivery-install
```

安装先检查环境，完成构建和迁移，再用 `OPENCORE_SEED_PROFILE=delivery` 事务初始化一个平台管理员、默认租户和基础权限配置。重复初始化会拒绝覆盖现有账号。脚本检查 API 就绪状态和后台静态资源，不运行会写入业务数据的验收脚本。登录后在系统配置中设置名称与 Logo，核对重新登录后的显示和权限。从配置文件移除初始化口令，按交接流程修改密码。如初始化已成功但后续启动中断，先核对数据库和部署日志，重启改用升级入口。

## 备份与升级

1. 开启维护窗口，暂停入口与调度，等待队列任务处理完成，再停止所有 API、后台和工作进程。核对旧版提交、配置版本、实际数据库和桶名。停写持续到核验完成。离线备份不提供跨 PostgreSQL 和对象存储的在线原子快照。
2. 在受信任主机、已存在的受保护目录下创建新备份。独立保留旧版构建产物及其配置。打包或传输时加密，另存可信的清单摘要或签名并在恢复前比对。只恢复来自可信来源的数据库归档。
3. 切换至候选版本目录，按准备步骤安装依赖并生成客户端。保持上述部署环境变量，运行升级入口。它检查已有账号、应用迁移并重启，跳过全部种子。旧版管理员和员工分别登录，确认原有权限、业务记录、分币种金额、品牌和附件下载，核对无未完成迁移，再开放写入。

```bash
node --env-file=/secure/opencore.env tools/scripts/delivery.cjs backup /secure/backups/before-upgrade
node tools/scripts/delivery.cjs verify /secure/backups/before-upgrade
pnpm deploy:opencore --delivery-upgrade
```

归档包含 PostgreSQL 自定义格式转储、专用桶中所有当前对象（含头像）、对象元数据、计数和分币种金额。最后生成 `manifest.json`，校验数据库和每个对象的 SHA-256。工具拒绝覆盖已有目录。数据库角色与授权、桶策略和历史版本、应用环境变量、密钥及 Redis 均需单独处理。

### 已有本地文件实例

已有 `FILE_STORAGE_DRIVER=local` 的单机实例可以用同一套 `backup`、`verify`、`restore` 命令。不需要临时把本地目录切成 S3，也不要把空桶当成已有文件。本项只扩展离线快照，不改变发行包安装器的专用 S3 配置。

- 用与 API 一致的 `FILE_STORAGE_LOCAL_ROOT`。默认值是当前工作目录的 `.opencore/storage`，停服前先核对真实绝对路径。源目录应是已存在的专用目录。快照建在目录之外，不能嵌套，也不能通过链接指向源目录。目标使用单独预建的空目录，保持同一存储驱动和 `S3_PREFIX`。
- 本地快照是 v2；旧的 S3 v1 快照继续恢复到 S3。工具按数字归档文件，收录目录中全部普通文件和头像，拒绝软链接、硬链接、特殊文件、路径穿越和重名。完成前再次核对文件、数据库计数和文件引用。恢复时先校验清单中的键、长度、摘要、目标空库和空目录，再回读每个文件，最后导入并核对数据库。仍需在可信位置独立保存清单摘要。
- `objects` 是备份的实体数。`references.matched` 是与本地内容匹配的文件资产及头像引用数。`references.unresolved` 是没有实体且没有可用 SHA-256 的登记数；例如演示种子中的说明文件。登记接口也能只建元数据，故不能据此认定原文件丢失或已经备份。看到告警应逐项核对，实际缺失时从已有副本找回，不要把这些登记算作可下载文件。有内容摘要的文件或头像缺失、已知长度或摘要不符时，备份失败，不生成完成清单。业务或工单里仅登记的外部引用不等于本地上传。

## 恢复与失败回退

1. 保持原实例离线。为目标实例新建空 PostgreSQL 库、空 Redis 逻辑库和独立空桶（本地驱动使用空目录），暂不执行迁移或初始化。准备 `/secure/recovered.env`，改为目标连接和对应访问凭据，保持原 `S3_PREFIX`。从独立的凭据备份恢复 `AUTH_TOKEN_SECRET`、`OPENCORE_CONFIG_KMS_KEY` 或密钥环、活动密钥编号和外部集成配置。重新配置数据库授权、私有桶访问策略和加密策略。
2. 在目标机验证清单来源，再执行以下命令。工具先校验文件摘要和空环境，恢复对象并回读比对，再用单事务还原数据库，清除未用的找回密码链接，最后比较记录数与分币种金额。恢复中断或核对失败时保持离线，保留现场，用新空环境重试。
3. 失败回退使用与备份配套的旧应用和配置。已支持本交付入口的版本可将 `OPENCORE_ENV_FILE` 切换至目标配置后用升级入口启动。更早的版本直接启动对应的历史构建及静态服务，跳过开发种子和自动验收。禁止再对回退库应用刚失败的迁移。
4. Redis 缓存由应用重建，在线会话不迁移，用户须重新登录。按调度配置重启工作进程，逐项核对数据库中的任务和发件箱状态，避免重复发送。确认旧管理员和员工权限、业务记录、金额、下载文件摘要与源端一致，检查外部集成和加密配置可用后再切换流量。恢复点之后的写入需要另行对账。

```bash
node tools/scripts/delivery.cjs verify /secure/backups/before-upgrade
node --env-file=/secure/recovered.env tools/scripts/delivery.cjs restore /secure/backups/before-upgrade
```

## 隔离演练及复现

本次故障演练使用同一台云电脑上的两套独立服务，各有单独的 PostgreSQL 16、Redis 7 和 SeaweedFS S3 进程及数据目录。覆盖独立环境恢复，未验证跨物理主机传输。旧版本写入后正常升级另行验收。

| 环节     | 可核对结果                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 空库安装 | 1 位管理员、2 个角色、1 条成员关系、1 条成员授权。客户、工单、文件、合同和应收均为 0。重复安装被拒绝。                                                                                     |
| 备份     | 用 API 登录并上传 23 字节附件。写入 1 位客户、1 份合同和 1 条应收。应收 100.85 USD，已收 25.25 USD。                                                                                       |
| 故障     | 仅在演练目录的迁移副本追加 DDL 和除零错误，确认迁移返回 P3018 和 SQLSTATE 22012。                                                                                                          |
| 回退     | 在第二套空环境恢复，逐项比对原计数和金额，无未完成迁移或旧会话。重新登录后确认所有者和管理员权限，下载附件 SHA-256 为 `0cbcaf100436837e913aad94d6c07e8409c6321bfeb47377a15440e303e9165c`。 |

复现只用可丢弃的本机服务。先构建同一提交的 API，准备两套独立配置，主机为回环地址，库名形如 `opencore_rehearsal_a`，桶名形如 `opencore-rehearsal-a`，源和目标均为空。种子测试需要本地测试账号能建库。恢复演练默认使用 39632、39633 端口，可在各自配置内指定 `OPENCORE_DEPLOY_API_PORT`。演练会生成临时口令，保留备份及故障现场，每轮均需新的环境和输出目录。

```bash
node --test tools/scripts/delivery.test.cjs
node --env-file=/secure/test-source.env --test tools/scripts/delivery-seed.integration.cjs
pnpm build:api
node tools/scripts/delivery-recovery.integration.cjs /secure/test-source.env /secure/test-target.env /secure/drill-01
```

### 用旧版回归升级

在一次性环境运行 `71b7921` 的 API 和开发种子。使用候选版本目录下的脚本访问旧版，指定旧版端口及测试环境文件，生成专用角色、受限账号、合同、部分回款和附件。脚本只访问回环地址。状态文件含随机测试账号密码，必须保存在仅操作者可读的私有目录，与仓库和报告隔离。

```bash
export OPENCORE_PHASE1_DISPOSABLE=true
node --env-file=/secure/legacy.env tools/scripts/legacy-upgrade.integration.cjs write /secure/legacy-state.json
```

停写并关闭旧服务。按上文备份、验证、恢复到另一个空环境。先以旧版 API 指向恢复副本执行下方校验，证明原版本可以继续工作。再将源环境以候选版本升级，不运行开发种子，用同一状态文件校验升级结果。重复演练应重新创建空环境。

```bash
node --env-file=/secure/restored.env tools/scripts/legacy-upgrade.integration.cjs verify /secure/legacy-state.json
node --env-file=/secure/legacy.env tools/scripts/legacy-upgrade.integration.cjs verify /secure/legacy-state.json
```

脚本核对单笔应收 753.25 美元、已收 125.55 美元、附件 SHA-256、角色及唯一权限。备份清单的金额还包含开发种子的其他合同。回退时需同时还原匹配版本的数据和程序。升级后的密码摘要与旧程序不兼容，尤其不能只切回旧二进制并继续写升级后的库。
