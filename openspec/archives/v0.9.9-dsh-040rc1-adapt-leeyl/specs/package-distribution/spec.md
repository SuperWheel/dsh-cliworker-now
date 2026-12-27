# Spec Delta

## MODIFIED Requirements

### Requirement: 随包界面升级保留目标宿主原生行为

随包原生 UI SHALL 基于可核验的目标官方源码与补丁构建，并保留目标版本的原生视图动作、草稿初始化、提交快照、推理显示语义与随包资源。随包 UI MUST NOT 引用目标宿主共享包已移除的导出。发布源码身份 MUST 与实际应用构建标记分别记录；兼容声明须区分隔离验证、正式客户端和真实模型验证。当前开发 SDK、默认 vendor 目标、随包四包与面向用户的当前适配版本说明 SHALL 对齐 0.4.0-rc.1。插件弹窗与控件的布局 MUST 不受官方样式和插件样式加载顺序的影响。

#### Scenario: rc.3 原生行为

- **WHEN** 在 Harness 0.2.1-rc.3 启用插件
- **THEN** 保留 header views.actions、视图 pin、whenDraftExists 的 append/replace/keep 优先语义，以及 newSession/agentPreset 提交快照字段

#### Scenario: rc.5 推理显示文本

- **WHEN** 在 Harness 0.2.1-rc.5 启用插件，模型推理以 `<signature>…</signature>` 开头
- **THEN** 摘要、展开正文与实时过程摘要只显示签名之后的文本，全为签名时不显示推理行；`conversation.chat.reasoning.body` 同时收到 `rawText` 与显示用 `text`

#### Scenario: 0.2.2-rc.1 随包资源

- **WHEN** 在 Harness 0.2.2-rc.1 启用插件，ui-chat 显示运行中状态
- **THEN** 随包 ui-chat 通过 `./assets/*` 导出提供与官方逐字节相同的图片，宿主资源路由可读取，运行状态动画正常显示

#### Scenario: 0.2.2-rc.1 官方新行为与插件扩展并存

- **WHEN** 在 Harness 0.2.2-rc.1 启用插件
- **THEN** 官方的消息待接收时独立 Stop、断线暂停计时、`holding` 占位与统计药丸文本保持不变；插件的主会话呈现、外部请求状态、未知用量与积分统计仍生效

#### Scenario: 0.2.2-rc.2 共享包导出变化

- **WHEN** 在 Harness 0.2.2-rc.2 启用插件并打开含用量统计的会话
- **THEN** 输入栏上下文用量与轮次统计面板正常渲染，`conversation.composer.bar` 与 `conversation.chat.node` 不因调用 ui-primitives 已移除的 `useAnchoredPosition` 崩溃

#### Scenario: 0.2.2-rc.3 随包四包对齐

- **WHEN** 在 Harness 0.2.2-rc.3 启用相应的 rc.3 构建
- **THEN** 随包四包版本为 0.2.2-rc.3，继承的 Host 与声明文件与官方 npm 包逐字节一致，插件页面、CLI Worker 面板与设置弹窗正常加载，控制台无插件相关报错

#### Scenario: 0.2.2-rc.5 随包四包对齐

- **WHEN** 在官方 0.2.2-rc.5 的隔离 `DSH_HOME` 装载预览包并启动宿主 Web
- **THEN** `ui-session`、`ui-conversation`、`ui-subagent`、`ui-chat` 的唯一活跃来源均为插件 `runtime-host/`，版本及 manifest 的官方来源均对应 0.2.2-rc.5。继承的 Host 与声明文件与官方同版本 npm 包逐字节一致，主界面、CLI Worker 面板和设置正常打开，浏览器控制台与 Host 日志无插件相关错误

#### Scenario: 0.2.2-rc.5 Desktop 调用与续聊

- **WHEN** 在 Mac Desktop 0.2.2-rc.5 上加载正式构建，按默认选型流程由主 Agent 派遣一个已登录且已获选型授权的 CLI，任务完成后续聊一次
- **THEN** 选型卡片可提交，Worker 抵达完成终态，事件、退出状态及实际产物可核对，续聊复用同一原生 CLI 会话

#### Scenario: 0.2.2-rc.5 Desktop 停止 Worker

- **WHEN** 用户停止正在运行的 Worker
- **THEN** 插件确认进程范围已退出后才显示停止成功，记录可核对的终态

#### Scenario: 0.3.0-rc.1 随包四包对齐与唯一来源

- **WHEN** 在官方 0.3.0-rc.1 的隔离 `DSH_HOME` 中安装预览包并启动 Web 宿主
- **THEN** `ui-session`、`ui-conversation`、`ui-subagent`、`ui-chat` 各自唯一的活跃来源均为插件 `runtime-host/`，版本均为 0.3.0-rc.1，manifest 指向官方 tag `dsh-v0.3.0-rc.1` 与提交 `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87`
- **AND** 继承的 Host 与声明文件与同版本官方 npm 包逐字节一致，主界面、CLI Worker 面板与设置正常打开，浏览器控制台和 Host 日志无插件相关错误

#### Scenario: 0.3.0-rc.1 官方样式晚于插件样式加载

- **WHEN** 在相同视口下，Harness 0.3.0-rc.1 在插件样式之后加载官方控件样式
- **THEN** 与官方样式先加载时相比，设置、账号、改名与旧历史弹窗的宽度和正文间距不变，设置内容不会被挤成一字一行，输入框、选择菜单、模型弹层与密钥显示按钮的尺寸和布局不变

#### Scenario: 0.3.0-rc.1 Desktop 调用与续聊

- **WHEN** Mac Desktop 0.3.0-rc.1 加载正式构建，主 Agent 按默认选型流程派遣已登录的 CLI，用户确认选型，任务完成后再按名续聊一次
- **THEN** 选型卡片可提交，确认后 Worker 启动，两轮均完成，续聊复用同一原生 CLI 会话，两轮事件、退出状态及实际产物均可核对

#### Scenario: 0.3.0-rc.1 Desktop 停止 Worker

- **WHEN** 用户在 Mac Desktop 0.3.0-rc.1 中停止正在运行的 Worker
- **THEN** 插件仅在确认该 Worker 的进程范围已退出后显示停止成功，记录可核对的 `interrupted` 终态和用户停止原因，主 Agent 不自行续聊或重派

#### Scenario: 0.3.0-rc.2 随包四包对齐与唯一来源

- **WHEN** 在官方 0.3.0-rc.2 的隔离 `DSH_HOME` 中安装预览包并启动 Web 宿主
- **THEN** `ui-session`、`ui-conversation`、`ui-subagent`、`ui-chat` 各自唯一的活跃来源均为插件 `runtime-host/`，版本均为 0.3.0-rc.2，manifest 指向官方 tag `dsh-v0.3.0-rc.2` 与提交 `3c8592f5417a5cb74e52832ac656260f3a3b58ee`
- **AND** 继承的 Host 与声明文件与同版本官方 npm 包逐字节一致，主界面、CLI Worker 面板与设置正常打开，浏览器控制台和 Host 日志无插件相关错误

#### Scenario: 0.3.0-rc.2 Desktop 调用、续聊与停止

- **WHEN** Mac Desktop 0.3.0-rc.2 加载正式构建，主 Agent 派遣已登录的 CLI 完成任务后按名续聊一次，再停止一个运行中的 Worker
- **THEN** 两轮均完成且续聊复用同一原生 CLI 会话，事件、退出状态及实际产物可核对；停止仅在进程范围退出后显示成功

#### Scenario: 0.3.0-rc.5 随包四包对齐与唯一来源

- **WHEN** 在官方 0.3.0-rc.5 宿主启用插件
- **THEN** `ui-session`、`ui-conversation`、`ui-subagent`、`ui-chat` 各自唯一的活跃来源均为插件 `runtime-host/`，版本均为 0.3.0-rc.5，manifest 指向官方 tag `dsh-v0.3.0-rc.5` 与提交 `42235f1263a2e7bd2e07617d27f498dcbb77a261`
- **AND** 继承的 Host 与声明文件与同版本官方 npm 包逐字节一致，主界面、CLI Worker 面板与设置正常打开

#### Scenario: 0.3.0-rc.5 Desktop 调用、续聊与停止

- **WHEN** Desktop 0.3.0-rc.5 加载插件，主 Agent 在标准模式派遣已登录的 CLI 完成任务后续聊一次，再停止一个运行中的 Worker
- **THEN** 两轮均完成且续聊复用同一原生 CLI 会话，事件、退出状态及实际产物可核对；停止仅在进程范围退出后显示成功

#### Scenario: 0.4.0-rc.1 随包四包对齐与唯一来源

- **WHEN** 在官方 0.4.0-rc.1 宿主启用插件
- **THEN** `ui-session`、`ui-conversation`、`ui-subagent`、`ui-chat` 各自唯一的活跃来源均为插件 `runtime-host/`，版本均为 0.4.0-rc.1，manifest 指向官方 tag `dsh-v0.4.0-rc.1` 与提交 `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`
- **AND** 继承的 Host 与声明文件与同版本官方 npm 包逐字节一致，主界面、CLI Worker 面板与设置正常打开

#### Scenario: 0.4.0-rc.1 Desktop 调用、续聊与停止

- **WHEN** Desktop 0.4.0-rc.1 加载插件，主 Agent 在标准模式派遣已登录的 CLI 完成任务后续聊一次，再停止一个运行中的 Worker
- **THEN** 两轮均完成且续聊复用同一原生 CLI 会话，事件、退出状态及实际产物可核对；停止仅在进程范围退出后显示成功

#### Scenario: Chat 预设不提供派遣工具

- **WHEN** 用户在 Harness 0.3.0-rc.3 及以上使用内置 Chat 预设
- **THEN** 宿主白名单不包含 `cliworker_*` 工具，插件不绕过该限制

#### Scenario: 当前适配版本可核对

- **WHEN** 查看当前版本的中英文 README、设计说明、原生会话宿主扩展协议或随包资源说明
- **THEN** 当前适配版本均为 0.4.0-rc.1，历史版本记录仍对应当时的宿主版本

#### Scenario: 宿主兼容与重复来源

- **WHEN** 在声明支持的宿主启用或禁用插件
- **THEN** 页面可启动，每个四包身份只有一个活跃来源，启用后原生设置仍可写回 canonical stock 行；不符合接口或来源约束时保留预检错误

#### Scenario: 来源可复核

- **WHEN** 重建或核对随包资源
- **THEN** 固定 tag、真实 Git commit、源码补丁、依赖清单和文件摘要可对应，不把应用短构建标记冒充 tag commit
