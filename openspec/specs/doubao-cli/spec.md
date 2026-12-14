# doubao-cli Specification

## Purpose

为官方豆包 CLI（`@bytedance/doubao-cli`）提供可核验的发现、个人账号、动态模型目录、三档权限与 stream-json 原生会话，如实展示本地工具步骤、拒后询问与停止结果，并明确 Linux 实机及未登录、额度耗尽、限流报错形态等未完成的验收。

## Requirements

### Requirement: 豆包 CLI 身份与路由

插件 SHALL 以一个 CliId `doubao`（名称「豆包 CLI」，短名 `doubao`）接入官方 `@bytedance/doubao-cli`。新会话绑定 transport `doubao-stream-v1`；该标记缺失或不是 `doubao-stream-v1` 时 MUST 拒绝续聊。中英文别名（豆包、豆包 cli、doubao、doubao cli、doubao-cli）SHALL 路由到该入口。社区同名命令（如 npm `doubao-cli`）MUST NOT 被当作官方 CLI。

#### Scenario: 用户泛称豆包

- **WHEN** 用户说“让豆包处理”
- **THEN** 路由到豆包 CLI，选型卡片显示「豆包 CLI」

#### Scenario: 同名的社区命令

- **WHEN** PATH 中的 `doubao` 属于 npm 包 `doubao-cli` 而不是 `@bytedance/doubao-cli`
- **THEN** 不把它识别为豆包 CLI，设置页提示没有找到官方 CLI

### Requirement: 豆包可执行文件发现与版本

插件 SHALL 按手动路径、部署配置、自动记录的顺序解析 `doubaoExecutable`。npm 启动器 SHALL 在核对包名 `@bytedance/doubao-cli` 后归一到用户数据目录下 `app/current/doubao[.exe]`。`--version` 输出 MUST 匹配 `doubao <x.y.z>`，且版本不得低于 2.37.2。插件启动的所有豆包进程 MUST 设置 `DOUBAO_CLI_NO_UPDATE_CHECK=1`，参数 MUST 以数组传递。

#### Scenario: 版本过旧

- **WHEN** 发现的豆包 CLI 版本为 2.31.3
- **THEN** 不发布目录、不启动任务，提示更新到 2.37.2 或以上

#### Scenario: 未安装

- **WHEN** 所有候选位置都没有豆包 CLI
- **THEN** 设置页显示未找到，并提示配置 `doubaoExecutable`

### Requirement: 豆包账号

账号状态 SHALL 由 `auth status --verify`（有界超时，stdin 接 `/dev/null`）判定：退出码 0 为已登录；`login_required` 为未登录或账号不符合要求，同时显示 CLI 原文；`conflict` 为正在切换账号；其他情况为状态未知。登录和退出 SHALL 在原生终端执行 `doubao login` / `doubao logout`。插件 MUST NOT 读取凭据文件内容，也 MUST NOT 代填登录信息。

#### Scenario: 未登录

- **WHEN** `auth status --verify` 返回 `login_required`
- **THEN** 账号区显示未登录及 CLI 原文，派遣与续聊被拒绝

#### Scenario: 账号切换

- **WHEN** 用户在原生终端退出后换了一个账号登录
- **THEN** 旧的模型目录与偏好失效，重新查询目录后才允许派遣

### Requirement: 豆包模型与强度

模型目录 SHALL 来自已登录账号的 `model list --json`，执行 ID 取 `id`，显示名取 `name`，强度取该模型的 `efforts`，默认值取 `default_effort` 与 `is_default`。启动时 SHALL 传 `--model <id>`，强度不是原生默认值时再传 `--effort <值>`。不在目录里的模型或强度 MUST 拒绝，不得猜测。

#### Scenario: 选择非默认模型

- **WHEN** 用户选择目录中的「DeepSeek V4 Pro」和强度 `xhigh`
- **THEN** argv 含 `--model person-deepseek-v4-pro-ga-260813 --effort xhigh`

#### Scenario: 目录查询失败

- **WHEN** `model list --json` 非零退出或输出无法解析
- **THEN** 不发布目录，显示原因，不启动任务

### Requirement: 豆包模型回读边界

已核验的豆包 stream-json 不回报实际模型和强度。缺少原生确认时，Host MUST 保持 `observedModel` 缺省，不能用目录、选型、启动参数或成功终态推断实际使用值。

#### Scenario: 成功但没有回读

- **WHEN** 豆包按选型启动，init 只提供会话 ID，整轮无模型回读且正常完成
- **THEN** 保留会话和选型，本轮事件及 Worker 均不记录已观测模型

### Requirement: 豆包权限三档

权限 SHALL 只映射到原生模式：「询问」在 macOS 与 Linux 对应 `--permission-mode ask_always`，在 Windows 对应 `--permission-mode ask_risky`（依据 2.37.2/2.38.1 实测：Windows 拒绝 `ask_always` 且无沙箱，见设计决定 1）；「自动审批」对应 `always_allow`；「完全权限」对应 `--dangerously-bypass-approvals-and-sandbox`，需经 DSH 完全权限确认。macOS 与 Linux MUST NOT 使用 `ask_risky`。悬停说明 SHALL 如实写明各档行为。主对话为仅可查看且 Worker 没有保存档位时 MUST 拒绝派遣。豆包返回 `invalid_arguments` 且缺少 init 时，SHALL 报告「此平台的豆包 CLI 不支持所选权限档」。不支持规划模式，规划任务 MUST 被拒绝。

#### Scenario: 规划模式派遣

- **WHEN** 主对话处于规划模式时派遣豆包
- **THEN** 拒绝派遣，并提示豆包 CLI 不支持规划模式

#### Scenario: 仅可查看下派遣

- **WHEN** 主对话为仅可查看，豆包 Worker 没有保存档位
- **THEN** 拒绝派遣，并说明豆包的「询问」档也会直接执行工作区内的改动

### Requirement: 豆包询问档拒后询问

豆包单次任务模式会把需要确认的操作直接自动拒绝，不能逐次转交审批，「询问」SHALL 采用拒后询问：本轮正常结束后，若终态 `permission_denials` 或被拒的工具结果非空，runner SHALL 经现有审批通道向用户提问一次（主 Agent 派遣时为主页面提问卡片，Worker 框续聊时为子会话审批面板），列出被拒操作。提问 MUST 写明：询问发生在本轮结束后，豆包可能已绕开或放弃这些操作；允许后会在同一会话以自动审批重做，重做的那一轮整轮自动放行；Windows 上工作区外写入不会被拦。用户允许 SHALL 以 `--resume <会话ID> -p <只重做获批操作的提示> --permission-mode always_allow` 在同一会话续一轮，该轮结果作为本轮结果。拒绝、无人应答、请求无效或停止 SHALL 按原结果结束并列出被拒操作。每轮最多询问一次，重做轮 MUST NOT 再询问。等待回答期间没有豆包进程，此时停止 SHALL 报告为用户停止。

#### Scenario: 询问档越界被拒后允许重做

- **WHEN** macOS 上 Worker 档位为「询问」，豆包在工作区外写文件被拒，用户在提问中选择允许
- **THEN** 本轮先显示失败的工具步骤，随后在同一会话以 `always_allow` 续一轮重做该操作，文件写入，会话 ID 不变，Worker 以重做轮的结果完成

#### Scenario: 询问档用户拒绝

- **WHEN** Worker 档位为「询问」，本轮有被拒操作，用户在提问中选择拒绝或无人应答
- **THEN** 不启动重做轮，本轮按原结果结束并列出被拒操作

#### Scenario: Windows 询问档的危险操作

- **WHEN** Windows 上 Worker 档位为「询问」，豆包删除目录被 `ask_risky` 拒绝
- **THEN** 本轮结束后询问用户；允许后在同一会话以 `always_allow` 重做

#### Scenario: 等待回答时停止

- **WHEN** 拒后询问正在等待用户回答时用户停止 Worker
- **THEN** 不启动重做轮，Worker 报告用户停止，没有残留进程

### Requirement: 豆包 stream-json 会话

runner SHALL 以 `-C <工作目录> [--resume <id>] -p <提示词> --output-format stream-json` 启动，并解析事件：`system/init` 提供会话 ID；`tool_use` 与 `tool_result` 对应工具事件；`text_delta` 对应正文增量；`result` 对应终态。续聊时 init 中的会话 ID MUST 与请求 ID 一致。缺少 init、出现未知终态或解析失败时，本轮 MUST 以错误结束，不伪造过程。成功终态到达时仍有工具调用没有对应的 `tool_result`，本轮 MUST 以错误结束，不报告成功。豆包续聊的事件流只含新一轮内容，不重放历史（2026-11-22 原生探测 `probe/p2.jsonl`）。

#### Scenario: 正常完成

- **WHEN** 事件流以 `result` 结束，且 `subtype` 为 `success`、`is_error` 为 false
- **THEN** 本轮成功，正文取 `result.content`，Worker 记录会话 ID 以便续聊

#### Scenario: 续聊会话不一致

- **WHEN** `--resume A` 的事件流 init 返回会话 ID B
- **THEN** 本轮失败并提示会话不一致，不把 B 当作 A 的延续

#### Scenario: 工具缺少结果

- **WHEN** 事件流中某个 `tool_use` 始终没有对应的 `tool_result`，随后到达成功终态
- **THEN** 本轮以「原生任务结束时仍有未完成工具」失败

### Requirement: 豆包能力边界

豆包 Worker SHALL 只使用豆包自身的工具与技能。插件 MUST NOT 向豆包注入 DSH 工具桥（没有已确认的临时工具接入口），MUST NOT 传递 DSH 附件（豆包不在原生附件支持表中）。豆包的原生技能、记忆与子任务由豆包自行管理，插件不改写其配置；事件流中没有对应事件时 Worker 不显示这些过程。技能目录位置待核实，未登记前不进入原生能力清单。

#### Scenario: 带附件派遣

- **WHEN** 主 Agent 向豆包 Worker 派遣并附带附件
- **THEN** 附件不会传给豆包，豆包只按提示词在工作目录中工作

### Requirement: 豆包云端工具的如实展示

云端工具（如 `seedream-55` 生图）的调用不出现在 stream-json 中。界面 SHALL 只显示事件流中真实存在的本地步骤与正文，MUST NOT 合成云端工具步骤或进度。这项限制写入协议文档与使用说明（`doc/usage-details.md`），设置页与 Worker 卡片 MUST NOT 另加说明文字（2026-12-01 用户要求）。

#### Scenario: 生图任务

- **WHEN** 豆包读取 `seedream-55` 技能后生图，并用 Bash 下载到工作区
- **THEN** Worker 显示 Read 与 Bash 步骤及最终正文，不显示虚构的「生成图片」步骤

### Requirement: 豆包停止

停止 SHALL 向本次 CLI 进程发送 SIGINT，并只在 CLI 进程以取消结束（事件流终态 `error.code: cancelled`）且本次进程范围确认退出后才报告停止成功。豆包自行管理的共享服务进程不计入本次进程范围，插件 MUST NOT 终止它。服务端是否随之停止，以实测为准写入协议文档。无法确认时 MUST 报告「停止未经豆包确认」，不得报告成功。

#### Scenario: 运行中停止

- **WHEN** 用户在豆包执行 Bash 时点击停止
- **THEN** 进程范围退出后才显示已停止；强制结束后仍有残留时，显示未确认

### Requirement: 豆包错误提示

runner SHALL 把原生错误（`login_required`、`conflict`、`invalid_arguments`，以及实测得到的额度耗尽、限流）映射为用户可读的提示，并保留 CLI 原文。进程非零退出且没有 `result` 时，本轮 MUST 以错误结束并附截断后的 stderr。没有实测过的报错形态 SHALL 按未知错误显示原文，MUST NOT 猜测原因。

#### Scenario: 没有终态的非零退出

- **WHEN** 豆包进程以非零退出码结束，事件流中没有 `result`
- **THEN** 本轮以错误结束，提示中附带截断后的 stderr 原文

#### Scenario: 未实测的报错

- **WHEN** stderr 出现映射表里没有的错误代码
- **THEN** 按未知错误显示 CLI 原文，不改写成额度或登录问题

### Requirement: 豆包设置页、图标与更新

设置页 SHALL 与其他 CLI 一致：显示账号状态与模型偏好，未安装时显示安装提示，副标题沿用「管理账号与模型偏好」；版本号在「更新 CLI」页显示。已知限制写入协议文档与使用说明，设置页 MUST NOT 另加限制说明或版本状态行（2026-12-01 用户要求）。图标 SHALL 取自豆包官方素材，并在明暗主题下核对。「更新 CLI」页 SHALL 在原安装上更新 npm 启动器与主程序，不另装一份；更新 MUST NOT 作废账号与模型缓存。

#### Scenario: 打开设置页

- **WHEN** 用户打开 CLI Worker 设置
- **THEN** 看到豆包 CLI 条目与账号状态，没有额外的限制说明或版本状态行，明暗主题下图标清晰

#### Scenario: 原地更新

- **WHEN** 用户在「更新 CLI」页更新豆包 CLI
- **THEN** 更新落在原安装位置，账号与模型缓存保留

### Requirement: 豆包验证边界

真实验收 SHALL 检查事件流、退出码与实际产物，CLI 的完成说明 MUST NOT 作为证据。未实测的平台（Windows、Linux）、权限行为、额度耗尽与限流报错 SHALL 记为未验证，不得勾选为完成。

#### Scenario: 只在 macOS 验收

- **WHEN** 真实验收只在 macOS 完成
- **THEN** tasks.md 中 Windows 与 Linux 项保持未勾选，并写明原因
