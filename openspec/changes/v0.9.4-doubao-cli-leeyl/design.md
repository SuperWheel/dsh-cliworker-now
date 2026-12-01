# Design

> 状态：已立项（2026-11-22）；2026-11-24 完成补充探测（任务 1.5），本文件已按实测更新，开始编码。原始事件流在仓库外 `cliworker-now-test/test/2026-11-24-doubao-probe/out/`。旧变更 `add-doubao-cli` 的纯文本受限方案（`doubao-text-v1`）作废，不迁移。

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
| 共享 | `src/shared/worker-permissions.ts` | `LEVELS.doubao`：「询问」「自动审批」「完全权限」三档的豆包专属文案；`workerPlanSupported` 返回 false |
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
| Client | `icons.tsx`、`assets/doubao.png`、i18n | 图标与设置页文案（不另加限制说明） |
| 构建 | `scripts/build.mjs` | `native-doubao.mjs` 进入运行资源清单 |

## 程序发现与启动

1. 沿用 `resolveCliExecutable` 的顺序。自动发现时，如果 PATH 里的 `doubao` 指向 `…/@bytedance/doubao-cli/scripts/run.cjs`，且同包 `package.json` 的 `name` 匹配，就归一到 `<appRoot>/current/doubao[.exe]`。appRoot 在 darwin 为 `~/Library/Application Support/doubao_cli/app`，win32 为 `%LOCALAPPDATA%\doubao_cli\app`，其他平台为 `$XDG_DATA_HOME/doubao_cli/app` 或 `~/.local/share/doubao_cli/app`。
2. 已核实（2026-11-24，读启动器 `scripts/run.cjs`）：启动器只做更新检查，然后以相同参数 `spawn` 主程序，POSIX 下把 SIGINT、SIGTERM 转发给主程序。直接执行主程序与经启动器执行等价，插件直接执行主程序。
3. 身份与版本：`--version` 必须匹配 `^doubao (\d+\.\d+\.\d+)$`，且版本不低于 2.37.2。
4. 子进程环境设 `DOUBAO_CLI_NO_UPDATE_CHECK=1`；保留宿主代理环境变量。

## argv

```
<bin> -C <cwd> [--resume <id>] -p <prompt> --model <id> [--effort <e>] (--permission-mode ask_always | --permission-mode always_allow | --dangerously-bypass-approvals-and-sandbox) --output-format stream-json
```

- `-C` 是原生选项，必须放在 `-p` 之前（`--help`：Native 选项必须前置）。实测顺序是 `-C … -p … --permission-mode … --output-format …`。
- 提示词作为单个 argv；续聊 ID 必须匹配 `^[A-Za-z0-9_-]{1,128}$`。
- stdin 接 `/dev/null`（`stdin: 'ignore'`）：11-24 实测豆包拒绝 socket 形式的 stdin（Node 在 POSIX 上的 `'pipe'` 是 socket pair），报 "stdin must be a terminal, pipe or regular file" 后退出。
- 提示词前加一段工作目录说明（「当前 Worker 项目工作目录：…」），仿照 Hermes：实测只传 `-C` 时，模型仍可能把文件写进豆包自己的 `agent_mode/.../workspace/.sessions/...` 目录。

## 权限映射

| DSH 档位 | 原生参数 | 依据 |
| --- | --- | --- |
| 询问（第一项） | macOS/Linux `--permission-mode ask_always`；Windows `--permission-mode ask_risky` | macOS 实测（非终端）：工作区内写文件、运行本地命令直接放行；写工作区外、删除目录、下载并执行被拒；默认沙箱允许联网（模型主动申请越界时 `curl` 也会被拒）。被拒的越界写入为失败的工具步骤（`is_error: true`，正文以 "User rejected sandbox escalation" 开头）；被拒的危险操作不出现工具步骤，只出现在终态 `permission_denials`（只有 `tool_name`、`prompt`，2.37.2 没有 `tool_use_id`），`prompt` 是豆包写的中文问题，如「是否允许删除 junk 目录？」。Windows 2.37.2/2.38.1 以 `invalid_arguments` 拒绝 `ask_always`；`ask_risky` 拒绝删除、下载执行，工作区外写入与联网直接放行（Windows 版无沙箱）。被拒后由插件做拒后询问 |
| 自动审批 | `--permission-mode always_allow` | 实测：工作区外写入、删除、`curl` 联网都直接放行，由豆包自行判断 |
| 完全权限 | `--dangerously-bypass-approvals-and-sandbox` | 原生「不受限网络与文件访问」，需 DSH 完全权限确认；11-24 实测工作区外写入与 `curl` 直接执行、不申请越界；与 always_allow 在结果上都放行，未观察到更细差异 |

### 决定 1：第一档改为「询问」，采用拒后询问（2026-11-24 用户确认）

豆包单次任务模式没有审批转交通道：前端收到需确认的交互后直接自动拒绝（"approvals are unavailable in non-interactive mode"）；前端、本体与共享服务之间是进程内通道和 Chromium Mojo 私有 IPC，桥接它们等于冒充官方前端；伪终端驱动全屏 TUI 需要刮屏，没有 stream-json，不采用（Fable 顾问调研）。

可行的做法只用官方参数：本轮正常结束后，汇总终态 `permission_denials` 与被拒工具结果，经现有 `io.approval` 通道问用户一次。用户允许时，以 `--resume <会话ID> -p <只重做获批操作的提示> --permission-mode always_allow` 在同一会话续一轮，结果作为本轮结果；拒绝、无人应答、请求无效或停止时，按原结果结束。每轮只问一次，重做轮不再询问。11-24 Mac 实测：`ask_always` 拒绝越界写入后，同会话 `--resume` 换 `always_allow` 重做成功，会话 ID 不变，文件落盘（证据 `cliworker-now-test/test/2026-11-24-doubao-acceptance/deny-then-ask/`）。

提问须写明三点局限：询问在本轮结束后发生，豆包可能已绕开或放弃；允许后重做轮整轮自动放行，提示词只要求重做获批操作；Windows 上工作区外写入不拦。主对话为仅可查看、Worker 又没有保存档位时仍拒绝派遣，因为「询问」会直接执行工作区内的改动。

被否决：`ask_always`/`ask_risky`/`always_allow` 依次对应询问/自动审批/完全权限。单次任务模式下 `ask_always` 不会询问，`ask_risky` 会默默拒绝危险操作，与其他 CLI「自动审批」全部放行的含义不一致。

## runner：`native-doubao.mjs`

1. `io.spawn(argv, { stopSignal: 'SIGINT', stdin: 'ignore', onStdout, onStderr })`。
2. stdout 逐行解析 JSON（行长受 `maxNativeLineBytes` 限制）：
   - `system/init` → `io.session(session_id)`；续聊时校验 ID 一致。
   - `assistant` 里的 `tool_use` → 工具事件 RUNNING（name、input）。
   - `user` 里的 `tool_result` → 工具事件 COMPLETED 或 FAILED（按 `is_error`），输出受输出预算限制。
   - `stream_event` 里的 `content_block_delta/text_delta` → 正文增量。
   - `assistant` 里的 `text` → 正文完成：每段开头去掉换行（保留缩进空格），增量、完成文本与 `result.content` 用同一规则，之后按前缀对齐，只补未显示的部分；对不上时记诊断「豆包完成消息与正文增量不一致，以完成消息为准」，结束流式段并把完成文本另起一段显示，不判失败。遇到 `tool_use` 时结束尚未完成的正文段，同一条消息稍后会完成的正文块除外。有前言时豆包会把最终 `assistant` 消息原样重发一次（同一 `message.id`、同一内容，11-24 原始抓取），runner 跳过这种完全重复的消息。
   - `result` → 终态：`success` 且 `is_error` 为 false 时为 SUCCESS，正文取 `result.content`。`subtype: error_during_execution` 时看 `error.code`：`cancelled` 为停止（见「停止」），其余为 ERROR，附 `errors[]` 原文。`permission_denials` 非空时在终态附「被豆包拒绝的操作」清单。`tool_calls_truncated: true` 时提示工具记录被截断。
   - 豆包会把长命令放进后台任务（Bash 结果写明 "in Local File sandbox as task …"），再用 `TaskOutput` 工具等待；这类工具与其他 `tool_use` 一样如实显示，不合并、不隐藏。
   - 其他 `type` 只作诊断。终态之后若还有对话输出，判为协议错误。
3. 错误：实测参数错误也走 stdout 的 `result` 终态（`is_error: true`、`errors[]`、`error.code`），退出码非零。已见：非法模型、模型不支持的强度 → `invalid_arguments`，退出码 2；续聊 ID 不存在 → `internal_error`（「数据不存在（错误码 712017001）」），退出码 1。stderr 只有 `[cli-chat] {json}` 诊断日志，含会话与消息编号，不写入 Worker 正文；账号类错误（`login_required`、`conflict`）沿用旧调研的前缀形式，在 `auth status` 中处理。
4. 进程非零退出且没有 `result` → ERROR，附 stderr 原文（截断）。
5. 不合成 `reasoning`。实测（DeepSeek V4.1 Flash、`--effort low`，以及默认 Auto）stream-json 中没有 thinking 块，只有 `text_delta`。以后出现 thinking 块时按协议错误以外的「未知事件」记诊断，不显示。
6. 模型与强度没有原生回读：init 只有 `session_id`，stderr 日志也不含模型。插件按目录校验后传参，非法值由豆包拒绝（实测非法模型、非法强度均以 `invalid_arguments` 拒绝）；界面不声称「已确认使用某模型」。

## 停止

实测（2026-11-24，always_allow，豆包正在等待 `sleep 60` 时发信号）：

| 信号 | 退出码 | 用时 | 终态 | 残留 |
| --- | --- | --- | --- | --- |
| SIGINT | 130 | 约 0 秒 | `result`：`subtype: error_during_execution`、`error.code: cancelled`、`errors: ["Cancelled."]` | `sleep 60` 子进程 2 秒内消失；`doubao --type=service` 15 秒内退出；`done.txt` 未生成 |
| SIGTERM | 143 | 约 1 秒 | 同上 | 同上 |

停止用 SIGINT。确认规则：进程以 130 退出且事件流给出 `cancelled` 终态，并且本次进程组内没有残留子进程时，报告停止成功；超时后强制结束，或仍有残留时，报告「停止未经豆包确认」。共享服务进程是豆包自己管理的独立进程，空闲后自行退出，插件不终止它，也不把它算进本次进程范围。服务端生成是否随之停止无法从客户端观察，协议文档如实写明。

## 账号

- 状态：`auth status --verify`。实测成功时输出「登录成功，账号已通过验证」、用户 ID、设备 ID。**插件不解析、不显示、不持久化用户 ID 与设备 ID**，只看退出码与错误前缀。
- 登录与退出：原生终端执行 `doubao login` / `doubao logout`（`--qr=png` 可输出二维码图片，可作为图形化登录的候选，按图形化登录指南另行评估）。
- 账号绑定：只用 `<数据目录>/doubao-cli-pc-login/generation` 的文件元数据作指纹，**不读取任何文件内容**。2026-11-24 核实该文件在 2.37.2 仍存在；同目录下的子目录名是账号编号，插件不列举该目录。

## 模型目录

`model list --json` 是不发提示词的查询（实测 1.5 秒，stderr 有 `cli_task_*` 日志）。目录绑定账号指纹；查询失败时不发布目录。模型 ID 带日期后缀，会过期，所以不写死，每次以原生目录为准。

## 遥测与用量

`result` 只有 `log_id`、`message_id`，没有 token 或额度数据，用量保持「未公开」。额度耗尽、限流、未登录时的报错形态未实测（不能人为触发额度耗尽；未登录需退出用户账号，未经授权不做），出现时按未知错误显示 `errors[]` 原文。

## 已知限制（写入协议文档与使用说明，界面不另加说明）

- 云端工具（生图、生视频、联网等）的过程在事件流中不可见。
- 不支持规划模式、分支、运行中引导；「询问」档是拒后询问：本轮结束后才问，允许后同会话以自动审批重做。
- 所选模型与强度没有原生回读。
- 豆包 App 内的提问卡片不能代答。

## 兼容性、风险与回退

- 新 transport，不影响已有 Worker。
- 风险：豆包事件流字段可能随版本变化。解析失败按协议错误结束，不猜测。最低版本锁 2.37.2，发现更高版本时照常使用。
- 风险：账号门槛由服务端判定，可能再次收紧；状态检查会如实显示 CLI 原文。
- 风险：`always_allow` 与完全权限下，豆包可以在工作区执行任意命令。与其他 CLI 一致，依赖原生保护。
- 回退：从 `CLI_IDS` 移除即可隐藏入口；已有 `doubao-stream-v1` Worker 只读显示。
