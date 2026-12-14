## ADDED Requirements

### Requirement: 私有状态树权限清理容忍并发删除

进程范围退出后，Host SHALL 等待 Worker 私有状态树权限清理。遍历时遇到 ENOENT SHALL 视为该路径已移除，继续处理其他条目。其他错误 MUST 传给调用方处理。

#### Scenario: 根目录或子项已删除

- **WHEN** 清理开始前根目录已移除，或遍历中某个子项已移除
- **THEN** 清理不因该路径缺失而失败，其余普通文件在 POSIX 下仍收紧为 0600

#### Scenario: 文件具有外部硬链接

- **WHEN** 清理发现具有多个硬链接的文件
- **THEN** 拒绝更改其权限并报告清理错误
