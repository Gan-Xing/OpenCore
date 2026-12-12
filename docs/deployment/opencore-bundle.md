# OpenCore 私有化源码交付包

仅向已约定源码交付范围的客户提供。包内包含应用、开发工具、测试、迁移、文档、补丁和依赖锁文件。交付前复核提交内容及[第三方许可清单](./opencore-third-party.md)。打包不改变仓库的许可声明，[离线授权文件](./opencore-license.md)另行签发。

## 交付方构建

在 Linux 上使用 Node.js 22 或更高版本、Git 2.46 或更高版本及 GNU tar。进入通过验收的干净仓库根目录，核对提交号。以下示例将输出写到仓库外。每次使用新的空目录或新的版本号，已存在的归档或清单会阻止写入。

```bash
git rev-parse HEAD
node --test tools/scripts/distribution/bundle.test.cjs
node tools/scripts/distribution/bundle.cjs build \
  --version 0.2.0-rc.1 --out /secure/releases
```

交付物为 `opencore-0.2.0-rc.1.tar.gz` 和同目录的 `opencore-0.2.0-rc.1.manifest.json`。清单包括产品、版本、完整提交号、文件名、字节数和 SHA-256。用相同工具版本、提交和发行版本号重复打包应得到相同的摘要。包内根目录的 `opencore-release.json` 提供版本和提交信息，交付环境无需 Git 元数据。

工具从 Git 导出已提交文件，排除 `.opencore` 工作状态，保留根目录的 `.env.example`。对每个源码文件核对 Git 对象，拒绝链接、子模块、保留路径、常见密钥文件、数据库转储和归档。当前仅支持本仓库使用的 ASCII 文件名及不超过 128 MiB 的源码归档。路径与密钥特征检查无法识别任意格式的口令。配置、授权签名私钥、客户数据和备份始终放在仓库外。

## 客户验收

通过可信的独立渠道获取发行方的完整提交号和 64 位小写 SHA-256，核对清单。若同时修改归档与清单，单靠清单无法验证来源。以下命令在同一目录读取这两个文件。校验失败时停止操作，向交付方核对。已有可信副本的客户也可在解压前运行其中的 `bundle.cjs verify`。

```bash
set -eu
file="$PWD/opencore-0.2.0-rc.1.tar.gz"
test "$(sha256sum "$file" | cut -d' ' -f1)" = "${EXPECTED_SHA256:?请先设置经独立核对的摘要}"
mkdir -m 700 ./install-0.2.0-rc.1
tar --no-same-owner -xzf "$file" -C ./install-0.2.0-rc.1
cd ./install-0.2.0-rc.1/opencore-0.2.0-rc.1
node tools/scripts/distribution/bundle.cjs verify --file "$file" --sha256 "$EXPECTED_SHA256"
pnpm install --frozen-lockfile
pnpm prisma:generate
```

校验工具使用 Node.js 内置模块和 GNU tar。源码包不含依赖缓存，构建环境需要 pnpm 10.12.1、可用的依赖源或预先准备的匹配缓存。随后按[安装、演示与升级手册](./opencore-distribution.md)准备专用服务及受保护的配置文件。旧实例保留独立目录和可恢复的备份，禁止在客户环境执行会写入演示数据的常规发布门禁。
