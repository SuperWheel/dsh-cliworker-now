# Tasks

## 1. 修复 TRAE CN 模型目录 〔后端｜2h〕

- [x] 1.1 只读核实本机 CLI 与目录
  - macOS，`traecli 0.215.0`，`--version`、`login status` 和 `models --json` 均退出 0。已登录，24 项中只有首项缺少 `config_name`。采集目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-traecn-catalog/`，worktree `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-14-traecn-catalog/`。
- [x] 1.2 用脱敏实采样本复现并修复目录解析
  - `172a1b99` 回放完整目录在 `traecn-accounts.ts:103` 抛出「TRAE CN 模型目录格式无效」，新增测试首轮 5 项复现。修复后回放逐项核对 23 个执行 ID、显示名、顺序与默认强度通过。仓库只保留前三项的脱敏标识字段。
- [x] 1.3 同步说明并验证关联测试、类型、构建和静态检查
  - 更新中英文 README、设计和 TRAE 协议。用修复后的 `discoverTraecnModels` 通过只读子进程适配器再查本机 CLI，两次命令均退出 0，23 项与第一次实采一致，见采集目录 `live-after.json`。
  - `corepack pnpm test tests/*traecn*.test.ts` 6 文件 109 项通过，`tests/windows-accounts.test.ts tests/cli-account-binding.test.ts` 2 文件 125 项通过。CRLF、BOM、ANSI、提示行、stderr 和含空格的 .exe 路径均为模拟。Windows 仅收到同报错反馈，未采集原始输出。未做 Desktop 派遣、真实模型或账号切换。
  - `corepack pnpm build:preview` 通过。新 worktree 首次类型检查缺少 remote 声明，运行 `node scripts/build.mjs --host-only` 后 `corepack pnpm typecheck` 通过。`corepack pnpm lint` 0 错误、332 警告，变更源码唯一循环依赖警告与基线一致。
  - `corepack pnpm format:check` 标出 `src/host/traecn-accounts.ts`、`doc/protocols/traecn-protocol.md` 和归档后更新的 `openspec/specs/traecn-cli/spec.md`，三者在 `172a1b99` 上已有 Prettier 差异，保留原有排版。
  - `corepack pnpm spec:check` 归档前 38/38，归档后 37/37 通过。
