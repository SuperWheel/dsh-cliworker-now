## ADDED Requirements

### Requirement: Antigravity 沙箱结论只由明确证据得出
Antigravity 跳过原生确认依赖主机的终端沙箱。零输入探测中，只有「没有任何自动审批警告且会话已初始化」或「已知的账号不支持警告」才 SHALL 判为有终端沙箱。警告给出沙箱不可用的原因时 SHALL 判为没有终端沙箱；警告的措辞或原因无法识别、警告不完整或探测超时时 SHALL 判为未能确认。后两种结论下 MUST NOT 添加跳过确认参数，原生请求 SHALL 逐条经 DSH 审批；旧版 stream 后备 SHALL 按仅工作区编辑运行。识别 MUST NOT 依赖某一 agy 版本的完整警告原文。结论 SHALL 在探测进程关闭、错误输出读完后得出；同时出现多种原因时以没有沙箱为准，与自动审批警告无关的日志 MUST NOT 触发降级。

#### Scenario: agy 1.6.x 在没有沙箱的 Windows 上改写警告
- **WHEN** Windows 11 23H2 上的 agy 1.6.3 报告 `--mode auto is not available: sandboxing on Windows requires Windows 11 24H2 or later …`
- **THEN** 插件判为没有终端沙箱，不跳过确认，命令与编辑请求逐条经 DSH 审批，时间线写明此主机没有终端沙箱

#### Scenario: 警告原因无法识别
- **WHEN** agy 报告自动审批不可用，但原因不在已知范围内
- **THEN** 插件判为未能确认沙箱，不跳过确认，时间线写明未能确认此主机的终端沙箱
