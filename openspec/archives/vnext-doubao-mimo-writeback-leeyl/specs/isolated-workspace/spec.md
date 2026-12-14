## ADDED Requirements

### Requirement: 隔离副本排除 MiMo 运行锁

Host MUST 在任意层级跳过 `.mimocode/.cron-lock`，既不复制，也不参与合并或请求整合。项目级 CLI 配置、技能及其他目录的同名文件 SHALL 继续按原规则处理。

#### Scenario: 副本生成运行锁和项目产物

- **WHEN** 副本新建 MiMo 运行锁并写入项目产物
- **THEN** 正常合并产物，主目录不产生锁或仅为该锁创建的 `.mimocode` 目录

#### Scenario: 已有副本或两边锁状态不同

- **WHEN** 历史基线含有锁，或主目录和副本分别更新或移除了锁
- **THEN** 不写入、不删除主目录的锁，也不因锁阻塞其他文件合并
