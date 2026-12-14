# Tasks

## 1. 核对模型回读和隔离写回 〔后端｜2h〕

- [x] 1.1 核对持久化事件、原生样本和桥接行为，补充豆包回归
  - 只读核对 macOS 最新完成记录，选型存在，14 条持久化事件均无模型字段。持久化事件经过桥接转换。另核对 2026-11-24 豆包 2.37.2 探测目录的 10 份原生 JSONL 共 78 条记录，无模型或强度字段。未取得本轮原始 stdout。
  - `native-doubao.mjs` 只向桥传会话 ID。相比之下，`native-claude.mjs` 读取原生 model。新增模拟成功轮次测试贯穿启动参数、runner 和 BridgeProtocol，确认没有虚构实测模型。
- [x] 1.2 复现运行锁写回，修复复制与合并并验证旧副本
  - 2026-12-14 Mac 验收前后文件清单显示已有运行锁的修改时间发生变化。旧实现把清单和副本扫描的并集逐项比较，未排除这个路径。未修改原项目中的锁。
  - 首轮定向测试在修复前 3 例失败，复现锁进入副本、作为新增文件写回、旧基线锁被删除。修复后增加原锁单侧刷新场景。项目配置、技能、其他目录同名文件仍可复制或合并。
- [x] 1.3 同步文档并运行关联测试、类型检查、隔离构建和静态检查
  - Node 24.24.0，`corepack pnpm test` 运行 isolated-workspace、isolated-merge-decisions、isolated-runtime、native-doubao、doubao-integration、native-doubao-stop 六个测试文件，140/140 通过。
  - `corepack pnpm build:preview` 通过。初次 typecheck 缺少生成的 remote 声明，复制该预览包的 `lib/typert.remote-client.d.ts` 到本工作树的 lib 后，`corepack pnpm typecheck` 通过。lint 为 0 错误、332 警告，与既有基线数量一致。
  - 已更新中英文 README、设计文档、豆包 CLI 与隔离工作区规格。`corepack pnpm format:check` 通过。归档前 `corepack pnpm spec validate --all --strict --no-interactive` 38/38 通过。

## 跟进

- 工作树 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-14-doubao-mimo`。测试临时目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-doubao-mimo`。本次仅离线验证，不调用真实模型或更新 Desktop。
