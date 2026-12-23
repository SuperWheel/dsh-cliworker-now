# Spec Delta

## ADDED Requirements

### Requirement: Antigravity 按 agy 当前登录槽位读取账号

agy 1.6 起有旧登录与统一登录两个槽位。Host SHALL 按 agy 自己的标记文件选择槽位：标记存在且环境变量 `AGY_UNIFIED_LOGIN` 未显式关闭时为统一槽位，否则为旧槽位。两个槽位 MUST NOT 互相兜底。标记状态因「不存在」以外的原因无法确定时 MUST 报告读取失败，不判为已登录或未登录。来源标识 MUST 与旧槽位相同，同一账号的绑定版本不因槽位变化而改变。

#### Scenario: Windows 统一登录

- **WHEN** Windows 上主目录标记存在，凭据管理器有 `gemini:antigravity-unified`，没有 `gemini:antigravity`
- **THEN** 设置页显示已登录及邮箱，绑定成功，模型与强度可选

#### Scenario: macOS 统一登录

- **WHEN** macOS 上主目录标记存在，钥匙串有 `antigravity-unified` 条目
- **THEN** 按该条目显示已登录并绑定

#### Scenario: 统一槽位已退出而旧凭据残留

- **WHEN** 主目录标记存在，统一凭据与统一令牌文件都不存在，旧凭据仍在
- **THEN** 显示未登录，不使用旧凭据

#### Scenario: 未启用统一登录

- **WHEN** 没有任何标记，或 `AGY_UNIFIED_LOGIN` 显式关闭
- **THEN** 只读旧槽位，即使统一凭据存在也不使用

#### Scenario: 同一账号换到统一槽位

- **WHEN** 同一 Google 账号从旧槽位改为统一槽位登录
- **THEN** 绑定版本不变，已有任务按原会话续聊

#### Scenario: 标记不可读

- **WHEN** 检查标记文件时出现权限等「不存在」以外的错误
- **THEN** 显示登录状态读取失败，拒绝绑定，不启动任务

#### Scenario: 读取期间切换槽位

- **WHEN** 插件正在读取旧槽位凭据，agy 同时切换到统一槽位
- **THEN** 本次读取按失败处理，不用旧账号绑定或启动任务，重试后读取新槽位

### Requirement: Antigravity 统一槽位的读取位置

系统凭据 SHALL 只由主目录标记 `~/.gemini/antigravity-unified-session` 决定：统一槽位读 service `gemini`、account `antigravity-unified`（Windows 目标 `gemini:antigravity-unified`）。令牌文件 SHALL 由主目录标记或 `~/.gemini/antigravity-cli/antigravity-oauth-token-unified-session` 决定：任一存在时读 `~/.gemini/antigravity-cli/antigravity-oauth-token-unified`。旧槽位的读取位置，以及各平台何时读文件的规则不变。

#### Scenario: Linux 统一登录

- **WHEN** Linux 上任一标记存在，统一令牌文件是有效登录
- **THEN** 按该文件显示已登录并绑定，不读旧文件

#### Scenario: Windows 统一凭据缺失时读统一文件

- **WHEN** Windows 上任一标记存在，凭据管理器没有对应条目，统一令牌文件是有效登录，旧令牌文件属于另一账号
- **THEN** 按统一令牌文件显示已登录并绑定，不读旧文件
