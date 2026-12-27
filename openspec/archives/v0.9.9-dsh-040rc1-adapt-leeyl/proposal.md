# Proposal

## Why

DeepSeek Harness 于 2026-12-26 发布 0.4.0-rc.1，本机 Mac Desktop 已更新到该版本。插件的开发 SDK、随包原生界面和默认 vendor 目标仍为 0.3.0-rc.5，插件声明的 Cordis peer（`~4.2.0`）也不包含新宿主使用的 4.3.0。0.4.0 有多处破坏性变化：Cordis 关联服务键改用冒号、监听器选项不再接受布尔值、timer 服务移入 `std`、工作区改为拥有环境、会话停止请求携带多个会话、输入触发与命令服务拆包。需要逐条核对并适配。

## What Changes

- 固定 0.4.0-rc.1 的 npm 发布来源和官方 tag，逐篇对照 0.3.0-rc.2 至 0.4.0-alpha.3 的升级指南，处理实际影响插件的变化。
- 全部 `@deepseek-ai/dsh*` 开发依赖精确锁定到 0.4.0-rc.1，Cordis 及配套包按宿主要求升级，插件的 Cordis peer 与宿主一致。
- 新增 0.4.0-rc.1 构建目标并设为默认，迁移随包四包补丁，重建 `runtime-host/`。
- 在隔离 Web 宿主与 Mac Desktop 上核对加载、派遣、续聊与停止，同步当前适配版本说明。
- 插件版本号改为 0.9.9（用户 2026-12-27 指定）。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `package-distribution`：随包原生界面、开发 SDK 及默认构建目标对齐 0.4.0-rc.1。

## Impact

涉及依赖清单与锁文件、`scripts/host-targets.json`、`host-extensions/`、`runtime-host/`、受宿主接口变化影响的 Host 与 Client 源码及测试、当前版本说明。

## 成功指标（基线、目标）

| 指标 | 基线 | 目标与核对方式 |
| --- | --- | --- |
| SDK 与随包资源 | 均为 0.3.0-rc.5 | 全部对齐 0.4.0-rc.1，冻结安装、peer 检查、vendor 校验通过 |
| 回归 | main 的全量 Vitest 结果 | 零新增失败，类型检查通过，lint 0 error |
| 宿主运行 | v0.9.8 在 0.4.0-rc.1 上的实际表现（见任务 1） | 隔离 Web 与 Mac Desktop 加载正常，真实派遣、续聊、停止通过 |

## 范围外

0.4.0 新增宿主功能的接入、0.3.x 宿主的继续兼容（旧宿主用户留在 v0.9.8）。Windows Desktop 验收、推送、npm 与 Release 发布须用户另行批准。
