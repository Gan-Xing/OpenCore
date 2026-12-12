# 私有化安装与演示配置

在发行目录用 Node.js 22 或更高版本运行。下面的命令只创建或检查配置文件，不访问数据库、Redis 或对象存储，不运行迁移。部署前仍要执行交付工具的资源预检。客户实例和演示实例使用不同的配置文件、数据库、Redis 逻辑库和私有桶。

## 客户新装

用部署账号在源码目录外创建私有目录。命令会生成安装 ID、管理员随机口令、令牌密钥、配置加密密钥和两个独立的队列与缓存前缀。已有文件不会被覆盖，密钥不会显示在终端。

```bash
install -d -m 700 "$HOME/.opencore-private"
file="$HOME/.opencore-private/customer.env"
node tools/scripts/distribution/config.cjs init --file "$file"
```

用受信任的编辑器打开上述文件，替换全部 `REPLACE_` 占位内容，逐项核对下表。不要从开发环境复制整份配置。

| 项目       | 需要确认的内容                                                                                                                                                                                                                                           |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL | `DATABASE_URL` 包含用户、密码、主机、端口和专用空库名。库名需包含 `opencore`，使用 `public` 模式。连接参数限 `schema=public` 及可选的 `sslmode=require`、`verify-ca` 或 `verify-full`。远程数据库优先用 `verify-full`。连接串中的密码请按 URL 规则编码。 |
| Redis      | `REDIS_URL` 以 `/数字` 指定独立空库，远程连接优先用 `rediss://`。保留该实例的 `REDIS_KEY_PREFIX` 与 `BULLMQ_QUEUE_PREFIX`。                                                                                                                              |
| 对象存储   | 填写 `S3_ENDPOINT`、`S3_REGION`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY` 和已建好的独立空桶 `S3_BUCKET`。端点仅含协议、主机和可选端口，远程连接优先用 HTTPS。确认桶支持列举、读写与删除，`S3_PREFIX` 不以斜杠开头。                                   |
| 管理员     | 设置 `BOOTSTRAP_ADMIN_EMAIL`、`BOOTSTRAP_ADMIN_USERNAME` 和 `BOOTSTRAP_ADMIN_DISPLAY_NAME`。用户名以小写字母开头，后续可含小写字母、数字、点、下划线或短横线。建议使用自动生成的随机密码。                                                               |
| 监听地址   | API 和后台只监听 `127.0.0.1`。默认端口分别为 39572 和 39574。改端口时同步调整 `PORT`、`OPENCORE_DEPLOY_API_PORT`、`OPENCORE_DEPLOY_ADMIN_PORT` 和下面的地址。                                                                                            |
| 浏览器地址 | 配置 `OPENCORE_DEPLOY_PUBLIC_API_BASE_URL` 和 `OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL`。填写协议、主机和可选的非默认端口，不带路径、结尾斜杠或查询参数。`CORS_ORIGINS` 与后台地址保持一致。外部访问需先配好 HTTPS 反向代理和证书。                        |

保存后执行离线检查。命令成功时输出安装 ID 和检查结果，失败时按提示修改对应字段后重试。

```bash
node tools/scripts/distribution/config.cjs check --file "$file" --mode install
```

## 首次交接和后续升级

交接时只向获授权的管理员提供初始登录信息。首次登录后更换口令，从运行配置中移除 `BOOTSTRAP_ADMIN_PASSWORD`，将实例配置和密钥加密备份并与数据库备份分开保管。

升级沿用原有配置，保留 `OPENCORE_INSTALLATION_ID`、`AUTH_TOKEN_SECRET`、`OPENCORE_CONFIG_KMS_KEY` 和数据服务设置。不要生成一组新密钥替换旧值。旧实例若使用令牌密钥作为配置加密密钥，升级时保留原令牌密钥并省略 `OPENCORE_CONFIG_KMS_KEY`。使用外部密钥服务或多密钥环的实例不适用本简化模板，需先核实原有密钥管理方案。

```bash
node tools/scripts/distribution/config.cjs check --file "$file" --mode upgrade
```

升级检查允许省略所有 `BOOTSTRAP_ADMIN_*` 项。客户部署仍需按[备份、升级和回退说明](../quality-cycle/phase-1/delivery.md)停写并保留可恢复的备份。

## 隔离演示

```bash
demo="$HOME/.opencore-private/demo.env"
node tools/scripts/distribution/config.cjs init --file "$demo" --demo
# 填写演示专用服务的连接信息和凭据，再执行检查
node tools/scripts/distribution/config.cjs check --file "$demo" --mode demo
```

演示固定使用 `admin` 和随机密码，API 与后台的默认端口分别为 39672 和 39674。所有服务地址使用 `127.0.0.1`，浏览器入口使用本地 HTTP。数据库名以 `opencore_demo_` 开头，桶名以 `opencore-demo-` 开头，保持 `S3_FORCE_PATH_STYLE=true`。演示的 Redis 逻辑库默认为 2，可改为 1 至 15 之间的专用空库，务必核对客户实例没有使用该库。演示不接受邮件或授权配置。客户模式会拒绝演示配置和演示专用库名、桶名。

恢复演示时保留原演示配置中的管理员信息。执行 `demo --resume` 时会校验这些字段，随后从运行配置中剔除，不会重设密码。

## 文件格式与可选项

- 使用绝对路径、UTF-8 编码、部署账号持有的普通文件，权限限 `0600` 或 `0400`，最大 64 KiB。配置文件不能是软链接，也不能有多个硬链接。
- 每行一个 `KEY=value`，注释另起一行以 `#` 开头。含空格、`&` 或 `#` 的值用单引号包裹。值内不能含引号、反斜杠、美元符、反引号、分号、圆括号、尖括号、管道符及控制字符。禁止重复键、未知键和 Shell 表达式。不要用 `source` 读取原始配置文件。
- 客户可选用[邮件找回密码](./opencore-account-recovery.md)。同时提供 `OPENCORE_RECOVERY_SMTP_HOST`、`OPENCORE_RECOVERY_SMTP_FROM` 和 `OPENCORE_RECOVERY_SMTP_TLS`，TLS 使用 `starttls-required` 或 `implicit-tls`。指定账号时同时填写用户名和密码。先验证真实收件再交付。
- [离线授权](./opencore-license.md)的 `OPENCORE_LICENSE_FILE`、`OPENCORE_LICENSE_PUBLIC_KEY` 和 `OPENCORE_LICENSE_CUSTOMER` 一起配置，前两项为绝对路径。配置检查只核对字段完整性，签名和有效期由验签工具检查。
- 备份工具需要通过容器调用 PostgreSQL 客户端时，可设 `OPENCORE_PG_CONTAINER`。部署前核实容器与数据库地址指向同一个实例。
