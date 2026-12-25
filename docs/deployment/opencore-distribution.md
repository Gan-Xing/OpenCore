# OpenCore 私有化部署与演示

这份流程面向拿到源码交付候选包的技术人员。准备 Linux、Bash、Node.js 22 或更高版本、pnpm 10.12.1、PostgreSQL 16、Redis 7 和 S3 兼容对象存储。使用普通部署账号。每个运行实例使用独立目录、数据库、Redis 逻辑库、对象桶和配置文件。

先按[源码包说明](./opencore-bundle.md)独立核验摘要、解包、冻结安装依赖并生成 Prisma 客户端。客户和演示分开解压，目录及上级目录不要放开发用的环境文件。请使用下列命令，避免在客户环境运行会重置开发数据的常规发布门禁。

## 新客户安装

进入刚解压的发行目录，先在目录外生成受保护的配置。配置文件同时含初始管理员口令和服务密钥，禁止作为登录说明发送。

```bash
install -d -m 700 "$HOME/.opencore-private"
file="$HOME/.opencore-private/customer.env"
pnpm opencore init --file "$file"
```

按[配置手册](./opencore-config.md)填入真实的服务连接和管理员邮箱。要使用[离线授权](./opencore-license.md)时，另填发行方公钥、客户名及授权文件，确认安装 ID 与授权一致。不要把签发私钥交给客户。

```bash
pnpm opencore check --file "$file"
pnpm opencore install --file "$file"
pnpm opencore status
```

预检执行配置、授权（已配置时）、端口、数据库及存储检查。它不执行迁移、种子和业务写入，也不能代替实际读写测试。安装再次预检，构建前后端，执行迁移，绑定安装身份，创建管理员并在回环地址启动。默认从本机访问 `http://127.0.0.1:39574`。首次登录后核对账号、名称、Logo、空业务列表、权限和文件读写。更换管理员密码并从私有运行配置移除初始密码。按[邮件配置](./opencore-account-recovery.md)验证收信。

`status` 只检查本目录服务进程、API 就绪和登录页。对外服务另需配置受控 HTTPS 代理并从客户网络验证两端域名、证书及登录。脚本使用本机后台进程，不接管系统开机启动或监控。

## 演示

在第二份独立解压目录操作。初始化后按[演示配置](./opencore-config.md)准备名称匹配的空库和私有桶。所有服务地址使用回环地址。禁止填入真实客户信息、外发凭据和正式授权。使用私有配置中的随机管理员密码登录，不对外开放管理员账号。

```bash
demo="$HOME/.opencore-private/demo.env"
pnpm opencore init --demo --file "$demo"
# 先填写独立服务连接，再执行下列命令。
pnpm opencore check --mode demo --file "$demo"
pnpm opencore demo --file "$demo"
```

打开本机 `http://127.0.0.1:39674`，确认登录页和工作台都显示演示提示。登录后展开导览，依次查看工单、对照报表并打开客户列表。演示使用已有样例数据，导览根据登录者权限显示入口。停止后要继续同一套演示时使用以下命令。恢复演示会执行正常升级检查及迁移，不重新写入样例。要从头演示请另备全新空资源，不清空原实例。

```bash
pnpm opencore stop
pnpm opencore demo --resume --file "$demo"
```

## 客户升级与回退

1. 按[备份与恢复手册](../quality-cycle/phase-1/delivery.md)进入维护窗口，暂停调度和写入。进入原版本目录执行 `pnpm opencore stop`，在受保护位置备份数据库、对象和配置密钥，复核备份摘要并保留旧版程序。旧版未使用此入口时须按原进程管理方式停服。
2. 在新的解压目录继续使用相同安装 ID、存储和历史密钥。执行下面的检查和升级。对没有安装身份的旧版，只有在核实原库、恢复演练和完整备份后才给两条命令添加 `--adopt`。该选项不能改写已绑定的身份或把演示转为客户。
3. 用旧账号核对角色、客户、金额、附件、名称与登录，确认无未完成迁移后再开放业务。若失败，保持停写并在另一组空资源中还原旧备份与相配套的程序。不要单独回退程序并继续写新版库。

```bash
pnpm opencore check --mode upgrade --file "$file"
pnpm opencore upgrade --file "$file"
pnpm opencore status
```

同一客户版本停服后也用升级入口重启，不会重新创建管理员。部署失败先检查 `.opencore/run/` 中仅供运维读取的日志及数据库状态。已有用户的实例不得再次执行首次安装。若迁移部分完成而初始化未成功，保留失败现场，先诊断再使用备用空资源恢复。异常中断遗留 `distribution.lock` 时先核实没有部署进程再处理。

### 升级到扩展与二次开发版

从 0.5.0 候选版升级时增加 `20261225220500_studio_extensions`。迁移保留原模块、版本和订单，加入可空的扩展快照与企业设置、并行审批人和事件表。扩展中心入口是 `/tools/extensions`，沿用 `tool.studio` 套餐项。内置完整套餐下的系统平台管理员和企业负责人增加 `tool:studio:install` 和 `tool:studio:subscribe`。本次迁移不自动改动自定义套餐下的角色。新开企业、调整套餐模块或切换套餐时，受保护的企业负责人角色按当前套餐重新计算权限。包含工作台时会获得这两项权限，移除工作台会一并撤销。其他角色请按[角色对照](../development/business-extensions.md#角色对照)显式开通。迁移保留本地菜单的改名和停用状态，不需要重新执行种子。

已有扩展的实例在执行 `check --mode upgrade` 和 `upgrade` 时，会用目标版本读取当前安装目录及已发布的企业配置，检查生效扩展的接口区间与本企业依赖。预检失败时保持旧版数据库不变。先回到原版修复配置、更新扩展或停用不兼容的扩展和依赖方。停用后仍保留安装信息，文件格式损坏时也要先修复。预检不替代外部集成联测，升级后仍要用企业账号复核角色、审批列表、报表和订阅游标。

备份包含扩展时，核对 `metrics.extensions` 中的安装数、企业设置数、在审投票、事件数与指纹。旧备份没有这项指标，请用匹配的程序和数据库恢复后再升级。外部处理程序、令牌和已消费位置由集成方单独保管。恢复后先核对最后成功处理的事件和外部写入，再恢复订阅，避免重复入账。

### 从业务模板版升级到成套业务模块版

升级入口按次序执行 `20261225200000_business_supply` 和 `20261225210000_business_supply_catalog`。前者增加供应链表和可空的审批关联字段，后者注册四个菜单、18 项权限及完整套餐中的 `business.supply`。无需重新执行种子。自定义套餐和普通岗位需由管理员按[岗位权限表](../development/business-supply.md)自行开通。原有工作台记录保留，引用已审批的申请时会新建一张采购单，不会自动把全部旧申请记作已下单。

恢复带业务单据的快照时，对照 `metrics.supply` 核对单据、明细、待审数、库存指纹、流水及人民币应付金额，并抽查一张采购单的收货和付款记录。旧快照没有这一组数据时，使用对应的旧版本恢复，再按升级流程引入新表。详见[第四阶段恢复演练](../quality-cycle/phase-4/acceptance.md)。

## 仅供发行方的回归验证

`pnpm dist:test` 运行配置、归档、授权、身份绑定和许可清点用例。另在解压后的隔离测试实例运行 `pnpm smoke:admin-distribution`。显式设置 `OPENCORE_PHASE2_DISPOSABLE=true`、`OPENCORE_DISTRIBUTION_TEST_MODE=demo` 或 `install`、`OPENCORE_DISTRIBUTION_TEST_FILE` 指向同一份私有测试配置。需要本机 Chromium，可通过 `OPENCORE_SMOKE_CHROME_BIN` 指定。可选 `OPENCORE_PHASE1_EVIDENCE` 沿用现有截图路径。测试会登录并核实真实数据、版本和页面，禁止指向客户实例。
