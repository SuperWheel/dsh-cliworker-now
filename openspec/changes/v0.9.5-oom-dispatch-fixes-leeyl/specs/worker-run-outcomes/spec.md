## ADDED Requirements

### Requirement: 任务结果在输出预算内保持完整
`cliworker_start` 与 `cliworker_followup` 的任务结果 SHALL 是序列化后不超过 12000 个 UTF-8 字节的合法 JSON。适用于本轮的 `workerId`、`agentName`、`runId`、`status`、`error`、`stoppedBy`、`permission`、`permissionSummary`、`guidance`、`notice` 等元数据 MUST 完整保留在 `response` 之前；MUST NOT 为不适用的轮次补造字段值。只有 `response` 可按剩余预算在完整字符边界截断；预算 SHALL 包含 JSON 转义、结构和截断标记，完整回复仍保存在 Worker 记录中。

#### Scenario: 长回复仍携带合并指引
- **WHEN** 在隔离副本启动或续聊的任务正常完成，CLI 回复约 50 KB
- **THEN** 主 Agent 读到不超过 12000 字节的合法 JSON，含 `workerId`、`runId`、`status` 与完整合并指引；`response` 带截断标记，Worker 记录仍可读取完整回复，宿主不出现「[output truncated]」

#### Scenario: 手动停止长回复
- **WHEN** 用户手动停止一个回复超长的任务
- **THEN** 结果含 stoppedBy: user，主 Agent 不再续派

#### Scenario: 短回复不截断
- **WHEN** 回复较短
- **THEN** 输出字段与修复前一致，只是 response 移到元数据之后

#### Scenario: 多字节字符跨越边界
- **WHEN** 回复含多字节中文且恰好跨越预算边界
- **THEN** 截断位置不切断 UTF-8 字符，JSON 可解析
