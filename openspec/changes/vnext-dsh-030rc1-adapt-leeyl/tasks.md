# Tasks

## 1. SDK 来源、差异与工具链 〔后端｜4h〕

- [x] 1.1 建立独立 worktree 与验收目录，固定两个官方 tag、npm 发布时间和本机 Desktop 版本。
  - 实施 worktree 为 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-13-dsh-030rc1-adapt`，分支 `dsh-030rc1-adapt`，基于 main `60bd28c8`。
  - 验收目录为 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-13-dsh-030rc1-adapt`（0700）。
  - `dsh-v0.3.0-rc.1` 为 `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87`，是 `dsh-v0.2.2-rc.5`（`9c2670d3…`）的后代。Desktop Info.plist 为 0.3.0-rc.1，自带 Node 24.22.3。
- [x] 1.2 逐包比较两版 npm 产物与官方升级指南，判定插件需适配项。
  - 报告 `sdk-compare/report.md`（SHA-256 `b6e55dc1…ebadc79`），80 个 tarball SHA-512 与 registry 一致；78 条升级指南判定为 11 P0、3 P1、16 回归、48 无需改动。主会话抽查 `prepareContinuable`、`rankByName`、`setExecutor`、`searchMode` 在新 tag 源码中均已移除，ui-slots 类型入口改为 `lib/types/client/index.d.ts`。
- [x] 1.3 准备 Node 24 工具链。
  - 用户批准后 Homebrew 安装 `node@24` 24.24.0（keg-only）。安装连带升级 simdjson，默认 node@22 一度无法启动，升级到 22.24.0 后恢复。

## 2. 插件源码与依赖升级 〔后端｜1.5d｜前置 1〕

- [x] 2.1 记录升级前 typecheck、lint 与全量 Vitest 基线。
  - 基线 HEAD `60bd28c8`。Node 22.24.0 与 Node 24.24.0 全量 Vitest 均为 374 文件通过、4 跳过；9,269 项通过、15 跳过、0 失败（369.22 秒 / 317.92 秒），隔离 HOME、`KIMI_CODE_NO_AUTO_UPDATE=1`、`--maxWorkers=2`。
  - 基线正式 typecheck 已因 worktree 缺生成的 `dsh-cliworker-now/remote` 声明报 Client 13 条错误；lint 0 error / 332 warning。
- [x] 2.2 DSH 开发依赖锁定 0.3.0-rc.1，同步 Cordis、React、workspace 发布期限例外与锁文件，核对非 DSH 包集合变化。
  - 提交 `a9ffffa0`。48 个 `@deepseek-ai/dsh*` 精确锁 0.3.0-rc.1（原 39 项升级，新增 `dsh-api-settings-controller`、`dsh-client-config`、`dsh-client-ui-layout`、`dsh-permission-presets` 等 9 项）。Cordis `~4.2.0`，React / DOM / test-renderer `^19.3.1`，类型 `~19.3`，Schemastery 3.20.0。
  - 锁文件 1,037 → 1,100 项，DSH 332 → 384，非 DSH 705 → 716；非 DSH 增删均可追溯到 SDK、Cordis、React、Schemastery、Zustand 链，记录在 `sdk-logs/lock-parents.log`。workspace 发布期限例外 391 项。`pnpm peers check` 无问题，冻结安装通过。
  - 插件 `engines.node` 暂保留 `>=22.19.0`，CI 仍为 Node 22，待集成时决定。
- [x] 2.3 迁移根工具注册表、执行管道、命令弹窗与模型目录导入。
  - `agent-name-tools`、`service-harness`、`native-harness-executor`、`harness-observed-tools`、`harness-conversation-stream`、`harness-native-commands`（改用 `TextSearchIndex`）、`native-cli-model-directory`。逐文件 SDK 证据在 `sdk-logs/file-evidence.log`。
- [x] 2.4 重新设计可续聊子 Agent 的绑定、回滚与 fork seed，冷会话写权限改走 SessionData 写租约。
  - 子 Agent：provider 声明 `continuable: true`，在 `agent/created` 生命周期内校验授权后绑定；失败回滚；Worker fork 用 `sessionData.create` 写入 seed 与 `inheritedEventCount`。旧 `prepareContinuable` 仅在无 SessionData 的旧接口保留。
  - 冷会话：`open(read)` 预检 → `open(write)` 复检 → `prepare(restore)` → flush/enter/announce → detach/close。
  - Codex 独立审查（gpt-6.3-astra high，只读，用已安装 SDK 复现）对 `a9ffffa0` 提出 6 条：P1 缺 0.3.0-rc.1 构建目标（并入任务 3）；P1 PTC 根下回执检查抛错并连带停止 Worker（主会话核对 `harness-observed-tools.ts:161-165` 属实）；P1 fork 准入失败残留只追加的 catalog 条目；P1 fork 名称未覆盖原生 `startLocal()` 在途预留，可出现同名兄弟；P2 `agent/created` 内绑定失败时普通与替换子 Agent 未归档；P2 PTC 嵌套调用下改名后 `send_message` 无法按新名解析。
  - 修复分两路并行：分支 `fix-030-ptc-receipts`（worktree `…/worktrees/2026-12-13-dsh-030rc1-fix-ptc`）修 PTC 两条；分支 `fix-030-child-lifecycle`（worktree `…/worktrees/2026-12-13-dsh-030rc1-fix-children`）修子 Agent 三条。审查未覆盖 `service-permissions.ts` 与 React 19 迁移，集成后再审一次。
- [ ] 2.5 React 19 类型与运行时迁移，修复 Typert 暂存，适配 `overlayPaths` 预检与 projections 停止状态。
  - 代码已在 `a9ffffa0`：30 处零参 `useRef`、7 处 `inert`、`root-recovery` 改 `ctx[Context.root]`、Typert 暂存排除 `dsh-exec-host/daemon.js`（独立声明检查在两版 Node 下生成 83 个方法）、`host-extension-guard` 按 profile → home → overlay 顺序。待四包与目标表落地后正式验证。
- [ ] 2.6 Node 22 与 Node 24 下 typecheck、lint 0 error、全量 Vitest 无新增失败。
  - 提交后：lint 0 error / 332 warning，与基线逐条相同；独立 tsc Host 0 / Client 13，与基线相同。正式 typecheck 与 11 个测试文件因缺 0.3.0-rc.1 目标表与 ui-chat 新随包资源受阻（任务 3）。另有若干模拟 CLI 用例在高负载全量运行中失败、单跑通过，需在集成后复测。

## 3. 随包四包与构建目标 〔前端｜1d｜前置 1〕

- [x] 3.1 在 0.3.0-rc.1 源码上迁移四包补丁，解决冲突并做语义审查，四包官方 typecheck、构建、包内测试与基线对照。
  - 按包三路并行（各用 gpt-6.3-astra high 与独立源码 worktree，目录 `…/2026-12-13-dsh-030rc1-adapt/patch-migration/`）：ui-subagent + ui-session 12 文件 16 处冲突，补丁 `e078d025…`；ui-conversation 15 文件 8 处，`200355b7…`；ui-chat 24 文件 2 处，`ff9dfad6…`。主会话逐份核对补丁与各 worktree 暂存区导出逐字节一致、只含本包文件，合并 51 文件后在干净 `bb6cdc38` 上 `git apply --index` 与空白检查通过。
  - 四包合并验证（Node 24.24.0、pnpm 11.28.5 冻结离线安装）：官方 typecheck 5/5、build:check 2/2、四包构建通过、未解析导入 0；包内 Vitest 137 文件 2,391/2,391（基线 2,248，新增 143），逐条对照无基线用例丢失。重新生成 `docs/subsystems/slots.i18n.yaml` 后最终补丁 52 文件，SHA-256 `91ef32314afe845adfb69f35ce297709568f457c7f881594913c3759677fd9e3`。ui-chat 运行状态图片与官方 npm 包逐字节一致。明细见 `patch-migration/out/COMBINED.md`。
- [ ] 3.2 新增 `host-extensions/dsh-0.3.0-rc.1/` 与 0.3.0-rc.1 构建目标，设为 `vendorDefault`，适配构建脚本与 `check-browser-primitives.mjs`，更新 `runtime-host/` 及 manifest。
  - 已在 worktree 套用 `plugin-side.final.diff`（12 文件，`0a660079…`）、`runtime-files.diff`（142 文件，`f9a8da90…`）与 `plugin-side.overlap.diff`（3 文件，`403cd740…`，`openWorkspace` 注入经模拟探针确认必要）。`host-extensions/dsh-0.3.0-rc.1/source.patch`、`runtime-host/source.patch` 与最终补丁 SHA 一致；`vendorDefault` 为 0.3.0-rc.1，manifest 上游为 `dsh-v0.3.0-rc.1` / `bb6cdc38`。`host-runtime-package.test.ts` 的上游身份期望改为 0.3.0-rc.1。
  - 原先因缺目标表失败的 8 个文件重跑（Node 24）：修正期望前 70/71，唯一失败为该测试写死的旧版本号。构建与正式 typecheck 待复核。

## 4. 构建与宿主验收 〔测试｜1d｜前置 2、3〕

- [ ] 4.1 `pnpm build:preview` 隔离构建，隔离 `DSH_HOME` 启动 0.3.0-rc.1 Web 宿主，核对四包唯一来源、主界面、CLI Worker 面板与设置。
- [ ] 4.2 Mac Desktop 0.3.0-rc.1 正式构建：派遣、续聊、停止、热开关、Worker 改名与原生子 Agent。
- [ ] 4.3 同步中英文 README、设计文档、原生会话宿主扩展协议文档与 `runtime-host/README.md` 的当前适配版本，更新 `package-distribution` 增量规格。

## 5. 收尾 〔后端｜2h｜前置 4〕

- [ ] 5.1 lint、格式检查、`pnpm spec:check`，记录未执行的真实账号、模型与 Windows 验证后归档。
