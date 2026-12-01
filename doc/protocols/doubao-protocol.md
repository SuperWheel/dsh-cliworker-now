# 豆包 CLI 原生协议与权限

前置探测使用 macOS 上的官方 `@bytedance/doubao-cli` 2.37.2。2026-11-22 实测个人账号通过验证，2026-11-24 补测权限、错误和停止。原生 CLI 探测、插件模拟测试和真实 Worker 验收的证据见 [接入设计](../../openspec/archives/v0.9.4-doubao-cli-leeyl/design.md)与[任务清单](../../openspec/archives/v0.9.4-doubao-cli-leeyl/tasks.md)。

## 1. 身份、安装与发现

| 项目           | 接入规则                                                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI 与会话协议 | 一个「豆包 CLI」入口，CLI ID 与短名均为 `doubao`，Worker transport 为 `doubao-stream-v1`                                                                         |
| 官方 npm 包    | `@bytedance/doubao-cli` 提供 `doubao` 命令，入口为 `scripts/run.cjs`。启动器检查更新，以相同参数启动主程序，并在 POSIX 上转发 SIGINT 和 SIGTERM                  |
| 实际程序       | `<appRoot>/current/doubao`，Windows 为 `<appRoot>\current\doubao.exe`                                                                                            |
| 查找顺序       | 手动路径 → 部署配置 `doubaoExecutable` → 自动发现记录及候选。默认查 PATH 上的 `doubao`，缺失时检查平台候选及 `<appRoot>/current`；Windows 可识别 npm `.cmd` shim |
| 身份与版本     | npm 启动器须匹配官方包名及入口，归一到同一安装的主程序。排除社区同名 npm 包。主程序 `--version` 须返回 `doubao <x.y.z>`，最低版本为 2.37.2                       |

`<appRoot>` 在 macOS 为 `~/Library/Application Support/doubao_cli/app`，Windows 为 `%LOCALAPPDATA%\doubao_cli\app`（变量未设时用 `~/AppData/Local/doubao_cli/app`），Linux 为 `$XDG_DATA_HOME/doubao_cli/app`（变量未设时用 `~/.local/share/doubao_cli/app`）。Windows 路径已实机验证（包括 `%LOCALAPPDATA%\doubao_cli` 为指向其他盘的目录联接时），Linux 路径为实现规则，实机待验证。

插件直接运行主程序。版本探测、账号、目录和 Worker 子进程设置 `DOUBAO_CLI_NO_UPDATE_CHECK=1`，继承宿主代理环境。「更新 CLI」在已核对的原 npm 前缀更新启动器，通过包的 `postinstall` 更新原应用目录中的主程序，再回读两者版本。无法核实 npm 归属时提示手动通过原安装更新。原安装及账号和模型缓存保留情况已有模拟验证，插件真实更新待验证。

## 2. 启动参数与续聊

每个原生回合启动一个进程。「询问」获批后，同一个 Worker 轮次会串行启动第二个进程。参数以数组传入，提示词占一个 argv 元素。

```text
<bin> -C <cwd> [--resume <id>] -p <prompt> --model <id> [--effort <e>] <permission-args> --output-format stream-json
```

`-C` 放在 `-p` 前。`<permission-args>` 取第 4 节中对应档位的参数。「默认」和等于目录默认值的强度省略 `--effort`。续聊仅接受 `doubao-stream-v1` 会话，ID 匹配 `^[A-Za-z0-9_-]{1,128}$`，新进程的 `system/init.session_id` 须与请求的 ID 一致。macOS 原生探测已核对同 ID 和上下文延续。

真实验收中，豆包曾把「当前工作区」理解为 `<dataDir>/agent_mode/…/workspace/.sessions/…` 下的原生会话目录，并在那里写入了文件。runner 在每轮提示词前加下列文字，再用一个空行与原提示词分隔。`"<project>"` 表示 JSON 编码后的 Worker 项目路径。

```text
当前 Worker 项目工作目录："<project>"。本任务所说的工作区、当前目录和相对路径都指这个目录，读写文件与运行命令都在这里进行。
```

POSIX 上 `io.spawn` 使用 `stdin: 'ignore'`，由 Node 把 stdin 接到 `/dev/null`。Node 的 POSIX `stdio: 'pipe'` 使用 socket pair。豆包 2.37.2 会以 `stdin must be a terminal, pipe or regular file` 拒绝 socket stdin，即使启动后立即关闭写端。`stdin: 'ignore'` 是当前验收中的修正。

## 3. 回合事件与错误

stdout 按行读取 JSON。下表列出插件使用的字段。

| 原生事件                                                  | Worker 处理                                                                                                                         |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `system` / `init`                                         | 记录并核对 `session_id`。缺少 init 或续聊 ID 不一致时报错                                                                           |
| `assistant.message.content[]` / `tool_use`                | 用调用 `id`、`name` 和 `input` 显示正在运行的工具。长命令可能先由 Bash 转为后台任务，后续 `TaskOutput` 调用按独立工具步骤显示       |
| `user.message.content[]` / `tool_result`                  | 按 `tool_use_id` 匹配调用，显示返回的文本。`is_error: true` 为失败，包括文本以 `User rejected sandbox escalation` 开头的沙箱拒绝    |
| `stream_event` / `content_block_delta` / `text_delta`     | 追加正文增量                                                                                                                        |
| `assistant.message.content[]` / `text`                    | 用完整文本完成正文块，并补充能与已显示增量对齐的后续文本                                                                            |
| `result` / `success`                                      | `is_error: false`、退出码为 0 且 `result.type` 为 `text` 时，使用 `result.content` 作为最终答复                                     |
| `result` / `error_during_execution`                       | `is_error: true` 时读取 `error.code`，`cancelled` 走停止确认。其余错误优先展示 `errors[]`，缺失时取 `error.message` 或 `error.code` |
| 成功终态中的 `permission_denials`、`tool_calls_truncated` | 追加被拒工具清单，最多列出 8 项。`tool_calls_truncated: true` 时提示原生工具记录已截断                                              |
| 成功终态时仍有 `tool_use` 没有对应 `tool_result`          | 本轮失败，报「原生任务结束时仍有未完成工具」                                                                                        |

续聊（`--resume <id>`）的事件流从新的 `system/init` 开始，只含新一轮的工具与正文，不重放上一轮历史（2026-11-22 原生探测 `probe/p2.jsonl`）。runner 的重复消息去重只在一轮之内进行。

豆包可能在工具调用前流式发送一段说明，尚未发出对应的完整正文就发送 `tool_use`。runner 在 `tool_use` 处结束仍打开的正文块，同一条消息稍后会完成的正文块除外；工具后的增量进入新的正文块。工具后增量开头可能含完整消息省略的空行，runner 在每段开头去掉换行（保留缩进空格），增量、完整文本和 `result.content` 使用同一规则，时间线才能把终态正文与被拒清单接到最后一段之后。完整文本与已显示的增量仍对不上时，runner 记录诊断「豆包完成消息与正文增量不一致，以完成消息为准」，结束流式段并把完整文本另起一段显示，本轮不判失败，最终答复仍取成功终态的 `result.content`。2026-11-24 抓取的原始事件流显示，工具调用前有前言时，豆包会把最终正文的 `assistant` 消息原样再发一次（`message.id` 与内容都相同）；runner 跳过同一 ID、同一内容的重复消息，ID 相同但内容不同时照常处理。

- 非法模型或不支持的强度返回 `invalid_arguments`，原生探测退出码为 2。恢复不存在的会话返回 `internal_error`，原生探测退出码为 1，报「数据不存在（错误码 712017001）」。在 init 前收到 `invalid_arguments` 时，runner 报「此平台的豆包 CLI 不支持所选权限档」并附有界原文；其他错误终态缺少 init 时仍报「缺少 system/init」。
- 非零退出且缺少 `result` 时附有界 stderr，过滤 `[cli-chat]` 诊断行。已识别的对话输出若出现在终态之后，按协议错误处理。未知事件及非 JSON 诊断行仅作诊断。
- 默认 Auto 与显式设置低强度的探测均未收到 thinking 块。Worker 只显示原生发出的正文和工具。
- 生图探测中，事件流只记录读取技能及下载图片等本地步骤。云端工具调用过程（生图、生视频、联网等）在 Worker 中不可见。`result` 未提供 token 或额度数据，用量保持「未公开」。

## 4. 权限

| Worker 档位 | 原生参数                                                                                | 行为                                                                                              |
| ----------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 询问        | macOS/Linux 用 `--permission-mode ask_always`，Windows 用 `--permission-mode ask_risky` | 工作区内的改动和命令可以直接执行。豆包在本轮自动拒绝需要确认的操作，Worker 在正常退出后询问一次。 |
| 自动审批    | `--permission-mode always_allow`                                                        | 豆包自行审批。实测工作区外写入成功，联网命令返回 HTTP 200。                                       |
| 完全权限    | `--dangerously-bypass-approvals-and-sandbox`                                            | 经 DSH 完全权限确认后绕过原生审批与沙箱。实测工作区外写入和联网直接执行。                         |

macOS 上，写工作区外的文件、删除目录、下载并执行等操作会被拒绝。默认沙箱允许联网；2026-11-24 实测 `curl -sI https://example.com` 可以直接成功，豆包主动申请沙箱升级时也可能被拒。Linux 使用相同参数，实机效果待验证。

首轮成功且进程正常退出后，runner 汇总两种证据。终态 `permission_denials` 的 `tool_name`、`prompt` 可独立描述一次拒绝，例如「是否允许删除 junk 目录？」；这类危险操作可能没有工具步骤或 `tool_use_id`。错误工具结果以 `User rejected sandbox escalation` 开头时，runner 按调用 ID 取对应的 `input.command`。清单去重，最多展示 8 项。审批帧和结果帧分别按序列化后的字节上限裁剪清单，并标注省略项。结果帧优先保留原正文。

主 Agent 派遣时在主页面提问卡片询问，子会话续聊时在子会话审批面板询问。此时豆包可能已绕开或放弃这些操作。允许一次后，runner 使用原会话 ID、模型和强度，以 `--resume <id> --permission-mode always_allow` 续一轮，提示词只要求重做列出的操作。**这一整轮自动放行**，以重做结果收尾，即使再次收到拒绝也不再询问。拒绝、无人应答或请求无效时，保留首轮结果及被拒清单。

主对话为「仅可查看」且 Worker 未保存档位时，派遣被拒。豆包 CLI 不支持规划模式、会话分支及运行中引导。

### Windows 差异（2026-11-24 实测 2.37.2 与 2.38.1）

- 两版均拒绝 `ask_always`，不发 `system/init`，直接返回 `invalid_arguments` 并以 2 退出。Host 在 Windows 为「询问」选择 `ask_risky`。
- Windows 版没有工作区沙箱。工作区外写入和 `curl.exe` 联网可直接执行，删除目录、下载并执行等危险操作仍会被拒。原生 Bash 工具执行 PowerShell，其中 `curl` 是 `Invoke-WebRequest` 的别名。
- 自动审批与完全权限的原生行为与 macOS 一致。2.38.1 的 npm 启动器更新没有改变上述权限行为。

## 5. 停止与进程范围

2026-11-24 在原生 CLI 等待长命令期间发送信号，SIGINT 退出 130，SIGTERM 退出 143，两者均返回 `result` / `error_during_execution`，`error.code` 为 `cancelled`。长命令的子进程在 2 秒内退出，预定产物未生成。独立的 `doubao --type=service` 在 15 秒内自行退出。

POSIX 上，Worker 使用仅进程组的启动方式，直接启动进程而无需终端桥。插件发送 SIGINT，只有收到 `cancelled` 终态、CLI 退出码为 130 且确认本次进程组已退出时，才报告停止成功。能识别本轮启动的共享服务时，插件还要观察到它退出。共享服务由豆包自行管理。强制结束、超时或清理无法确认时，报告「停止未经豆包确认」。服务端生成是否停止无法从客户端观察。

等待拒后询问的回答时，首个 CLI 进程已经退出，重做进程尚未启动。此时停止会保留首轮结果及清单；Host 收到明确的等待期间停止信号，并确认本次进程范围自然退出后，记录为用户停止。重做进程已启动时，停止也保留首轮结果及清单，停止状态仍按原生停止规则判定。

Windows 上 Node 发送的 SIGINT 等同终止进程，豆包给不出 `cancelled` 终态，Worker 按规则报告「停止未经豆包确认」。2026-11-24 实测（2.37.2、2.38.1）：进程树已结束，被停的 60 秒命令没有产出文件，无残留进程。

## 6. 账号与动态模型目录

- 设置页的登录和退出在原生终端分别运行 `doubao login` 和 `doubao logout`。登录由用户按终端提示扫码。
- `auth status --verify` 有 10 秒超时。插件仅依据退出码和 stderr 判定，退出码 0 表示已登录。退出码非 0 或缺失时，`login_required` 前缀映射为未登录或账号不符合要求，附有界原生错误详情。`conflict` 映射为正在切换账号，其他结果显示状态未知。未登录的实际报错形态待验证。含个人标识的 stdout 直接丢弃，用户 ID 和设备 ID 不解析、不展示、不保存。
- macOS 2.37.2 的 Desktop 日志记录到前端退出后，仍持有命名管道的 `--type=service` 拒绝了紧接着启动的目录探测。用户复核时，Desktop 之外的连续及并发探测均成功。Host 串行探测，Worker 在首段 stdout 到达或启动约 3 秒后让出门控，因此运行中的 Worker 可与探测及其他目录的 Worker 并行。
- macOS／Linux 启动时观察 Worker 桥的子进程关系和服务 PID／起始时间。已结束调用留下的服务才进入等待集合。下一次启动最多等 5 秒，仍未确认退出时记诊断并继续。无法识别服务时最多等 2 秒。拒后重做前也检查上一轮退出状态。探测获取门控和等待服务合计有 6.5 秒独立上限。已启动的探测无输出超时后至多重试一次，取消会终止等待和重试。超时提示包含「登录检查」「模型目录」或「版本检查」。
- 同一次 Worker 续聊可在 5 秒内复用受理时的登录与目录校验结果。启动前仍重新读取账号标记的文件元数据，账号、项目、模型、强度或程序来源变化时重新校验。2026-11-25 macOS Desktop 连续 4 次续聊复测无超时；Windows 经插件运行时连续探测 16 次无失败，Windows Desktop 未复测。
- 绑定指纹只取 `<appRoot>/../doubao-cli-pc-login/generation` 的修改时间、大小和 inode。插件不读该文件内容，也不枚举相邻账号目录。
- 核验账号后执行 `model list --json`，从 `result.models` 读取 `id`、`name`、`efforts`、`default_effort` 与 `is_default`，按当前账号发布模型与强度。查询失败时不发布目录。真实目录查询不发送提示词，模型 ID 与强度按动态目录校验。原生会话事件没有模型或强度回读，Worker 无法确认实际使用值。

## 7. 验证边界

- macOS 2.37.2 已有原生个人账号、模型目录、事件流、同会话恢复、权限探测、进程退出与实际文件产物的记录。插件的真实账号和目录已有只读验收记录，真实 Worker 轮次、Desktop 和原地更新的进度以[任务清单](../../openspec/archives/v0.9.4-doubao-cli-leeyl/tasks.md)为准。
- Windows 实机（2.37.2、2.38.1）已用插件运行时完成真实验收：目录、派遣、续聊、写文件、模型/强度、自动审批、完全权限、「询问」的允许与拒绝及停止通过，原生权限差异见第 4 节。Windows Desktop 已核对设置页（2026-12-01），Worker 卡片、Desktop 内端到端派遣与偏好保存待实机验收。
- Linux 实机、额度耗尽、限流、未登录的实际报错形态，均待验证。
- 2026-12-01 发布验收中，macOS 与 Windows 同时用同一豆包账号运行时，豆包 3 次以退出码 3 结束并报 `auth_unavailable: 无法连接身份验证服务`，单独运行时未出现，原因未确认。Worker 按原生报错显示为失败。
- 真实验收检查原生事件、退出码和实际产物。CLI 回复中的完成说明不能代替这些证据。
