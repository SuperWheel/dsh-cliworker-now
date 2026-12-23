# Proposal

## Why

DeepSeek Harness 于 2026-12-23 发布 0.3.0-rc.5（npm `next`），本机 Mac 与 Windows Desktop 都已更新到该版本。插件的开发 SDK、随包原生界面和默认 vendor 目标仍为 0.3.0-rc.2，需要对齐并核实加载、派遣、续聊与停止。用户同时要求把 Antigravity CLI（agy）升级到最新版并确认可用。

## What Changes

- 核对 0.3.0-rc.2 → 0.3.0-rc.5（含 rc.3、rc.4）的 npm 包与官方源码差异，处理影响插件的变化。
- 全部 `@deepseek-ai/dsh*` 开发依赖精确锁定 0.3.0-rc.5，同步锁文件与发布期限例外；新增 0.3.0-rc.5 构建目标并设为默认，迁移随包四包补丁并更新 `runtime-host/`。
- 在 Mac 与 Windows 测试机把 agy 升级到官方最新版，核对登录、模型、派遣、续聊与停止；有不兼容再修。
- 同步 README、设计与协议文档的当前适配版本；版本号沿用 0.9.8（用户 2026-12-23 指定）。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `package-distribution`：随包原生界面、开发 SDK 及默认构建目标对齐 0.3.0-rc.5。

## Impact

涉及 `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`scripts/host-targets.json`、`host-extensions/`、`runtime-host/`、相关测试及文档。不修改 Harness 核心，不接入 rc.3 至 rc.5 新增的宿主功能。
