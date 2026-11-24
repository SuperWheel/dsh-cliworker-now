## ADDED Requirements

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

### Requirement: 豆包权限三档
权限 SHALL 只映射到原生模式：第一项「仅工作区」对应 `--permission-mode ask_always`；「自动审批」对应 `--permission-mode always_allow`；「完全权限」对应 `--dangerously-bypass-approvals-and-sandbox`，需经 DSH 原生完全权限确认。豆包 2.37.2 不能把审批转交 DSH，第一项 MUST NOT 叫「询问」；其悬停说明 SHALL 写明工作区内的改动与命令直接执行、需要越出沙箱的操作（如工作区外写入）会被豆包拒绝且不询问用户，并写明豆包默认沙箱内可以联网。主对话为仅可查看且 Worker 没有保存档位时 MUST 拒绝派遣。被拒绝的越界操作 SHALL 显示为失败的工具步骤，并在本轮末尾列出 `permission_denials`。`ask_risky` MUST NOT 被使用。不支持规划模式，规划任务 MUST 被拒绝。

#### Scenario: 规划模式派遣
- **WHEN** 主对话处于规划模式时派遣豆包
- **THEN** 拒绝派遣，并提示豆包 CLI 不支持规划模式

#### Scenario: 仅工作区档的越界操作
- **WHEN** Worker 档位为「仅工作区」，豆包尝试在工作区外写文件
- **THEN** 该工具步骤显示为失败（被豆包拒绝），文件未写入，本轮末尾列出被拒绝的操作

#### Scenario: 仅可查看下派遣
- **WHEN** 主对话为仅可查看，豆包 Worker 没有保存档位
- **THEN** 拒绝派遣，并说明豆包没有逐次询问的档位

### Requirement: 豆包 stream-json 会话
runner SHALL 以 `-C <工作目录> [--resume <id>] -p <提示词> --output-format stream-json` 启动，并解析事件：`system/init` 提供会话 ID；`tool_use` 与 `tool_result` 对应工具事件；`text_delta` 对应正文增量；`result` 对应终态。续聊时 init 中的会话 ID MUST 与请求 ID 一致。缺少 init、出现未知终态或解析失败时，本轮 MUST 以错误结束，不伪造过程。

#### Scenario: 正常完成
- **WHEN** 事件流以 `result` 结束，且 `subtype` 为 `success`、`is_error` 为 false
- **THEN** 本轮成功，正文取 `result.content`，Worker 记录会话 ID 以便续聊

#### Scenario: 续聊会话不一致
- **WHEN** `--resume A` 的事件流 init 返回会话 ID B
- **THEN** 本轮失败并提示会话不一致，不把 B 当作 A 的延续

### Requirement: 豆包云端工具的如实展示
云端工具（如 `seedream-55` 生图）的调用不出现在 stream-json 中。界面 SHALL 只显示事件流中真实存在的本地步骤与正文，MUST NOT 合成云端工具步骤或进度。设置页与 Worker 卡片 SHALL 说明「云端工具过程不可见」。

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
设置页 SHALL 显示豆包 CLI 的安装状态、版本、账号状态，以及「云端工具过程不可见」「不支持规划模式」等已知限制；图标 SHALL 取自豆包官方素材，并在明暗主题下核对。「更新 CLI」页 SHALL 在原安装上更新 npm 启动器与主程序，不另装一份；更新 MUST NOT 作废账号与模型缓存。

#### Scenario: 打开设置页
- **WHEN** 用户打开 CLI Worker 设置
- **THEN** 看到豆包 CLI 条目、版本号、账号状态与已知限制说明，明暗主题下图标清晰

#### Scenario: 原地更新
- **WHEN** 用户在「更新 CLI」页更新豆包 CLI
- **THEN** 更新落在原安装位置，账号与模型缓存保留

### Requirement: 豆包验证边界
真实验收 SHALL 检查事件流、退出码与实际产物，CLI 的完成说明 MUST NOT 作为证据。未实测的平台（Windows、Linux）、权限行为、额度耗尽与限流报错 SHALL 记为未验证，不得勾选为完成。

#### Scenario: 只在 macOS 验收
- **WHEN** 真实验收只在 macOS 完成
- **THEN** tasks.md 中 Windows 与 Linux 项保持未勾选，并写明原因
