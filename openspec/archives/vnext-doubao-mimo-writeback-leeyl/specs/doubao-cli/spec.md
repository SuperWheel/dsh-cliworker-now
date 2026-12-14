## ADDED Requirements

### Requirement: 豆包模型回读边界

已核验的豆包 stream-json 不回报实际模型和强度。缺少原生确认时，Host MUST 保持 `observedModel` 缺省，不能用目录、选型、启动参数或成功终态推断实际使用值。

#### Scenario: 成功但没有回读

- **WHEN** 豆包按选型启动，init 只提供会话 ID，整轮无模型回读且正常完成
- **THEN** 保留会话和选型，本轮事件及 Worker 均不记录已观测模型
