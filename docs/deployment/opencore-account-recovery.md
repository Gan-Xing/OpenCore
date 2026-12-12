# 登录与邮箱重置密码

多家公司共用的账号在通用登录域名上可以留空公司编码。密码验证通过后，选择有权进入的公司。使用公司专属域名或填写公司编码时，系统会校验该公司的成员身份。未勾选“记住登录状态”时，登录凭据仅保存在当前标签页的会话存储中。

## 客户部署

先应用数据库迁移 `20261212090000_account_password_recovery`，再部署同一版本的 API 和管理后台。给 API 进程注入以下环境变量，替换示例域名和发件人。通过部署环境的秘密管理功能单独提供 `OPENCORE_RECOVERY_SMTP_PASSWORD`，避免写入源码、命令历史或前端配置。

```dotenv
OPENCORE_RECOVERY_SMTP_HOST=smtp.example.org
OPENCORE_RECOVERY_SMTP_PORT=587
OPENCORE_RECOVERY_SMTP_TLS=starttls-required
OPENCORE_RECOVERY_SMTP_FROM=accounts@example.org
OPENCORE_RECOVERY_SMTP_USERNAME=accounts@example.org
```

- 按邮件服务商要求启用强制 STARTTLS（默认端口 587）或 `implicit-tls`（默认端口 465），确保服务器信任邮件服务商的证书，且发件地址获准发送。配置用户名时必须同时注入密码。仅当可信中继明确支持免认证时才省略两者。
- 这是跨公司的账号恢复通道，在 API 进程级配置。重置码不会写入租户发件箱。配置变更后重启所有 API 副本。在客户授权的验收环境中，用受控邮箱验证实际投递。
- 账号应绑定本人可用的唯一邮箱。找回时按资料中的地址原样填写，区分大小写。系统在一分钟内最多为同一个账号发一次重置码。每次重新发码后旧码失效，最新重置码可在 15 分钟内使用一次。新密码需为 8 至 128 个字符，首尾无空格，且与原密码不同。重置成功后，该账号在所有公司的旧会话都需要重新登录。
- 如 API 返回 `AUTH_RECOVERY_UNAVAILABLE`，检查环境变量和 API 进程是否已重启。配置有效时，界面统一提示已受理，避免披露账号是否存在。邮件未到达时，核对地址、账号状态和垃圾邮件目录，检查 API 日志中的 `Password recovery delivery failed` 及服务商投递记录。排除故障后重新申请，不要在日志或工单中粘贴重置码。

## 旧账号升级与回退

新建、导入或修改密码时，系统使用 PBKDF2-HMAC-SHA256 派生 256 位密钥，每次独立生成 128 位随机盐，迭代 600,000 次。可继续使用旧版 SHA-256 凭据登录。旧账号首次成功验证密码后自动升级，错误密码不会改写凭据。尚未成功验证密码的旧账号仍保留旧格式，可通过管理员重置或本人改密升级。

升级前备份数据库，切换全部 API 副本后再恢复写入。旧版本无法读取已升级的密码。回退到旧版时，应配套恢复升级前的数据库副本，并核对备份后产生的变更。登录选择公司的短期票据在升级或改密后可能失效，重新输入账号密码即可。

## 隔离验收

仅在可丢弃的测试数据库和本机 API 上运行。测试程序会使用管理员创建临时账号、控制重置码过期时间并清理测试记录。API 与测试进程使用相同的数据库和以下配置，不设置 SMTP 用户名、密码。选择空闲的本地端口，确保两者位于同一网络命名空间。

```dotenv
OPENCORE_RECOVERY_SMTP_HOST=127.0.0.1
OPENCORE_RECOVERY_SMTP_PORT=41125
OPENCORE_RECOVERY_SMTP_TLS=plain
OPENCORE_RECOVERY_SMTP_FROM=accounts@example.test
```

设置测试进程的 `OPENCORE_SMOKE_BASE_URL` 为本机 API 根地址，不含 `/api`。设置 `OPENCORE_SMOKE_ADMIN_USERNAME` 和 `OPENCORE_SMOKE_ADMIN_PASSWORD` 为临时管理员凭据。启动已迁移和初始化的 API 后执行 `pnpm smoke:auth-recovery`。程序自行监听本地 SMTP 端口，检查收信、过期、并发提交、重复使用、旧会话失效和新密码登录。若验收环境已关闭 Swagger，使用 `OPENCORE_SMOKE_CHECK_DOCS=false` 跳过文档检查。

浏览器用例见 `tools/smoke/phase1-recovery.ts`。在同一隔离环境启动管理后台，设置 `OPENCORE_SMOKE_ADMIN_BASE_URL`，执行 `pnpm smoke:admin-phase1`，其中包含忘记密码、多公司选择、修改个人资料、退出其他设备和修改密码。浏览器和接口验收共用收件端口时需串行运行。明文 SMTP 仅用于本机隔离测试。
