# Spec Delta

## ADDED Requirements

### Requirement: 模型座位只在 Worker 会话显示时代理

插件 SHALL 仅在界面上显示了已登记的 CLI 子会话或插件打开的 DSH 子 Agent 会话时，登记 `conversation.input.model` 的代理；全部离开后 MUST 撤销，使该座位首项恢复为宿主或其他插件的原登记。撤销与停用 MUST NOT 影响原登记及其子座位。Worker 会话中的模型、权限与规划控件行为 MUST 保持不变。

#### Scenario: 只显示普通会话

- **WHEN** 已启用插件，界面上只有普通会话
- **THEN** 模型座位没有插件登记，按优先级判断座位的主题可以重绘模型选择器

#### Scenario: 打开 Worker 会话

- **WHEN** 用户打开或停靠显示一个 CLI Worker 会话
- **THEN** 模型座位由插件代理，显示该 CLI 的模型与强度，其他主题不会将其替换为 DSH 模型

#### Scenario: 离开 Worker 会话

- **WHEN** 最后一个 Worker 会话界面关闭、收起或切换为普通会话
- **THEN** 撤销代理，普通会话的模型座位恢复原登记

#### Scenario: 收起右侧栏

- **WHEN** Worker 会话停靠在右侧栏，用户收起右侧栏后又展开
- **THEN** 收起期间撤销代理，展开后重新代理

#### Scenario: 权限与规划插件都已停用

- **WHEN** 宿主配置停用了原生权限与规划控件，只保留模型控件
- **THEN** Worker 会话仍可选择该 CLI 的模型与强度

#### Scenario: 原生座位更替

- **WHEN** Worker 会话显示期间宿主模型座位被卸载后重新登记
- **THEN** 代理跟随新的原登记，不保留旧子座位数据
