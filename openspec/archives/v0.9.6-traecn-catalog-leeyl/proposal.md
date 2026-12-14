# Proposal

## Why

macOS 的 `traecli 0.215.0` 正常返回 24 项，首项没有 `config_name`。`discoverTraecnModels` 的全量校验使其余 23 项也无法选择。

## What Changes

保留原顺序和原生执行 ID，跳过有名称但缺少执行 ID 的条目。目录整体无效时仍拒绝选型。

## Capabilities

### New Capabilities

### Modified Capabilities

- `traecn-cli`：兼容部分条目没有 `config_name` 的模型目录。

## Impact

限 Host 目录解析、回归测试和说明。Client、安装方式和 ACP 协议不变。

## 成功指标（基线、目标）

同一份实采目录从报格式错误恢复到列出 23 项。旧格式、空目录及格式错误回归通过。

## 范围外

不切换账号、不启动模型、不更新 Desktop。
