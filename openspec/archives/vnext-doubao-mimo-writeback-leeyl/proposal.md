# Proposal

## Why

豆包实机记录缺少 `observedModel`，协议文档已说明原生流没有模型回读，但选型规格尚未写明。MiMo 在隔离副本更新的运行锁被 `mergeIsolatedWorkspace` 当作项目文件写回。

## What Changes

- 明确豆包选型和原生确认的区别，补充模拟流回归。
- 隔离复制与合并都跳过 MiMo 运行锁，保留项目配置和技能。

## Capabilities

### Modified Capabilities

- `doubao-cli` 明确无原生回读时的记录。
- `isolated-workspace` 排除运行锁，兼容已有副本。

## Impact

涉及 Host 隔离工作区、规格、文档和测试。Client、原生参数、桥协议、安装方式与依赖不变。

## 成功指标（基线、目标）

模拟成功轮次仍无虚构模型。副本写入目标和锁后，主目录仅收到目标，原有锁保持原样。

## 范围外

不清理用户目录，不根据任务文字推断路径白名单，不运行真实模型。
