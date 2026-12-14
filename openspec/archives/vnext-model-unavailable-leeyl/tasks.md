## 1. 目录变化后的重新选型 〔后端｜3h〕

- [x] 1.1 核查 Windows 原生快照及 Mac 缓存，用真实派遣和子会话路径复现
  - 工作树 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-14-model-unavailable`，分支 `fix/model-unavailable`。测试与只读诊断目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-mu/`，以下日志均在此目录。
  - Windows 仅只读文件及原生元数据，无提示词。脚本和输出 `mu-*` 已保留。原 Worker 为国际版，原生运行时四档，Fast 为 `fast-model`，随后记录产品配置输入。两次同项目实机探针均为 30 项，Fast 为 `auto`，仍支持 Low。见 `mu-read.json`、`mu-timing.jsonl`、`mu-probe.jsonl`、`mu-trace.jsonl`。原安装版同缓存各 28 组均通过，两次新快照均拒绝保存的选择。两轮错误有终态，无当轮原始目录。未推断服务端变更原因。
  - Mac 原材料见 `2026-12-14-dsh-030rc1-cli-mac/round2/results.md` 第 24、32 行及截图。按实际卡片标签、强度、完整 ID、二次解析重放，基线与最终版结果一致，见 `mu-replay-59db6b60.json`、`mu-replay-final.json`。ZCode 8 份缓存 352 组、WorkBuddy CN 4 份 123 组均通过，国际版无 Mac 缓存。未取得 ZCode 失败时实时目录，不能确认当时路由是否消失。
  - 将最终测试放入本目录 `drift-baseline/` 的 `59db6b60` 源码副本，运行同依赖 Vitest。4 条新用例均失败、原有 2 条通过（`drift-baseline-red.log`）。原临时重试实现也未解决两种持续缺项（`drift-red.log`）。
- [x] 1.2 实现卡片重新询问、Worker 菜单更新与明确改选后续聊
  - 保留完整 ID 校验，移除缺项重试。真实 Host、WorkerRuntime 与 DSH 0.3.0-rc.1 子会话，模拟 CLI 目录、账号与进程。覆盖 ZCode 同名不同路由、取消、再次变化和 WorkBuddy 改选后续接原会话。关联 21 文件 835 通过、1 跳过、0 失败，清单见 `drift-related.log`。本工作树无可选 Harness 源码目录，跳过折叠投影测试。
- [x] 1.3 同步文档和规格，验证并记录边界
  - 中英文 README、设计及 worker-dispatch 规格已更新。Node 24 与 Corepack pnpm，`build:preview` 通过，复制隔离包生成的 Remote 声明到本工作树忽略目录 lib 后 `typecheck` 通过，`lint` 0 错误、332 存量警告。见 `drift-preview.log`、`drift-type.log`、`drift-lint.log`。
  - `format:check` 通过，`spec:check` 归档前 38/38、归档后 37/37，通过严格校验。见 `drift-format-check.log`、`drift-spec-before.log`、`drift-spec-final.log`。
  - 提示性 `typecheck:tests` 仍有 980 条诊断，同依赖基线 981 条。归一化绝对路径和行列号后无新增，减少子会话请求中的多余字段 1 条。见 `drift-59db-types.log`、`drift-types-tests.log`。

## 跟进

- 未在 Desktop 安装修复版、操作账号或发起真实模型调用。Windows 原生元数据仅用于诊断，修复后的实机续聊与 ZCode 故障当轮目录仍待核验。
