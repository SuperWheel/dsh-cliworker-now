## Why

2026-11-07 用户决定豆包「暂不接入」（v0.8.8 PRD 需求 5.8；旧变更 `add-doubao-cli` 已于 `38b00d5` 删除，正文可用 `git show 38b00d5^:openspec/changes/add-doubao-cli/proposal.md` 查看）。当时有四条理由：CLI 只对团队或企业订阅开放；2.31.3 只有纯文本输出；内部 Mojo IPC 不公开；CDP 驱动 App 的方案只能用云端工具。

面板需求：REQ-0141（目标版本 0.9.4），PRD 草稿见 `doc/prd/2026-11-22-v0.9.4-doubao-cli-PRD.md`。

2026-11-22 调研 dsh-doubao-painter、Fullstop000/doubao-cli、ai4j 三个社区项目后，用户批准做实机探测。结果：官方 `@bytedance/doubao-cli` 升级到 2.37.2 后，用户的**个人账号**通过了服务端校验；新版有 `--output-format stream-json`，事件结构与 Claude Code 的 stream-json 基本一致。理由 1、2 已经解除，理由 3、4 也不再相关。用户 2026-11-22 要求开新变更，按[新 CLI 接入流程](../../../doc/knowledge/cli-integration/new-cli-onboarding.md)接入官方豆包 CLI。

调研与探测的完整证据在仓库外：`/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-11-22-doubao-painter-research/`。其中 `结论.md` 是结论，`probe/p1–p3.jsonl` 是三次真实对话的原始事件流，`official-model-list.json` 是模型目录。

## 调研结论与形态判定

形态判定：**不涉及国内版与国际版**。豆包 CLI 只有一个包（`@bytedance/doubao-cli`）、一个命令和一个配置根（`doubao_cli`），登录只有扫码一种方式，接入流程 1.2 节的 A–D 四种形态均不适用，按单账号 CLI 接入。豆包工作的本地版桌面客户端没有 CLI，不另设入口。

| 项目 | 结论 | 来源 |
| --- | --- | --- |
| 包与命令 | npm `@bytedance/doubao-cli` 2.37.2，命令 `doubao`；npm 包只是启动器（`scripts/run.cjs`），真正的程序装在 `~/Library/Application Support/doubao_cli/app/current/doubao` | 本机 `npm view`、install-results.json |
| 账号门槛 | 2.31.3 `auth status --verify` 退出码 4，提示需要企业账号；升级 2.37.2 后同一个人账号退出码 0，「登录成功，账号已通过验证」 | 2026-11-22 本机实测 |
| 参数 | `-p`、`--output-format text\|json\|stream-json`、`model list`、`--model`、`--effort none…max`、`--permission-mode ask_always\|ask_risky\|always_allow`、`--dangerously-bypass-approvals-and-sandbox`、`--resume <id> -p`、`-C <目录>`、`--export`、`--list`；没有规划模式参数，没有输入流格式，也没有审批转交参数 | 2.37.2 `--help` |
| 事件流 | 首行 `system/init` 带 `session_id`；之后依次是 `assistant` 里的 `tool_use`、`user` 里的 `tool_result`、`stream_event` 里的 `content_block_delta/text_delta`、完整 `assistant` 正文；最后是 `result`（`subtype`、`is_error`、`session_id`、`result.content`、`log_id`、`tool_calls_truncated`）。stderr 只有 `[cli-chat]` 日志行 | `probe/p1–p3.jsonl` |
| 本地工具 | Glob、Read、Edit、Bash 都在本地执行，产物落到 `-C` 指定的目录 | 探测 1、2 |
| 云端工具 | 生图靠内置技能 `seedream-55` 加云端 image_gen 完成，**事件流里不出现 image_gen 这一步**；随后模型用 Bash `curl` 把图下载到工作区 | 探测 3 |
| 续聊 | `--resume <session_id> -p` 沿用同一会话 ID，上下文延续 | 探测 2 |
| 模型与强度 | `model list --json` 返回 13 个模型，每个带 `id`、`name`、`efforts`、`default_effort`、`is_default`（默认 Auto，可选 low/medium/high） | `official-model-list.json` |
| 权限 | ask_risky 在非终端下对工作区内的 Edit 和 Bash（python、curl）**没有请求审批**；ask_always 的行为以及「需要审批时」的事件形态未测 | 探测 2、3 |
| 进程 | 每次探测结束后，`pgrep -f doubao_cli` 都为 0 | 实测 |
| 自动更新 | 启动器只在终端交互时询问更新；`DOUBAO_CLI_NO_UPDATE_CHECK=1` 可关闭检查 | 旧调研与接入流程 1.4 节 |

1.5 节阻断条件：可程序化输出、真实会话 ID 已满足；需要代填密码的情况不存在（扫码由用户在原生终端完成）；**能否确认进程范围退出尚未实测**，要先探测再实现停止逻辑。

## What Changes

- 新增 CliId `doubao`：名称「豆包 CLI」，短名 `doubao`，配置项 `doubaoExecutable`（默认 `doubao`），transport `doubao-stream-v1`。
- 新增 runner `native-doubao.mjs`：每轮启动一个 `-p … --output-format stream-json` 进程，把事件映射为本插件的正文、工具、终态事件，续聊用 `--resume`。尽量复用 `native-claude.mjs` 的 stream-json 解析，但不使用 Claude 专有的输入流和审批参数。
- 模型目录来自 `model list --json`，强度按各模型的 `efforts` 发布。
- 权限三档按原生模式映射；「询问」档是否提供由探测结果决定。不支持规划模式。
- 账号：状态用 `auth status --verify`，登录和退出在原生终端里执行 `doubao login` / `doubao logout`。
- 可执行文件发现、最低版本 2.37.2、更新入口、图标、设置页、i18n、README 与协议文档同步。

## 范围外事项

- 社区 Fullstop000/doubao-cli（冒充桌面端、调用私有接口）、dsh-doubao-painter（CDP 驱动 App）、ai4j（火山方舟付费 API）都不作为接入通道。理由见 `结论.md`。
- 豆包 App 内的提问卡片代答、`--service-start` 远程派发服务。
- 云端工具（生图、生视频等）过程的单独展示：stream-json 不提供，只如实显示它前后的本地步骤。
- 火山方舟「其他服务商」预设和方舟生图/生视频工具，另立变更。

## Capabilities

### New Capabilities

- `doubao-cli`：豆包 CLI 的身份与发现、账号、模型与强度、权限三档、stream-json 会话与续聊、停止、云端工具限制及验证边界。

### Modified Capabilities

- 无。实现时如果需要改动共享 runner 或通用规格，再在本变更中补充增量。

## Impact

- 共享：`src/shared/types.ts`、`worker-permissions.ts`、`conversation-features.ts`、`account-links.ts`。
- Host：`routing.ts`、`index.ts`、`process.ts`、`adapters.ts`、`accounts.ts`、`cli-account-binding.ts`、`authorized-catalog.ts`、`runtime.ts`、`native-worker.ts`、`native-bridge.mjs`、`cli-native-capabilities.mjs`、`telemetry.ts`、`windows-cli-installation.ts`，以及 CLI 更新相关模块。
- 新文件：`src/host/native-doubao.mjs`、`src/host/doubao-catalog.mjs`（或并入适配器）、`src/client/assets/doubao.png`、`doc/assets/cli-icons/<编号>-doubao/`、`doc/protocols/doubao-protocol.md`。
- Client：`icons.tsx`、i18n 文案。构建：`scripts/build.mjs` 运行资源清单。
- 不改变其他 CLI 的行为。
