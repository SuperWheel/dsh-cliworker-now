## Why

两份用户反馈，都出自 Windows、DSH Desktop 0.2.2-rc.5、CLI Worker 0.9.3：

- **渲染进程 OOM**（邮件反馈）：Windows 11 上启用插件后冷启动，渲染进程约 13 秒从 4.0 GB 涨到 4.58 GB 后「Desktop renderer exited: oom」，停用插件约 750 MB 稳定。报告人二分确认，去掉思考记录包装器 `installHarnessReasoningRecords`（`src/client/index.tsx:118`、`src/client/harness-reasoning-records.tsx`）即不再 OOM。2026-12-02 对照 DSH 0.2.2-rc.5 槽位源码用真实 SlotCore 探针复现：同一窗口有两份包装器实例时，双方互相把对方的 `Bound` 当作原生组件再包一层，六轮微任务注册 14 次仍未收敛，包装链无界增长。第二份实例的来源（停用后残留注入、热切换重挂）未现场证实。
- **issue [#20](https://github.com/SuperWheel/dsh-cliworker-now/issues/20)**：9 条派遣调度与并发边界问题。2026-12-02 在 main `5fbea2db`（v0.9.4）上逐条核实，5 条确认、4 条部分成立，严重度均为中。

面板需求：REQ-0143（目标版本 0.9.5，P0）。背景、证据和需求明细见 PRD `doc/prd/2026-12-02-v0.9.5-oom-dispatch-fixes-PRD.md`，面板快照见 `pm.prd`（`doc/prd/2026-12-03-v0.9.5-REQ-0143.md`），这里不重写。

成功指标：报告环境冷启动 60 秒内渲染进程峰值内存，基线 4584 MB 后 OOM，目标不超过 1050 MB（停用插件基线约 750 MB 加 300 MB）。

## What Changes

- **思考区**：删除对 `conversation.chat.node` 中 `assistant-step` 的追踪与影子注册，不再借用原条目 `children`；限高滚动改在官方 `conversation.chat.reasoning.body` 槽位以固定优先级注册一次，只作用于已绑定 CLI 子会话，已有第三方正文定制时让位。标题改用原生「思考」（2026-12-02 用户确认），不再显示「思考记录」。
- **客户端单实例**：每个渲染窗口只保留一个活跃客户端安装，新实例接管前释放旧实例的槽位注册、订阅与注入。
- **任务结果预算**：`jobs.start` 结果先写元数据，`response` 最后并按剩余 UTF-8 字节预算截断，整体不超过 12000 字节且是合法 JSON。
- **同级派遣上限**按本轮发起者校验与计数，主 Agent 续聊与用户续聊不受限。
- **同级派遣审批**在原询问位置不可用时回退主对话提问卡片，主对话也不可用才拒绝并在过程写明原因。
- **目录探测去重**：选型授权结果传给启动阶段，启动前只核对项目、账号、来源是否变化。
- **原生显示**按 runId 短期保留已结束轮次的终态，挂接较早轮次时直接收尾。
- **管理操作空闲判断**与调度占用判断共用同一组来源，队首派发凭认领标识放行。
- **只读能力前置**：Kimi（非原生桥）、Qoder、Qoder CN、豆包 CLI 的只读派遣在版本选择与模型询问前拒绝，不写偏好。
- **隔离副本**按最终可写性调度；复制后校验主目录变化；已绑定副本续聊的启动前授权使用副本目录。
- **Pi / OMP 账号忙**且无目录缓存时进入可见、可取消的账号等待，不再约 30 秒后报错。
- **跨账号续接标记**记录重建会话所属账号，切回原账号的瞬态错误不再迁移到新会话。
- **Pi / OMP 目录暂时性失败**（2026-12-03 实机验收发现，v0.9.4 起既有）：服务商 `/models` 探测超时、限流、5xx 或网络异常导致零模型时，不再提示「当前账号暂无可用模型，请登录或刷新」，改为说明暂时无法确认并请重试；暂时性失败有一次有界重试。仍坚持未确认不启动，不回退旧目录。

## 范围外事项

- issue #20 的功能请求「每个子 Agent 单独配置模型和思考强度」：现有能力已满足（每次调用新子 Agent 可重新选择，Worker 对话中可继续调整），本次不做，回复 issue 时说明用法。
- 不恢复「思考记录」自定义标题：标题由原生父行生成，DSH 没有会话级标签接口。
- 不修改 DSH 核心或 runtime-host 的槽位与注入撤回机制；插件侧只做去重与防御，核心问题报告上游。
- 不采纳「Worker 面板仅在侧栏可见时渲染」作为 OOM 修复：它不切断注册循环。
- 不处理 Linux CI 已知失败用例。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `worker-conversation-interaction`：思考区呈现、客户端单实例、管理操作与待发队列占用判断。
- `worker-dispatch`：同级派遣上限、同级派遣审批落点、只读能力前置判定、同次派遣复用目录授权、同目录写任务按最终可写性调度。
- `worker-run-outcomes`：任务结果在输出预算内保持完整。
- `native-cli-conversations`：原生显示子会话挂接已结束轮次。
- `isolated-workspace`：副本创建时基线一致、副本中运行时的授权目录。
- `cli-account-isolation`：Pi / OMP 账号忙时派遣排队、跨账号续接标记区分所属账号。
- `cli-model-discovery`：账号模型目录暂时无法确认时的提示与有界重试。

具体条款以 `specs/` 下的增量为准。

## Impact

- Client：`src/client/harness-reasoning-records.tsx`、`src/client/index.tsx`（注册点与样式）、客户端安装入口的窗口级去重。
- Host：`src/host/service-launch.ts`（结果序列化、启动前授权复用、终态保留）、`runtime.ts`（`assertSiblingCapacity`、`submit` 只读判定、`assertManagedIdle`、`drain`/`canIsolate`、跨账号续接）、`service-dispatch.ts`（`siblingDispatch` 询问位置、`chooseDispatch` 授权结果）、`service-tools.ts`（只读前置判定）、`service-permissions.ts`（审批回退）、`service-harness.ts`（`waitHarnessRun`）、`service-models.ts`（`busyAccountCatalog`）、`isolated-workspace.ts`（复制后校验）、`account-models.mjs`、`pi-native-catalog.mjs`、`pi-omp-bridge.mjs`、`adapters.ts`、`catalog-notice.ts`（目录暂时性失败分类与提示）、`storage.ts`（Worker 记录新增字段的读写兼容）。
- 测试：思考区真实 SlotCore 双实例用例与各条关联回归，见 `tasks.md`。
- 文档：`doc/design.md` 思考记录条目、README 与 `doc/feature-details.md` 中思考记录的描述。
- 协议：Host 与 Client 同包发布；Worker 记录新增字段需兼容 0.9.4 旧记录。
