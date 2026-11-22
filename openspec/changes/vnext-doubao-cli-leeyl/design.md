# Design

> 状态：已立项（2026-11-22），尚未编码。标「待探测」的行为必须先在第 1 节任务里实测；实测结果与本设计不符时，先改本文件再编码。旧变更 `add-doubao-cli` 的纯文本受限方案（`doubao-text-v1`）作废，不迁移。

## 背景

旧方案为纯文本输出设计了受限 runner（见 `git show 38b00d5^:openspec/changes/add-doubao-cli/design.md`）。2.37.2 已开放 stream-json，因此改用常规原生桥接入。程序发现、账号终端、停止取证、图标这几部分沿用旧设计中仍然成立的内容。

## 通道选择

| 候选 | 结论 |
| --- | --- |
| 官方 CLI 2.37.2 `-p --output-format stream-json` | **采用**。结构化事件、真实会话 ID、本地工具；个人账号可用 |
| 官方 CLI 交互界面加伪终端 | 不采用：输出给人看，审批要靠模拟按键 |
| `--service-start` 远程派发 | 不采用：常驻、经字节推送通道收任务，越出 Worker 生命周期 |
| Fullstop000/doubao-cli | 不采用：冒充豆包工作桌面端调用私有接口（`aid=1044603`，协议版本写死 2.32.10），有风控风险；命令行只输出终态 JSON，审批必须在真实终端里输入 |
| dsh-doubao-painter（CDP 驱动 App） | 不采用：只能出图，没有事件流，只支持 Windows |
| 火山方舟 API（ai4j 的做法） | 不属于「豆包 CLI」；需要付费 Key。可另立「其他服务商」预设 |

## 模块边界

| 层 | 位置 | 内容 |
| --- | --- | --- |
| 共享 | `src/shared/types.ts` | `CLI_IDS` 追加 `doubao`，`CLI_LABELS.doubao = '豆包 CLI'`，短名 `doubao` |
| 共享 | `src/shared/worker-permissions.ts` | `LEVELS.doubao`：「自动审批」「完全权限」的豆包专属文案；「询问」按探测结果决定；`workerPlanSupported` 返回 false |
| 共享 | `src/shared/conversation-features.ts` | 不支持分支（没有原生 fork）、不支持运行中引导；`expectedTransport` |
| 共享 | `src/shared/account-links.ts` | 单账号；扫码登录不打开浏览器链接 |
| Host | `src/host/routing.ts` | 别名 |
| Host | `src/host/index.ts`、`process.ts` | `doubaoExecutable` |
| Host | `src/host/adapters.ts` | 发现、启动器归一、身份与版本核对、目录查询 argv |
| Host | `src/host/native-worker.ts`、`native-bridge.mjs` | `doubao-stream-v1`，`doubao: ['native-doubao', 'runNativeDoubao']` |
| Host | `src/host/native-doubao.mjs`（新） | stream-json runner |
| Host | `src/host/accounts.ts`、`cli-account-binding.ts` | `auth status --verify` 解析；终端登录与退出；账号绑定指纹 |
| Host | `src/host/authorized-catalog.ts` | 解析 `model list --json` |
| Host | `cli-native-capabilities.mjs` | 原生能力类别：file-read、file-write、search、shell；技能目录待核实后再登记 |
| Host | CLI 更新模块 | 原地更新：npm 启动器加启动器自装主程序，遵守「只在原安装上更新」 |
| Client | `icons.tsx`、`assets/doubao.png`、i18n | 图标与限制说明 |
| 构建 | `scripts/build.mjs` | `native-doubao.mjs` 进入运行资源清单 |

## 程序发现与启动

1. 沿用 `resolveCliExecutable` 的顺序。自动发现时，如果 PATH 里的 `doubao` 指向 `…/@bytedance/doubao-cli/scripts/run.cjs`，且同包 `package.json` 的 `name` 匹配，就归一到 `<appRoot>/current/doubao[.exe]`。appRoot 在 darwin 为 `~/Library/Application Support/doubao_cli/app`，win32 为 `%LOCALAPPDATA%\doubao_cli\app`，其他平台为 `$XDG_DATA_HOME/doubao_cli/app` 或 `~/.local/share/doubao_cli/app`。
2. **待探测**：直接执行 `app/current/doubao` 与经启动器执行，行为是否相同（探测时用的是启动器）。如果不同，改为执行启动器并始终带 `DOUBAO_CLI_NO_UPDATE_CHECK=1`。
3. 身份与版本：`--version` 必须匹配 `^doubao (\d+\.\d+\.\d+)$`，且版本不低于 2.37.2。
4. 子进程环境设 `DOUBAO_CLI_NO_UPDATE_CHECK=1`；保留宿主代理环境变量。

## argv

```
<bin> -C <cwd> [--resume <id>] -p <prompt> --model <id> [--effort <e>] (--permission-mode always_allow | --dangerously-bypass-approvals-and-sandbox) --output-format stream-json
```

- `-C` 是原生选项，必须放在 `-p` 之前（`--help`：Native 选项必须前置）。实测顺序是 `-C … -p … --permission-mode … --output-format …`。
- 提示词作为单个 argv；续聊 ID 必须匹配 `^[A-Za-z0-9_-]{1,128}$`。
- stdin 建立后立即关闭。

## 权限映射

| DSH 档位 | 原生参数 | 依据 |
| --- | --- | --- |
| 自动审批 | `--permission-mode always_allow` | 原生「允许所有操作」，保留原生沙箱（沙箱范围待探测） |
| 完全权限 | `--dangerously-bypass-approvals-and-sandbox` | 原生「不受限网络与文件访问」，需 DSH 完全权限确认 |
| 询问 | 待探测 | 2.37.2 没有审批转交通道（没有输入流、没有审批工具参数）。若非终端下 `ask_always` 会如实拒绝并在事件流中给出拒绝结果，可考虑映射为「询问（自动拒绝）」；否则不提供 |

`ask_risky` 不映射到任何档位：实测它在非终端下放行了工作区内的编辑和命令，「风险」的判定范围不透明。

## runner：`native-doubao.mjs`

1. `io.spawn(argv, { stopSignal: <待探测>, onStdout, onStderr })`；关闭 stdin。
2. stdout 逐行解析 JSON（行长受 `maxNativeLineBytes` 限制）：
   - `system/init` → `io.session(session_id)`；续聊时校验 ID 一致。
   - `assistant` 里的 `tool_use` → 工具事件 RUNNING（name、input）。
   - `user` 里的 `tool_result` → 工具事件 COMPLETED 或 FAILED（按 `is_error`），输出受输出预算限制。
   - `stream_event` 里的 `content_block_delta/text_delta` → 正文增量。
   - `assistant` 里的 `text` → 正文完成（与增量对齐，参照 `native-claude.mjs` 的去重写法）。
   - `result` → 终态：`success` 且 `is_error` 为 false 时为 SUCCESS；否则为 ERROR，附 `result.content`。`tool_calls_truncated: true` 时提示工具记录被截断。
   - 其他 `type` 只作诊断。终态之后若还有对话输出，判为协议错误。
3. stderr：`[cli-chat] {json}` 只作诊断；`<code>: <消息>` 形式的原生错误（`login_required`、`conflict`、`invalid_arguments` 等）映射为用户提示。
4. 进程非零退出且没有 `result` → ERROR，附 stderr 原文（截断）。
5. 不合成 `reasoning`。**待探测**：stream-json 中是否有 thinking 块。有就按 Claude 的写法输出「豆包公开思考」。

## 停止

**待探测**：SIGINT 与 SIGTERM 下 CLI 是否以取消结束、事件流是否给出 `result`（cancelled），以及共享服务进程是否残留。旧调研的 2.31.3 结果：取消时调用 `chat.stop` 并等待完成；共享服务是独立进程组，空闲约 10 秒后自行退出。确认规则沿用旧设计：只有 CLI 自行以取消结束，或强制结束后本次启动的共享服务也退出，才报告成功；否则报告「停止未经豆包确认」。插件不终止共享服务。

## 账号

- 状态：`auth status --verify`。实测成功时输出「登录成功，账号已通过验证」、用户 ID、设备 ID。**插件不解析、不显示、不持久化用户 ID 与设备 ID**，只看退出码与错误前缀。
- 登录与退出：原生终端执行 `doubao login` / `doubao logout`（`--qr=png` 可输出二维码图片，可作为图形化登录的候选，按图形化登录指南另行评估）。
- 账号绑定：沿用旧设计，只用 `<数据目录>/doubao-cli-pc-login/generation` 的文件元数据作指纹，**不读取任何文件内容**（待核实该文件在 2.37.2 是否仍存在）。

## 模型目录

`model list --json` 是不发提示词的查询（实测 1.5 秒，stderr 有 `cli_task_*` 日志）。目录绑定账号指纹；查询失败时不发布目录。模型 ID 带日期后缀，会过期，所以不写死，每次以原生目录为准。

## 遥测与用量

`result` 只有 `log_id`、`message_id`，没有 token 或额度数据，用量保持「未公开」。额度耗尽或限流时的报错形态待实测，实测后补错误映射。

## 已知限制（界面如实标注）

- 云端工具（生图、生视频、联网等）的过程在事件流中不可见。
- 不支持规划模式、分支、运行中引导；「询问」档视探测结果而定。
- 豆包 App 内的提问卡片不能代答。

## 兼容性、风险与回退

- 新 transport，不影响已有 Worker。
- 风险：豆包事件流字段可能随版本变化。解析失败按协议错误结束，不猜测。最低版本锁 2.37.2，发现更高版本时照常使用。
- 风险：账号门槛由服务端判定，可能再次收紧；状态检查会如实显示 CLI 原文。
- 风险：`always_allow` 与完全权限下，豆包可以在工作区执行任意命令。与其他 CLI 一致，依赖原生保护。
- 回退：从 `CLI_IDS` 移除即可隐藏入口；已有 `doubao-stream-v1` Worker 只读显示。
