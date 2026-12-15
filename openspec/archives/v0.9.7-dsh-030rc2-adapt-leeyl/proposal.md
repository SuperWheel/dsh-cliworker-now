# Proposal

## Why

DeepSeek Harness 于 2026-12-14 发布 0.3.0-rc.2（npm `next`），本机 Mac Desktop 已更新到该版本。插件的开发 SDK、随包原生界面和默认 vendor 目标仍为 0.3.0-rc.1，需要对齐并核实加载、派遣、续聊与停止。

同时，用户在 Desktop 0.3.0-rc.2 上报告：右侧停靠 CLI Worker 面板时，主对话标题栏「环境 / 子智能体」浮层里工作区行的「工作目录」提示向右伸出主对话列，被 Worker 面板盖住，只露出一小截。

## What Changes

- 固定 0.3.0-rc.2 的 npm 发布来源和官方 tag，核对 0.3.0-rc.1 → 0.3.0-rc.2 的源码与 npm 包差异，按结论处理影响插件的兼容性变化。
- 全部 `@deepseek-ai/dsh*` 开发依赖精确锁定 0.3.0-rc.2，同步锁文件与 workspace 发布期限例外；新增 0.3.0-rc.2 构建目标并设为默认 vendor 目标，迁移随包四包补丁并更新 `runtime-host/`。
- 查明「工作目录」提示被遮挡的根因并修复：Worker 面板停靠时主对话浮层及其提示完整显示，关闭浮层、隐藏面板或停用插件后还原。
- 同步中英文 README、设计文档、原生会话宿主扩展协议文档及 `runtime-host/README.md` 的当前适配版本；插件版本号定为 0.9.7（用户 2026-12-14 指定）。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `package-distribution`：随包原生界面、开发 SDK 及默认构建目标对齐 0.3.0-rc.2。
- `worker-management`：Worker 面板停靠时不遮挡主对话标题栏浮层的提示。

## Impact

涉及 `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`scripts/host-targets.json` 及构建和 vendor 脚本、`host-extensions/`、`runtime-host/`、`src/client/` 中处理原生浮层层级的模块、相关测试及文档。不修改 Harness 核心，不接入 0.3.0 新增宿主功能。

## 成功指标（基线、目标）

| 指标           | 基线                                                    | 目标与核对方式                                                            |
| -------------- | ------------------------------------------------------- | ------------------------------------------------------------------------- |
| SDK 与随包资源 | 开发依赖、默认 vendor 目标、四个随包界面均为 0.3.0-rc.1 | 全部对齐 0.3.0-rc.2；冻结安装、构建与 vendor 校验通过                     |
| 回归           | 升级前同一基线提交的 Node 24 全量 Vitest 结果           | 零新增失败；typecheck 通过、lint 0 error 且 warning 不增加、格式检查通过  |
| 浮层遮挡       | 停靠 Worker 面板时「工作目录」提示被盖住                | Desktop 0.3.0-rc.2 实机截图提示完整显示；关闭、隐藏与停用后还原有测试覆盖 |
| 宿主运行       | 0.3.0-rc.2 的插件加载与核心流程待验证                   | 隔离 Web 与 Mac Desktop 加载通过，真实派遣、续聊与停止可核对              |

## 范围外

0.3.0 新增宿主功能接入、0.3.0 正式版适配另行处理。Windows 实机仅在用户安排时检查。GitHub 推送、npm 与 Release 发布须用户另行批准。
