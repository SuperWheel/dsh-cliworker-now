## ADDED Requirements

### Requirement: 任务结果在输出预算内保持完整
`cliworker_start` 与 `cliworker_followup` 的任务结果 SHALL 先序列化为合法 JSON，再由宿主按 12000 个 UTF-8 字节限制输出。Host SHALL 先写入适用于本轮的元数据，最后写入 `response`，并按同一预算计入 JSON 结构、转义、截断标记及宿主追加的状态行（含失败详情）。若完整结果可容纳，或元数据本身不超过 3000 字节，Host SHALL 保留元数据原值。只有完整结果放不下且元数据本身超过 3000 字节时，Host SHALL 按 3000 字节的元数据目标缩短 `task`、`error` 和 `notice`，同步使用缩短后的错误详情和 `guidance` 中的提示，保留标识、状态、权限、固定指引及隔离副本完整路径。Host MUST NOT 补造不适用的字段值。

Host SHALL 按剩余预算在完整字符边界保留 `response` 尾部。省略说明放不下时使用「…」，连省略号也放不下时使用空正文，原本无正文时省略该字段。完整回复仍保存在 Worker 记录中。

#### Scenario: 长回复仍携带合并指引
- **WHEN** 在隔离副本启动或续聊的任务正常完成，CLI 回复约 50 KB
- **THEN** 主 Agent 读到不超过 12000 字节的合法 JSON，含 `workerId`、`runId`、`status` 与完整合并指引；`response` 带截断标记，Worker 记录仍可读取完整回复，宿主不出现「[output truncated]」

#### Scenario: 手动停止长回复
- **WHEN** 用户手动停止一个回复超长的任务
- **THEN** 结果含 stoppedBy: user，主 Agent 不再续派

#### Scenario: 短回复不截断
- **WHEN** 回复与完整元数据、宿主状态行一起能放入预算
- **THEN** 输出字段与修复前一致，只是 response 移到元数据之后

#### Scenario: 多字节字符跨越边界
- **WHEN** 回复含多字节中文且恰好跨越预算边界
- **THEN** 截断位置不切断 UTF-8 字符，JSON 可解析

#### Scenario: 元数据单独超限
- **WHEN** 元数据连同宿主状态行已经超过 12000 字节，即使回复为空或很短
- **THEN** 仍缩短本轮存在的 `task`、`error` 和 `notice`，再按重新计算的预算处理正文；隔离副本路径和固定指引保持完整。固定字段已用尽预算时，Host 对这些字段没有进一步缩短步骤
