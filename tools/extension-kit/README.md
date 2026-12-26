# OpenCore 扩展开发包

使用 Node.js 22 或更新版本。直接运行 TypeScript 示例需要 Node.js 22.6 或更新版本。在源仓库根目录执行 `pnpm extension:kit ../my-kit` 生成独立目录。已取得开发包时从此目录直接开始，CLI 没有外部运行时依赖。将下列示例中的目录改为自己的新目录。命令拒绝覆盖现有项目或文件。

```sh
node cli.cjs init travel_claims ../travel
node cli.cjs check ../travel/extension.json
node cli.cjs simulate ../travel/extension.json ../travel/record.json
node cli.cjs pack ../travel/extension.json ../travel-1.0.0.ocx.json
node cli.cjs compare examples/expenses-1.0.0.json examples/expenses-1.1.0.json
node cli.cjs check examples/expenses-1.0.0.json 1.1.0
```

编辑 `extension.json`，替换发布者、字段、规则、审批岗位和透视报表。新增字段应先设为可选，避免阻止客户旧记录升级。岗位用小写编码，安装时绑定本企业在职人员。源码中的 `worker.mts` 留在企业自己的进程，不能放进上传包。开发包里提供的 .d.ts 支持 TypeScript 编辑器。可用 `parseExtension`、`assertEngine`、`validateExtensionRecord` 和 `workflowPath` 写自己的测试。

文件格式为 `opencore.extension/v1`。版本和接口范围使用三段稳定版本号，区间含下限、不含上限。本开发包为 1.2.0，使用 1.1.0 扩展引擎。开发包、扩展接口和产品版本各自编号。离线检查只验证声明及接口范围。在企业后台“工具 → 扩展中心”上传 `.ocx.json`，选取角色和成员，执行预检。只有在线预检才检查现有单据、依赖、并发修改和账号。交付时通过可信渠道发送 pack 打印的 SHA-256。管理员可在扩展中心粘贴摘要，文件不匹配时无法继续预检。摘要不能证明发布者身份。

## 使用外部处理程序

安装后，在扩展中心复制模块 ID。为独立账号仅授予所需模块的读取角色、工作台 read、export、subscribe 权限。通过安全的环境配置传入 `OPENCORE_API_URL`（例如 `https://example.org/api`）、`OPENCORE_MODULE_ID` 和有效的 `OPENCORE_TOKEN`。令牌不得写入源码或上传包。HTTP 只接受本机回环地址。

```sh
node --experimental-strip-types ../travel/worker.mts
```

### 由服务端保存进度

在扩展中心打开“对接授权”。先登记独立账号、模块、允许接收的事件和到期时间。一个账号只对应一个程序。涉及已登记模块或账号的所有组合都需要登记，包括继续使用旧接口的组合。建议暂停相关消费者后统一配置。

```sh
OPENCORE_MANAGED=true node --experimental-strip-types ../travel/worker.mts
```

此模式由服务端记录最后确认位置，忽略本地 `OPENCORE_CURSOR`。首次托管从 0 开始。切换旧系统时先准备好历史去重记录。一次调用 `consumeGranted(handle, limit)` 拉取 1 至 100 条中的一页，默认最多 50 条。示例仅打印事件键、类型和版本，然后确认整页。正式接入前请用企业自己的幂等业务写入替换打印操作。不要拿这个打印示例直接消费业务账号的订阅。

回调失败不会确认。确认时令牌、授权版本或权限变化也可能导致整页重发。将实例与企业标识加在示例的模块和事件序号前，作为业务去重键。每个订阅只启动一个活动消费者。暂停后新的拉取和确认都会被拒绝，重新授权从上次确认位置继续。扩大订阅范围不会自动重放已确认位置以前的事件。

### 客户端自行保存进度

不设置 `OPENCORE_MANAGED` 或设为 `false` 时走旧的 `signals` 接口。该程序只读一页，在终端输出事件及检查点。生产集成要自行持久化游标。按实例、企业、模块及订阅账号分开保管，将上次成功处理的十进制字符串作为 `OPENCORE_CURSOR`，首次用 `0`。将业务写入与去重键一起提交，成功后再保存检查点。重复读取可以重放。变更订阅类型或读取范围后需要回补时，从旧游标重新读取并去重。令牌到期应重新登录。

事件仅指向原单，没有单据快照。读取时仍会校验当前权限，已删除记录的事件随记录移除。事件发生后原单可能变化，涉及付款等操作时须再次核对状态与版本。此示例不触发付款，也不会自动访问任何第三方。
