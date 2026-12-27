# Design

## 依赖

`@deepseek-ai/dsh*` 精确锁定 0.4.0-rc.1，Cordis 4.3.0、schemastery 3.21.0 等配套包随宿主升级，不用 `overrides` 压制 peer 冲突。插件的 Cordis peer 改为 `~4.3.0`。宿主加载插件时只校验 `@deepseek-ai/dsh*` 的 peer，Cordis 范围只影响依赖解析。命令与输入触发的服务定义已从界面包拆出，插件同时依赖并注入 `dsh-client-commands`、`dsh-client-input-trigger`。

只支持 0.4.0-rc.1。0.3.x 用户留在 v0.9.8，不为旧宿主保留分支。

## 影响插件的宿主变化

| 变化 | 旧写法在新宿主上的后果 | 处理 |
| --- | --- | --- |
| `ctx.on` 第三个参数不再接受布尔值 | 不报错，Worker 审批的处理器失去优先，可能被宿主先行弹出 | 改传 `{ prepend: true }` |
| 关联服务键改用冒号 | 目前由宿主静默兼容，后续移除 | 改为 `remote:cliworker` |
| 子会话创建不再接受 `seed` | Worker 分支创建失败 | 先用 `sessionData.create` 写入继承记录，再 `createFromData` |
| 子 Agent 能力声明去掉 `outputSchema` | 类型不符 | 删除该字段 |
| `popupFor()` 只公开 `dismiss()` | 类型不符 | 使用前检查 Web 实现提供的 `open` 与 `state`，缺少时给出已有的本地化提示 |
| 项目行支持多目录与环境 | 新增的悬浮提示可能遮住 Worker 面板 | 补充选择器，范围仍限主会话浮层 |
| 消息来源声明移到 `dsh-llm/types` | 类型合并可能丢失 | 改声明位置 |

分支回滚时归档子会话原先读取不存在的 `workspaces` 服务，一直没有生效，改为 `workspaceRegistry`。归档不阻塞调用方：宿主停止并归档主会话时占着工作区写队列等 Worker 停下，若 Worker 的清理又等同一队列就会死锁；归档失败只记日志，不掩盖原始错误。

## 随包四包

补丁迁到官方 tag `dsh-v0.4.0-rc.1`。会话统计改用宿主新的 `sessionStats` 投影，去掉旧的估算依赖，保留插件的未知用量、积分与来源显示。旧目标目录保留。

## 分支续聊失败（Desktop 实测发现）

- 每个 Worker 在宿主里用私有路由 `worker/<workerId>`。分支种子原样带入源 Worker 的 `request/header`，宿主 compaction-basic 在首步把它判成切换模型，要求目标路由有已知上下文容量；插件不猜容量，于是报 `MODEL_SWITCH_COMPACTION_FAILED`，分支初始化失败且之后每次发送都失败。
- 0.3.0-rc.5 的宿主判断相同，属旧有问题；原用例未装载压缩组件，因此没有发现。
- 写入种子时把 `request/header`、`request/context`、`model/selection` 的私有路由改为分支自身；助手消息来源保留源 Worker。不伪造上下文容量。
- 修复前已建出的坏分支不自动修补，从源 Worker 重新分支即可。
- 复测又发现分支没有带上源 Worker 的 `level`，「询问」会变成跟随主对话的「自动审批」。分支是同一对话的延续，改为一并继承用户所选档位（含完全权限，用户已在源 Worker 确认过）；没选过的仍跟随主对话。

## 命令文字残留与列表 Token 为 0

- 宿主把返回 `handled` 的命令文字交给命令来源清除。`/model` 等弹窗在选择后清除；`/fork`、`/goal`、`/feedback` 立即执行却没有清除。改为执行前发送宿主的 `slash/input-consume-token` 事件，由宿主核对文字未变后删除；命令不可用时不清。分支请求随后失败时文字已清，错误仍由分支控制器提示。
- 切换列表与活动列表读取宿主 `tokenUsage` 投影。CLI 的用量不写入宿主会话日志，所以所有 Worker 都是 0，不限于分支。Host 按已保存的回执算出总数，随现有 Worker 快照下发，不增加连接；随包 ui-session 新增 `provideTokenTotals`，ui-subagent 优先采用，值为 null 时不显示。不向宿主日志补写用量，避免重复计账。
- 只有单次运行回执的 CLI（如 Claude Code、Grok、ZCode、MiMo、TRAE CN）显示最近一次运行，与会话内统计一致；运行中显示上次结算值。
- 发布前复核补四处：没有已存回执的已结束 Worker 改读自身运行记录（运行中的不读，避免把部分用量当结算值）；头部为面包屑上的每个会话各订阅一份快照，头部卸载时释放；总数按父会话整份替换，重新绑定后的旧子会话不留数值；宿主目标条未挂载时 `/goal` 视为不可用，保留文字。
- 已知限制（第二轮复核提出，均为少见情况，本版不改）：上级会话已从会话列表移除但目录仍可打开时，其列表不补订阅；Worker 随换段迁到另一父会话后，旧子会话的数值保留到重启；目标条因渲染异常退回宿主原版后，`/goal` 仍会清掉文字；首次打开含旧 Worker 的父会话要读一次运行记录，7 个约 1 MiB 的模拟记录耗时 47–104 ms，之后走缓存。
