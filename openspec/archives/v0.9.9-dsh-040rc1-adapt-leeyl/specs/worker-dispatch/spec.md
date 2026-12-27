## ADDED Requirements

### Requirement: 限制性分句不是 CLI 名称

识别本步派遣目标时，SHALL 把后续分句里的「不要改用其他 CLI」「列出支持的 CLI」等说法当作限制或普通内容，不得当作 CLI 名称，也不得因此给出「CLI 无法确定」的提示。已写明的 CLI SHALL 保持为派遣目标；同一句写出的多个 CLI 仍按多目标处理，MUST NOT 只取其中一个。

#### Scenario: 指定 CLI 并禁止改用其他 CLI

- **WHEN** 用户说「用 Codex 写 a.txt，不要改用其他 CLI」
- **THEN** 派遣目标为 Codex，不返回候选错误

#### Scenario: 只提出设定要求

- **WHEN** 用户说「请派一个 Codex CLI Worker 新建文件。用已保存的模型设定，不要改用其他 CLI」
- **THEN** 插件不追加「本步用户调用的 CLI 无法确定」提示，由主 Agent 按用户写明的 Codex 派遣

#### Scenario: 逗号分隔的多个 CLI

- **WHEN** 用户说「用 codex 写 a，agy cli 写 b」
- **THEN** 仍判为多个目标，不只派遣 Codex
