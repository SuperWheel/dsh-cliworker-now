## Why

WorkBuddy 国际版在同一项目先后给出两份模型快照。Fast 的 ID 从 `fast-model` 变成 `auto`，两者都有 Low。旧偏好无法通过新的授权，Worker 菜单还可能展示旧目录。ZCode 卡片和确认也分别读目录，完整路由可能变化。

## What Changes

- WorkBuddy 两版和 ZCode 卡片确认时若选项消失，明确重新询问一次。
- 续聊时保留原会话和偏好，更新菜单并提示用户改选后重发。保持严格 ID、强度和实时授权。

## Capabilities

### New Capabilities

### Modified Capabilities

- `worker-dispatch`：处理选型与授权之间的目录变化。

## Impact

Host 派遣、续聊、展示目录与集成测试。复用 Harness 原生控件，无存储迁移或新增账号操作。
