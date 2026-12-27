## MODIFIED Requirements

### Requirement: 会话分支
对支持分支的 CLI，用户 SHALL 能从最新完成轮创建分支；对支持较早截点的 CLI，SHALL 能从较早完成轮创建分支。分支 MUST 使用 CLI 原生分支生成新的原生会话 ID，新建同父 Worker 与 Harness 子会话并包含截点前历史；原会话 MUST 保持可继续。Worker 运行中或有排队消息时 MUST 拒绝分支；分支任一步失败 MUST 清理已创建资源、报告错误且不重发原任务。

#### Scenario: 从最新轮分支
- **WHEN** 用户在空闲的 Claude Code 子会话中点击最新一轮的分支按钮
- **THEN** 出现新的 Worker 子会话，含此前历史，其 CLI 会话 ID 与原会话不同，原会话仍可继续发送

#### Scenario: 不支持较早截点
- **WHEN** 用户在 Claude Code 子会话中把鼠标移到较早一轮的分支按钮
- **THEN** 按钮禁用并提示“当前 CLI 只支持从最新一轮分支”

#### Scenario: 运行中拒绝
- **WHEN** Worker 正在运行时调用分支
- **THEN** 请求被拒绝并说明需等待当前运行结束，不创建任何新 Worker

#### Scenario: 原生会话存储沿用
- **WHEN** Pi、OpenCode 或 ZCode 从最新完成轮创建分支，之后重启 Host 或再次分支
- **THEN** 新 Worker MUST 沿用源会话的原生状态目录，新旧会话 ID 保持独立，新分支的后续输入能找到已创建的原生会话

#### Scenario: ZCode 纯对话分支
- **WHEN** ZCode 已有完成轮但没有工作区检查点
- **THEN** 插件 SHALL 从原生消息列表取得最新助手消息 ID，以 `session/fork` 的 message 目标创建包含该轮的分支，MUST NOT 伪造检查点或发送模型任务

#### Scenario: 分支后立即续聊
- **WHEN** 宿主启用自动上下文压缩，用户从已完成的 Worker 创建分支并在分支里发送消息
- **THEN** 分支初始化成功且消息正常执行；继承历史中的内部路由 MUST 指向分支自身，MUST NOT 被宿主当作切换模型而拒绝；继承的消息正文与来源保持不变

#### Scenario: 命令执行后清除自身文字
- **WHEN** 用户在 Worker 输入框用回车或菜单执行 `/fork`、`/goal` 或 `/feedback`
- **THEN** 输入框 MUST 只清除该命令文字；命令当前不可用时 MUST 保留原文

#### Scenario: 分支沿用所选权限档位
- **WHEN** 用户已为源 Worker 选择「询问」，随后从该 Worker 创建分支
- **THEN** 分支 MUST 按「询问」运行，不得回落为主对话的较高档位；源 Worker 没有保存档位时，分支同样跟随主对话
