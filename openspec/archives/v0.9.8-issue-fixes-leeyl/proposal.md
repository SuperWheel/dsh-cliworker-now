# Proposal

## Why

2026-12-22 收到两个 v0.9.7 的 GitHub issue，用户 2026-12-23 要求修复并定版本号 0.9.8：

- [issue #22](https://github.com/SuperWheel/dsh-cliworker-now/issues/22)：Windows 上 Antigravity（agy）1.6.1 已登录，插件始终显示「尚未登录」，无法派遣。agy 1.6 起把统一登录存为另一个凭据 `gemini:antigravity-unified`，插件只读旧名。
- [issue #23](https://github.com/SuperWheel/dsh-cliworker-now/issues/23)：与主题 `dsh-claude-style` 同时启用时，普通会话的模型选择器退回宿主原生样式。插件在所有会话里以 `priority: -1` 代理模型座位，主题据此认为座位已被第三方接管。

## What Changes

- Antigravity 登录读取按 agy 自己的规则选槽位：统一登录标记文件存在时只读统一槽位，不存在时只读旧槽位，两者不互相兜底。Windows、macOS、Linux 同步处理。
- 同一账号从旧槽位换到统一槽位时，绑定与来源标识不变，旧任务照常续聊。
- 模型座位的代理改为按需登记：只有界面上挂载了 CLI Worker 会话或插件打开的 DSH 子 Agent 会话时才登记，全部离开后撤销；普通会话保持宿主原生登记。
- 插件版本号 0.9.8。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `cli-account-isolation`：Windows、macOS、Linux 的 Antigravity 登录按 agy 1.6 的登录槽位读取。
- `native-cli-conversations`：普通会话不登记模型座位代理。

## Impact

`src/host/` 的 Antigravity 账号读取模块与 `windows-agy-account.ps1`、`src/client/harness-control-guards.tsx`、相关测试、README 与 `doc/`。不改 Harness 核心，不改主题，不写入或迁移用户凭据。

## 成功指标（基线、目标）

| 指标             | 基线                        | 目标与核对方式                                                                |
| ---------------- | --------------------------- | ----------------------------------------------------------------------------- |
| agy 1.6 统一登录 | 判为未登录                  | Windows 实机帮助脚本读到统一凭据并判为已登录；三平台自动化用例通过            |
| 残留凭据         | —                           | 标记存在而统一凭据缺失时判未登录，与真实 agy 1.6.1 一致                       |
| 模型座位         | 普通会话首项 priority 为 -1 | 普通会话首项为宿主原生项（priority 0）；Worker 会话仍由插件代理               |
| 主题共存         | 主题模型按钮不出现          | 隔离 Web 同时启用两个插件，普通会话出现主题模型按钮，Worker 会话显示 CLI 模型 |

## 范围外

DSH 0.3.0-rc.4 适配。旧槽位在 Windows、macOS 上的文件回退路径保持不变。GitHub 推送、npm 与 Release 发布、issue 回复须用户另行批准。
