# Proposal

## Why

DeepSeek Harness 于 2026-12-12 发布 0.3.0-rc.1（npm `next`），本机 Mac Desktop 已更新到该版本。插件的开发 SDK、随包原生界面和默认 vendor 目标仍为 0.2.2-rc.5，中间跨过 0.2.3-alpha.1～4 与 0.3.0-alpha.1 共五个预发布版本，属于次版本升级。需要将三者对齐到 0.3.0-rc.1，并核实插件在该宿主上的加载、派遣、续聊与停止。

## What Changes

- 固定 0.3.0-rc.1 的 npm 发布来源和官方 tag，核对 0.2.2-rc.5 → 0.3.0-rc.1 的源码及已安装 npm 包差异，按结论处理实际影响插件的兼容性变化。
- 将全部 `@deepseek-ai/dsh*` 开发依赖精确锁定到 0.3.0-rc.1（含官方改名、删除或新增的必需包），同步锁文件、Cordis 版本要求与 workspace 发布期限例外。
- 新增 0.3.0-rc.1 构建目标并设为默认 vendor 目标，保留旧目标的校验路径。在固定源码上迁移随包四包补丁，重建 `ui-session`、`ui-conversation`、`ui-subagent`、`ui-chat` 并更新 `runtime-host/`。
- 复核类型检查、lint、全量回归、隔离构建、隔离 Web 宿主与 Mac Desktop 的加载与核心流程。同步中英文 README、设计文档、原生会话宿主扩展协议文档及 `runtime-host/README.md` 中的当前适配版本。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `package-distribution`：随包原生界面、开发 SDK 及默认构建目标对齐 0.3.0-rc.1，按实际证据声明宿主兼容范围。

## Impact

涉及 `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`scripts/host-targets.json` 及构建和 vendor 脚本、`host-extensions/`、`runtime-host/`、相关测试及文档。Host 与 Client 继续通过原生 Gateway、Remote 和 Cordis 扩展点接入；业务代码仅在查出与插件有关的破坏性变化时做必要的兼容适配。

## 成功指标（基线、目标）

| 指标 | 基线 | 目标与核对方式 |
| --- | --- | --- |
| SDK 与随包资源 | 开发依赖、默认 vendor 目标、四个随包界面均为 0.2.2-rc.5 | 全部对齐 0.3.0-rc.1。冻结安装通过，非 DSH 锁文件包集合变化可解释，构建和 vendor 校验通过 |
| 回归 | 升级前同一基线提交的 macOS 全量 Vitest 结果（见任务 1） | 升级后零新增失败，通过数不少于基线；类型检查、lint 0 error，格式检查通过 |
| 宿主运行 | 0.3.0-rc.1 的插件加载及核心流程待验证 | 隔离 Web 与 Mac Desktop 加载通过，真实派遣完成并沿用同一会话续聊，停止后核实 Worker 进程退出 |

## 范围外

0.3.0 新增宿主功能的接入、0.3.0 正式版适配另行处理。Windows 实机仅在用户安排时做基础加载与派遣检查。版本号、GitHub 推送、npm 与 Release 发布须用户另行批准。
