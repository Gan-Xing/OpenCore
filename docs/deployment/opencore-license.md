# OpenCore 私有化交付的离线授权核验

交付方使用 Ed25519 签发授权文件。客户可在无网络环境核对签发方、产品、客户、安装标识及授权期限。客户管理账号与员工权限仍由系统的组织和角色功能控制。该工具不修改登录，不触发停服，不设定价格，也不授予代码分发权。实际使用和分发范围由双方另行确认。

## 交付前准备

1. 使用 Linux 和 Node.js 22 或更高版本，在 OpenCore 根目录执行命令。工具只依赖 Node.js 内置模块。执行 `node tools/scripts/distribution/license.cjs --help` 可查看参数。
2. 客户先为目标环境生成独立配置，将其中的 `OPENCORE_INSTALLATION_ID` 和约定的客户代号提供给签发方。每个独立安装使用不同的标识，升级与原实例恢复时保持不变。无需发送完整配置、数据库连接地址或登录密码。
3. 签发方在仓库与发行目录外准备加密存储中的专用目录，权限为 `0700`。示例使用 `/secure/issuer`。客户在目标主机准备自己的受控目录，示例使用 `/secure/customer`。所有路径都使用绝对路径。工具拒绝覆盖已有文件。

## 签发方操作

每个签发密钥只需生成一次。私钥为未加口令的 PKCS#8 文件，只允许签发账号读取，权限为 `0600` 或 `0400`。将密钥加密备份，禁止放入发行包、客户主机、日志和代码仓库。

```bash
node tools/scripts/distribution/license.cjs keygen \
  --private /secure/issuer/signing.pem \
  --public /secure/issuer/opencore.pub
```

记录输出的 `publicKeySha256`，通过客户已有的可信渠道单独核对。交付包中的公钥及其旁边的摘要如果同时被替换，仅依靠这两个文件无法确认签发方。

将下列客户代号、实例标识、授权编号以及日期替换为已确认的交付记录。客户代号可以使用中文。填写不含个人信息的代号可以减少命令行历史和进程参数中的隐私风险。

```bash
node tools/scripts/distribution/license.cjs issue \
  --private /secure/issuer/signing.pem \
  --out /secure/issuer/grant-001.json \
  --customer example-company \
  --installation 50db91ec-032e-4745-99f0-f182c3ba8f26 \
  --license grant-001 \
  --from 2026-12-01 --until 2027-11-30
```

授权编号与实例标识区分大小写，最长 128 位，首位为英文字母或数字，其余可用英文字母、数字、句点、下划线或短横线。客户代号最长 128 个 UTF-16 单元，禁止首尾空白和控制字符。工具不维护授权台账，签发方负责登记唯一编号和续期记录。授权文件内容为明文，包含签名，须保持原始编码和字段顺序。

## 客户核验

只接收公钥和授权文件。以部署账号将文件保存到受控目录，设为 `0600`，不要建立硬链接或符号链接。先将公钥摘要与独立渠道收到的值逐字符比较，再按交付记录提供预期参数。不可从待验文件自行提取这些预期值。

```bash
sha256sum /secure/customer/opencore.pub

node tools/scripts/distribution/license.cjs verify \
  --public /secure/customer/opencore.pub \
  --file /secure/customer/grant-001.json \
  --customer example-company \
  --installation 50db91ec-032e-4745-99f0-f182c3ba8f26 \
  --license grant-001
```

成功时退出码为 0，输出包含 `"status":"verified"`、产品 `opencore` 与到期日。签名始终覆盖授权编号。省略 `--license` 时不会对照外部台账比对编号，正式交接建议提供该参数。起止日均按 UTC 自然日计入有效期。在起始日之前、截止日之后验证均失败。

如需在交付流程中使用授权文件，在客户配置内同时提供以下三项。保持该配置中的 `OPENCORE_INSTALLATION_ID` 与签发时一致。演示环境不使用客户授权文件。

```dotenv
OPENCORE_LICENSE_CUSTOMER=example-company
OPENCORE_LICENSE_PUBLIC_KEY=/secure/customer/opencore.pub
OPENCORE_LICENSE_FILE=/secure/customer/grant-001.json
```

## 核验失败与续期

| 错误码后缀                             | 处理方法                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `USAGE`、`PATH`、`FILE`、`PERMISSIONS` | 确认参数不重复、目录存在、文件位于部署目录之外、文件属主及权限正确。新签发使用未占用的文件名。   |
| `KEY`、`FORMAT`、`SIGNATURE`           | 暂停交接，核对受信公钥指纹、产品、授权文件原件及签发记录。不要手改文件或从待验文件导入新的公钥。 |
| `BINDING`                              | 核对客户、实例与授权编号。新实例需重新签发。                                                     |
| `NOT_YET_VALID`、`EXPIRED`             | 核对系统 UTC 时间和约定期限。需要续期时使用新授权编号和新文件名签发，经验证后切换配置。          |

离线核验依赖受信公钥、本地时钟及配置完整性，不提供联网吊销、硬件防复制或服务器数量统计。私钥泄露时应停用该密钥，通过独立可信渠道更新客户信任的公钥，并重新签发。旧公钥未被替换的离线实例无法自动得知密钥失效。

## 开发复验

运行 `node --test tools/scripts/distribution/license.test.cjs`。测试使用临时密钥与虚构客户，覆盖签发、验签、日期边界、错误客户或安装、伪造和格式异常、覆盖保护及文件权限。
