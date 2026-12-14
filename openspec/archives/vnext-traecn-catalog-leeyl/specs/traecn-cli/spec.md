## MODIFIED Requirements

### Requirement: TRAE 模型目录

模型目录 SHALL 在确认已登录后来自 `traecli models --json`，执行 ID 取 `config_name`、显示名取 `name`。有名称但缺少 `config_name` 的条目 MUST 跳过，其余有效模型按原顺序保留。非空目录没有可确认的执行 ID 或包含显式无效 ID 时 MUST 报格式无效。未登录时 `[]` MUST 报未登录，已登录时 `[]` MUST 报“当前账号暂无可确认模型”，二者都 MUST NOT 发布为成功的空目录。每个模型的强度 SHALL 只有原生默认（`default`），插件 MUST NOT 提供其他强度，直到 TRAE 公开可核实的强度来源。执行时 SHALL 通过 ACP `session/set_config_option` 选择模型并核对回执。

#### Scenario: 已登录的目录

- **WHEN** 已登录，`models --json` 返回 18 项且均有执行 ID
- **THEN** 目录列出 18 个模型，执行 ID 为各自的 `config_name`，强度只有原生默认

#### Scenario: 部分条目没有执行 ID

- **WHEN** 目录中一个具名条目没有 `config_name`，其余 23 项均有有效 ID
- **THEN** 仅显示这 23 项，不用 `name` 或 `backend_model` 补造 ID

#### Scenario: 非空目录没有执行 ID

- **WHEN** 所有条目都缺少 `config_name`
- **THEN** 报「TRAE CN 模型目录格式无效」，不返回成功的空目录

#### Scenario: 所选模型不在 ACP 目录

- **WHEN** Worker 保存的模型不在本次 `session/new` 返回的 `model` 选项中
- **THEN** 拒绝发送任务并要求重新选型，不改用默认模型

#### Scenario: 跨平台目录文本

- **WHEN** 标准输出中的目录带有 BOM、CRLF、ANSI 或前置提示行，标准错误另有普通诊断
- **THEN** 插件 SHALL 读取完整目录，仍拒绝非法 JSON、多个目录及套餐不支持的结果
