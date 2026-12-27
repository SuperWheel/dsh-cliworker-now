# Spec Delta

## ADDED Requirements

### Requirement: 原生子 Agent 列表显示 Worker 真实用量

宿主的子 Agent 切换列表与会话活动列表 SHALL 显示 Worker 已结算的 Token 总数，取值与该 Worker 会话内的用量统计同源：优先整个会话累计，没有累计回执时取最近一次运行。未取得有效回执时 MUST 不显示 Token，MUST NOT 显示 0。宿主原生子 Agent MUST 保留自身统计。

#### Scenario: 查看有用量的 Worker 或分支
- **WHEN** Worker 或其分支已有本会话的有效用量回执，用户打开子 Agent 切换列表
- **THEN** 该行显示此总数，而不是宿主投影中的 0

#### Scenario: 没有用量回执
- **WHEN** Worker 被停止且 CLI 没有返回用量，或该 CLI 不提供 Token 用量
- **THEN** 该行不显示 Token，时长等其他信息照常显示

#### Scenario: 升级前已结束的 Worker
- **WHEN** 已结束的 Worker 没有保存过用量回执，但其运行记录中有有效用量
- **THEN** 列表显示与该 Worker 会话内统计相同的总数

#### Scenario: 从子会话打开上级会话的列表
- **WHEN** 用户停留在某个子会话，从面包屑打开上级会话的子 Agent 列表
- **THEN** 上级会话的 Worker 显示自身用量，不显示 0；重新绑定后不再存在的子会话不保留旧数值
