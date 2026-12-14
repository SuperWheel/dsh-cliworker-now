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

## 2. 插件源码与依赖升级 〔后端｜12h｜前置 1〕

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
  - PTC 两条：提交 `6b995d01`（5 文件），回执不可直接调用时改为只读会话记录，不执行原工具或 `run_code`、不停止 Worker；嵌套调用按准入阶段的定义与执行上下文校验改名。回归测试修复前失败（`stop()` 被调用 1 次；新名 `send_message` 失败），修复后通过；相关 9 文件 Node 22/24 均 219 通过。合并为 `b4e3ad12`。
  - 子 Agent 三条：提交 `ad6c1e30`（`harness-conversation.ts` 与 `worker-fork-official.test.ts`），fork 改走 SDK `SubagentManager.startLocal()`／`startActivation`，名称预留、容量与 catalog 提交由 SDK 统一处理；同父 Worker seed 通过限定到该次调用与子 id 的临时 Cordis `internal/get` 扩展提供给 `AgentRegistry.create`；`session/created` 跟踪新物化子会话，准入前失败时归档普通与替换子 Agent，接收回执丢失时保留已接受绑定。修复前 8 项失败，修复后 `worker-fork-official` 13/13；四个指定文件 Node 22/24 均 76/76。合并为 `c577960f`。
  - 合并后在集成分支（含 0.3.0-rc.1 目标表）重跑 5 个相关文件：89 通过、1 跳过。
  - 残留风险：临时 Cordis 扩展依赖 SDK 当前 `agents.create` 调用方解析路径，SDK 改动后会拒绝启动 fork 而非静默出错；已存在的孤儿 catalog 条目因 SDK 只追加无法清理；持久化后端在 `session/created` 前异步取消的极早窗口与真实 Workspace 归档失败需宿主实测。
  - 集成分支复审（`cf4be2b7` 对 main，Codex gpt-6.3-astra high 只读）：临时 Cordis `internal/get` 扩展未见跨调用泄漏；四包来源、浏览器导出与差异空白检查通过。新发现 4 条 P1、5 条 P2，均附真实 SDK 复现：fork 继承历史截点中未消费的排队消息致重复执行、fork 初始化失败后 `dispose()` 永久等待、已确认初始化失败被当作回执丢失、flush 后 announce 前取消不归档（`harness-conversation.ts`）；PTC 根下 `routing.ts` 误注入「无子 Agent／无派遣入口」提示、`service-harness.ts` 工具桥丢失已授权工具与 `cliworker_*`；无关 `tools/change` 使进行中 PTC 改名失效（`agent-name-tools.ts`）；只读回执早于先行正文写入（`harness-conversation-stream.ts`）；冷会话权限 read 预检与写租约之间的恢复写入（`service-permissions.ts`）。按文件分四路并行修复：`fix2-030-fork`、`fix2-030-ptc-scope`、`fix2-030-ptc-receipt`、`fix2-030-cold-perm`（worktree `…/test/worktrees/2026-12-14-dsh-030rc1-*`，基于 `81193df5`）。React 19、`TextSearchIndex`、`openWorkspace` 注入与构建脚本未单独给出结论。
  - 客户端与构建脚本补充复审（`5ce51ba0`）：React 19 迁移、StrictMode 下订阅关闭、`ctx[Context.root]` 原地重挂（真实 Cordis 探测）、`TextSearchIndex` 排序、`openWorkspace` 注入、样式选择器、主题 token、HTML 处理与导入边界均无问题；运行时资源 256 文件校验通过、246 个继承资源与 SDK 逐字节一致。新发现 P2（隔离构建时 `@deepseek-ai/dsh-util-text-search` 未从所选依赖图解析、被当外部依赖）与 P3（原语检查器漏认 `module["exports"]` 等价重绑定），分支 `fix2-030-build-scripts`（基于 `5ce51ba0`）修复。
  - 冷会话权限：提交 `75cb9426`（合并 `0fedc70f`）。SDK `open(write)` 无关闭自动恢复的选项（`dsh-session-data/data.ts:353-358`），改为经公开 `sessionPersistence.open(id,'write')` 取排他租约，在租约内校验原始事件、会话身份、继承边界与投影后再 `prepare(restore)`，两条权限事件一次批量发布，失败按归属回滚 Worker 设置，所有出口释放 Session 与租约。真实 JSONL 后端回归修复前事件 1→2（多出 `turn/end: interrupted`），修复后拒绝时事件不变；SQLite 后端同样通过。权限相关 9 文件 Node 24/22 均 216 通过；合并后集成分支 5 个权限文件 82 通过。残留：Worker 文件与事件日志跨存储无法原子提交，发布后 flush 失败时返回失败并保留 Worker 选择。
  - Node 版本（2026-12-14 用户决定改为 Node 24）：提交 `3a702e11`，`engines.node` 改为 `^24.22.3 || >=26.13.1`，Linux/Windows CI 改 Node 24，Windows 远程测试守卫 `nodeSupported` 同步并补边界测试，README 与使用、功能、设计、发布模板文档同步；`windows-remote`、`build-dependencies` 测试 46 通过。Windows 测试机原生 Node 需 24.22.3+ 才能运行远程测试；12-14 只读核对该机为 `v24.15.0`（`C:\Program Files\nodejs`），远程测试守卫会拒绝，待升级。Desktop 自带 Node，不受影响。
  - Worker fork 四条：提交 `e2874c53`（合并 `5522904a`）。新子会话首次投递前 `inbox.clear()` 并持久化，避免继承截点里的排队消息重放；初始化消息未被消费时响应调用方取消与桥接关闭、主动结束并等待对应 activation；已确认初始化失败经 `child.initializationError` 暴露、保留绑定与 catalog，引导成功后回执丢失不标记失败；准入失败时经 `sessionPersistence.stat()` 核验子 ID、父会话、来源与种子标记后归档（异父记录不归档）。真实 SDK 回归修复前 6 项失败，修复后 8 项新增全过；9 个关联文件 Node 24/22 均 208 通过、1 跳过。外层接入由主会话补提交 `252d4e20`：`forkWorkerConversation` 在 commit 后读取 `initializationError`，在回滚路径之外抛出带 cause 的错误，Worker 与 catalog 保留、不调用 `rollback`／`remove`；fork 相关 7 文件 163 通过、1 跳过。
  - PTC 改名与回执顺序：提交 `0be4dad1`（合并 `5aa7fc49`）。改名准入改为按调用者用独立作用域 `NativeToolRegistry` 实时核验本次调用的原工具定义，无关注册不再失效，绑定撤销或替换时仍拒绝；只读回执先提交已 yield 正文，再按块索引投影工具记录与后续内容，不向 AgentLoop 提交可执行调用。修复前别名 1 例、顺序 2 例失败；修复后 12 文件 Node 24/22 均 375 通过。
  - PTC 作用域：提交 `f1bf0578`（合并 `974ed981`）。`routing.ts` 按当前 Agent 实时注册定义判断 `subagent`／`cliworker_start` 可见性；工具桥经公开 `createScope()`、`setRoot()`、`ToolEntries.get()`、`resolveAll()` 取作用域内定义，执行走 `ToolExecutionPipeline`／`executeToolBatch()`，保留策略、审批与撤销检查，不放行 `run_code`。真实 `PtcToolRegistry` 回归修复前失败（错误派遣提示、空工具目录、已授权工具不执行），修复后 16 文件 Node 24/22 均 554 通过、1 跳过。残留：SDK 未公开当前 PTC 根实例，依赖 rc.1 的注册表包含与卸载保留约定。
  - 三路合并后集成分支 routing、工具桥、改名、fork 相关文件重跑均通过（153／125／163 项）。各修复 worktree 与分支已删除。
- [x] 2.5 React 19 类型与运行时迁移，修复 Typert 暂存，适配 `overlayPaths` 预检与 projections 停止状态。
  - 代码已在 `a9ffffa0`：30 处零参 `useRef`、7 处 `inert`、`root-recovery` 改 `ctx[Context.root]`、Typert 暂存排除 `dsh-exec-host/daemon.js`（独立声明检查在两版 Node 下生成 83 个方法）、`host-extension-guard` 按 profile → home → overlay 顺序。待四包与目标表落地后正式验证。
- [x] 2.6 Node 22 与 Node 24 下 typecheck、lint 0 error、全量 Vitest 无新增失败。
  - 提交后：lint 0 error / 332 warning，与基线逐条相同；独立 tsc Host 0 / Client 13，与基线相同。正式 typecheck 与 11 个测试文件因缺 0.3.0-rc.1 目标表与 ui-chat 新随包资源受阻（任务 3）。另有若干模拟 CLI 用例在高负载全量运行中失败、单跑通过，需在集成后复测。
  - 收尾（main `b49e14f0`，含全部修复）：Node 24 全量 Vitest 377 文件通过、4 跳过，9,353 通过、17 跳过、0 失败（`sdk-logs/vitest-main-final-node24.log`）；正式 `typecheck` 通过；lint 0 error / 332 warning，与基线相同。Node 22 全量在集成分支 `cf4be2b7` 已通过；2026-12-14 用户决定插件 `engines.node` 改为 Node 24，此后不再在 Node 22 下回归。

## 3. 随包四包与构建目标 〔前端｜8h｜前置 1〕

- [x] 3.1 在 0.3.0-rc.1 源码上迁移四包补丁，解决冲突并做语义审查，四包官方 typecheck、构建、包内测试与基线对照。
  - 按包三路并行（各用 gpt-6.3-astra high 与独立源码 worktree，目录 `…/2026-12-13-dsh-030rc1-adapt/patch-migration/`）：ui-subagent + ui-session 12 文件 16 处冲突，补丁 `e078d025…`；ui-conversation 15 文件 8 处，`200355b7…`；ui-chat 24 文件 2 处，`ff9dfad6…`。主会话逐份核对补丁与各 worktree 暂存区导出逐字节一致、只含本包文件，合并 51 文件后在干净 `bb6cdc38` 上 `git apply --index` 与空白检查通过。
  - 四包合并验证（Node 24.24.0、pnpm 11.28.5 冻结离线安装）：官方 typecheck 5/5、build:check 2/2、四包构建通过、未解析导入 0；包内 Vitest 137 文件 2,391/2,391（基线 2,248，新增 143），逐条对照无基线用例丢失。重新生成 `docs/subsystems/slots.i18n.yaml` 后最终补丁 52 文件，SHA-256 `91ef32314afe845adfb69f35ce297709568f457c7f881594913c3759677fd9e3`。ui-chat 运行状态图片与官方 npm 包逐字节一致。明细见 `patch-migration/out/COMBINED.md`。
- [x] 3.2 新增 `host-extensions/dsh-0.3.0-rc.1/` 与 0.3.0-rc.1 构建目标，设为 `vendorDefault`，适配构建脚本与 `check-browser-primitives.mjs`，更新 `runtime-host/` 及 manifest。
  - 已在 worktree 套用 `plugin-side.final.diff`（12 文件，`0a660079…`）、`runtime-files.diff`（142 文件，`f9a8da90…`）与 `plugin-side.overlap.diff`（3 文件，`403cd740…`，`openWorkspace` 注入经模拟探针确认必要）。`host-extensions/dsh-0.3.0-rc.1/source.patch`、`runtime-host/source.patch` 与最终补丁 SHA 一致；`vendorDefault` 为 0.3.0-rc.1，manifest 上游为 `dsh-v0.3.0-rc.1` / `bb6cdc38`。`host-runtime-package.test.ts` 的上游身份期望改为 0.3.0-rc.1。
  - 原先因缺目标表失败的 8 个文件重跑（Node 24）：修正期望前 70/71，唯一失败为该测试写死的旧版本号。构建与正式 typecheck 待复核。
  - 复核：构建脚本修复 `adc6ed61` 并入后正式构建、预览构建与 typecheck 通过，构建相关 13 文件 130 通过；Desktop 0.3.0-rc.1 实机加载的即该构建（见 4.2）。

## 4. 构建与宿主验收 〔测试｜8h｜前置 2,3〕

- [x] 4.1 `pnpm build:preview` 隔离构建，隔离 `DSH_HOME` 启动 0.3.0-rc.1 Web 宿主，核对四包唯一来源、主界面、CLI Worker 面板与设置。
  - 第一轮（集成提交 `1024ee66`，修复分支合并前）：Node 24 下 `build:preview`、`build`、正式 `typecheck` 均退出 0（`Host/Client typecheck passed against DSH 0.3.0-rc.1`），lint 0 error / 332 warning 与基线相同。预览包 `dsh-cliworker-now-0.9.5.tgz` SHA-256 `fca56335…53ab7`。验收目录 `web-isolated/`（临时 `HOME`、`DSH_HOME` 均 0700），Desktop 自带 `dsh --version` 0.3.0-rc.1，`plugin --profile web add --save-exact` 退出 0；`--profile web --no-open --host 127.0.0.1 --port 0` 启动，Host 日志仅地址行与 Electron codesign 提示，无插件报错。
  - 内置浏览器：主界面、右侧栏 CLI Worker 入口与面板（空态）、「CLI Worker 设置」与 CLI 连接列表可渲染，控制台无错误。已装 `cordis.patch.yml` 停用官方四包并以 `./runtime-host/dsh-client-ui-*/lib/index.js` 插入；页面合包含 ui-conversation 补丁词条 `context.availability.awaiting-data` 与 ui-chat 补丁词条 `chat.external.*`（77 处）。
  - 发现回归：设置弹窗只有 380px 宽，内容栏被挤成一字一行。官方 Modal `.dialog{width:min(380px,100%)}` 两版相同；0.3.0 动态加载客户端包后官方样式表（styleSheets[30]）晚于插件样式（[2]），同优先级规则覆盖插件 `.cwn-settings-dialog` 宽度。分支 `fix-030-style-order`（worktree `…/2026-12-13-dsh-030rc1-fix-style`）系统排查修复。
  - 样式修复：提交 `33df856e`（合并 `90c3a454`），排查出 13 条受加载顺序影响的插件覆盖（设置、账号、改名、旧历史弹窗宽度与正文间距，输入框高度，设置选择菜单与模型弹层尺寸，密钥显示按钮，「已删除」按下态），改为重复类或加插件祖先限定提高优先级，未新增 `!important`、未改数值。jsdom 级联测试在旧代码「官方后加载」顺序下 18 处断言失败、修复后两种顺序均通过，但 jsdom 不是插件依赖、常规运行会跳过；主会话补一组始终运行的优先级守卫（`cf4be2b7`），临时把设置弹窗改回单类时守卫失败、恢复后通过。
  - 同提交修复 `scripts/windows-remote-common.mjs` 白名单：0.3.0 四包新增 `locale/*.json`（4 包 × 8 语言 = 32 文件）被拒，导致 `windows-remote.test.ts` 4 项失败；修复后该文件通过。
  - 三个修复分支合并后删除 worktree 与本地分支；各分支 worktree 内未提交的 `.test-data/` 运行日志随之删除，其结论保留在本清单。
  - 宿主会话目录引用了用户已有的 `~/Documents/deepseek-harness/default-workspace`（2026-10 创建，最后修改 10-22，本次未写入），会话仅存于隔离 `DSH_HOME`。后续轮次显式指定测试工作区。宿主已 TERM 退出。
  - 集成分支 `cf4be2b7` 全量 Vitest：Node 24 与 Node 22 均为 376 文件通过、4 跳过；9,296 通过、17 跳过、0 失败（日志 `sdk-logs/vitest-integrated-node{24,22}.log`）。
  - 第二轮（`81193df5`，Node 24 `build:preview`）：预览包 SHA-256 `be86e9e4…daece`，全新隔离 `HOME`/`DSH_HOME`（`web-isolated-2/`）`plugin --profile web add` 退出 0。内置浏览器 1280×800：CLI Worker 面板正常，设置弹窗实测 800×700（第一轮 380px），Codex 连接页两栏正常；620×760 窄窗口两栏布局与 CLI 列表正常；控制台无错误。宿主日志无错误，TERM 退出。
  - 隔离 `HOME` 下宿主仍把默认工作区解析为 `~/Documents/deepseek-harness/default-workspace`（未经 `HOME` 环境变量），该目录修改时间仍为 10-22，本轮未写入。
- [x] 4.2 Mac Desktop 0.3.0-rc.1 正式构建：派遣、续聊、停止、热开关、Worker 改名与原生子 Agent。
  - 2026-12-14：构建脚本修复 `adc6ed61` 合并后（`3171883d`），集成分支 Node 24 全量 Vitest 376 文件通过、4 跳过，9,326 通过、17 跳过、0 失败；正式构建、typecheck 通过，lint 0 error / 332 warning，构建相关 13 文件 130 通过。适配分支本地 `--no-ff` 并入 main（`054529a2`，未推送），main 上 Node 24 冻结安装与正式构建通过，Desktop profile 链接即主仓库目录；适配 worktree 与各修复分支已删除。确认无活动 Worker 后退出并从命令行重启 Desktop 0.3.0-rc.1，内置浏览器连 Host Web UI。
  - 工作区「CLI Worker Demo」（仓库内 `.test-data/CLI Worker Demo`）。主 Agent DeepSeek-V4.1-Flash 派遣 Pi（沿用已存 `magpie/workbuddy/deepseek-v4.1-flash`，主页面提问卡片确认），规划模式只读：Worker `pi-1` 完成，`worker.json` 状态 `completed`；列出 17 文件、7 目录与实际一致，00:20 后工作区无文件变化。
  - 续聊：Worker 窗口发送「.txt 有几个」，Worker 回答 11（模型数错，实际 12，主 Agent 收到后台通知后复核纠正），收发与通知链路正常。
  - 停止：Worker 窗口发送逐个读取 .txt 的长任务，运行中点停止：状态 `interrupted`、原因 `user`，事件末尾「已停止」，无 Pi 进程残留，主 Agent 收到 `stoppedBy: user` 且未自行续派，工作区无变化。
  - 改名：操作菜单「修改智能体名称」弹窗 420px（样式修复生效），改为 `pi-acc`；记录 `agentName: pi-acc`、`nameAliases: [pi-1]`，卡片与页头显示新名。主 Agent 按新名续派「.docx 有几个」，回答 2 与实际一致。
  - 热开关：插件页停用再启用 `dsh-cliworker-now`，未白屏、未要求重启，面板与卡片恢复；启用切换时控制台出现 2 条 `SlotAssemblyError: scope 'session-maybe' rendered without an installed adapter`，之后界面可用，待查是否与随包四包替换顺序有关。
  - 发现回归（阻塞）：Worker 窗口正文不显示已提交消息。打开已完成 Worker 时 `.YwsC4a_scrollBody` 无子节点；续聊时仅流式「深度思考中」可见，刚发送的用户消息不出现，轮次结束后又全空；控制台无错误。Host 子会话存储完整（27 条事件，含 user/assistant/tool 消息）。已开分支 `fix3-030-worker-transcript`（worktree `…/test/worktrees/2026-12-14-dsh-030rc1-worker-transcript`）查根因。原生 DSH 子 Agent 窗口待修复后一并验证。
  - 2026-12-14 子会话正文回归（`test/worktrees/2026-12-14-dsh-030rc1-worker-transcript`）。rc.5 的 `ui-conversation/src/client/conversation/assembly.ts:71–74` 直接读取并订阅事件窗口。0.3.0-rc.1 的同文件 164–195、403–408 要求同一代会话至少一个引用保留 `conversation`，官方侧栏 `ui-subagent/src/client/sidebar-chat/index.tsx:125` 和主视图 `ui-workspace/src/client/navigation.ts:574` 都已声明。插件的 HarnessConversation 和 DshConversation 各自补上 `facets: { conversation: true }`，沿用原引用的释放路径。只处理审批的引用不组装正文，四包补丁未改。
  - 模拟回归 `tests/worker-transcript.test.tsx` 使用 SDK 事件窗口、引用计数、随包 Conversation 和 Chat 的真实组装逻辑及简化 React 文本渲染。基线 `054529a2` 两例均失败，两个窗口的历史、续聊输入和结束后三阶段均为空，修复后依次为 2、3、4 条，卸载计数归零。Node 24.24.0、Vitest `--maxWorkers=2` 相关客户端及 runtime-host 21 文件 356/356。四包副本在 `bb6cdc38` 上应用仓库最终补丁 `91ef3231…` 后，137 文件 2,391/2,391。
  - 隔离目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-13-dsh-030rc1-adapt/` 下 `home-fix3-transcript` 为 HOME，`home-fix3-transcript/dsh-web` 为 DSH_HOME。源码副本、预览包、`test-patched.log`、DOM 记录和截图在 `patch-migration/2026-12-14-fix3-transcript/`。用 Desktop 自带 dsh 启动隔离 Web，Chrome 仅在内存中模拟面板选中、子会话事件和打开状态，关闭该子会话的真实连接，保留原生 SessionProvider、侧栏槽位及 Chat 渲染。对照组在内存中移除两处 facet，`{pi,dsh}-before.json` 均为 0/0/0，运行中仍见状态行。修复组 `{pi,dsh}-after.json` 均为 2/3/4，截图后缀为 `open/running/done.png`。宿主和浏览器已退出。未调用模型、真实 CLI 或验证 Desktop profile，4.2 仍待实机验收。
  - `corepack pnpm build:preview`、`build`、`typecheck` 通过，lint 0 error、332 warning。`format:check` 报两个客户端文件的存量格式问题，基线原文单独检查也失败，本次改动行不在 Prettier 差异内。提示性 `typecheck:tests` 的 981 条错误与基线完整输出逐字节一致。
  - 正文修复 `f1bee63a` 并入 main（`259bdd30`），main 正式构建通过，`worker-transcript`、`dsh-subagents-client`、客户端注册与样式顺序 4 文件 33 通过、2 跳过。Desktop 第二轮（命令行重启）：`pi-acc` 的 CLI Worker 窗口从顶部到底部显示全部历史（首轮折叠为「收到任务消息」、三次续聊及回答）；Worker 窗口续聊「只回复 OK」，发送后 2 秒内用户消息出现，轮次结束后用户消息与回答「OK」均保留。主 Agent 派 DSH 原生子 Agent `agent-1` 只读统计 .png（答 2，与实际一致），CLI Worker 面板「DeepSeek Harness」组卡片打开后，原生子 Agent 窗口完整显示任务消息、回答与证据。正常启动后控制台无错误。
  - 停用时报错可稳定复现：插件页停用 `dsh-cliworker-now` 时出现 2 条 `SlotAssemblyError: scope 'session-maybe' rendered without an installed adapter`，启用时无；界面可用。分支 `fix3-030-disable-slot`（worktree `…/test/worktrees/2026-12-14-dsh-030rc1-disable-slot`）查根因。
  - 停用修复（4.4，`6b452b47`）并入 main（`b49e14f0`），main 正式构建、typecheck 通过，`root-recovery`、`worker-transcript`、客户端注册 3 文件 52 通过。Desktop 第三轮（命令行重启）：页面挂 `error` 监听按阶段计数，连续两轮停用 0 次 `session-maybe` 异常（修复前每次停用 2 次）；每次启用 1 次，之后页面根节点恢复、插件页可用。启用时插件客户端尚未加载，官方四包先卸载，插件无法提前协调，由既有原地重挂恢复（与 4.4 隔离 Web 结论一致），记为已知限制。五次切换后会话页右侧栏 CLI Worker 面板显示「DeepSeek Harness」与 Pi 两组卡片，`pi-acc` 窗口正文完整（含「只回复 OK」轮次）。测试后 Desktop 以 `open -a` 正常重启。
- [x] 4.3 同步中英文 README、设计文档、原生会话宿主扩展协议文档与 `runtime-host/README.md` 的当前适配版本，更新 `package-distribution` 增量规格。
  - 2026-12-14 在 `test/worktrees/2026-12-14-dsh-030rc1-docs`（基于 `81193df5`）核对 SDK、默认 vendor 目标、四包版本、manifest、官方 tag 与提交、两份补丁的 SHA-256。中英文 README、设计与协议已同步，`runtime-host/README.md` 已为 0.3.0-rc.1，仅读取。历史段落保留。
  - [增量规格](specs/package-distribution/spec.md)保留 12 个场景，更新当前版本，新增四包唯一来源、样式顺序、Desktop 调用与续聊、停止共 4 个场景。对照源码与既有规格，工具回执与改名路由、停止终态、分支失败清理、父会话归属和权限档位规则不变，SDK 准入和冷会话写租约只改变实现。Desktop 实测仍由 4.2 跟进。
  - Node 24.24.0、pnpm 11.25.0 下，`corepack pnpm spec status --change v0.9.6-dsh-030rc1-adapt-leeyl` 显示 4/4，`corepack pnpm spec:check` 严格校验 37/37 通过。按 pmspec 格式将工时从工作日换算为小时（8h/日），前置编号用英文逗号分隔。`corepack pnpm lint` 0 error、332 warning，`corepack pnpm format:check` 相对 main 的 54 个存量失败文件与修改前完全一致。

- [x] 4.4 修复热停用时官方应用根在会话适配器缺失期间渲染的问题，验证模拟回归、构建及隔离 Web 热开关。
  - 2026-12-14 复核 4.2 的方向记录。用户复测 Mac Desktop 为停用时报两次、启用无异常。此处仅测隔离 Web，基线 `259bdd30` 在停用及启用时各捕获到同文案的未处理错误，停用后约 1 秒原地恢复。
  - 官方 `bb6cdc38`，以下路径相对 `packages/client/`。会话包 `ui-session/src/client/index.ts:633`（应用既有补丁后 696）安装 session 适配器。`ui-renderer/src/client/registry.ts:356–370,586,614–618` 将 session-maybe 映射到同一适配器，移除时发布变更。整页 `ui-renderer/src/client/scoped-slots.tsx:1705–1712` 的 ScopeProvider 在 RootOutlet 之外，`bindings.tsx:195–199` 订阅并在缺失时抛错。rc.5 同样见 `modules/src/client/entries.ts:216–234`、`ui-renderer/src/client/scoped-slots.tsx:1583`、`bindings.tsx:198`。
  - `modules/src/client/entries.ts:287–311,337` 按 managed 顺序移除旧条目，等待卸载后才导入新条目。隔离 Web 经热启用再停用时，第一份清单不含四包和插件，先移除 session 并释放适配器，再移除 conversation、subagent、chat 和插件。下一份清单恢复官方 session、conversation、chat、subagent。实测顺序不代表冷启动时 managed 的固定顺序。见 `final-results.json:98–110`。
  - 依据 `web/src/mount.ts:19–23` 与 Cordis 4.2 `src/fiber.ts:734–767`，在插件客户端销毁时让唯一宿主挂载提前卸载，等待同步结束且 uiSession 恢复后重挂，见 `doc/design.md`。本次没有改四包或 SDK。模拟测试 `tests/root-recovery.test.ts` 使用真实 Cordis，模拟页面和模块清单。先在旧代码观察到失败，最终两个用例（直接替换、两份清单）回放基线 2/2 失败，修复后 Node 24.24.0、Vitest `--maxWorkers=2` 六文件 109/109 通过，含等待超时、关闭及失败兜底。
  - 工作树 `test/worktrees/2026-12-14-dsh-030rc1-disable-slot`。隔离 HOME 为 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-13-dsh-030rc1-adapt/home-fix3-disable-slot`，DSH_HOME 分别为其下的 `.dsh`（基线）、`web-after`、`web-second` 与 `web-final`。最终预览包安装后 client.js 与构建输出 SHA-256 同为 `ced10401…ea03b`。本机 dsh 0.3.0-rc.1 Web、无头 Chrome 的插件开关、控制台、pageerror、DOM 和调试断点见 HOME 下 `final-results.json`。冷启动无异常，停用两次均无异常且开关为关，根节点约 285、92 毫秒后恢复，释放适配器时根节点已为空。热启用仍有一次 session-maybe 异常后恢复，释放时旧根仍有内容，插件客户端随后才创建。浏览器与各隔离宿主均已退出。未操作 Desktop、真实账号、模型或 Windows，4.2 仍待实机验收。
  - `corepack pnpm build:preview`、`build`、`typecheck` 通过，lint 0 error / 332 warning，`format:check` 通过，`spec:check` 严格校验 37/37。

- [x] 4.5 Mac 与 Windows Desktop 0.3.0-rc.1 全部 CLI 真实派遣，Windows 续聊、停止、改名与热开关。
  - 2026-12-14 用户要求「其他的 cli 也都测一下」，范围扩大到全部 18 个 CLI（不限于自上次真实验收以来有改动的）。只用便宜或免费模型；CLI 授权卡片经用户授权逐张阅读后放行（仅列目录、读文件、写 `rc030*/<cli>.txt`）。
  - Mac（main `172a1b99`，工作区 `.test-data/CLI Worker Demo`，目标 `rc030/<cli>.txt`，逐字节核对）：Pi、Codex（gpt-6-luna low）、MiMo（mimo-v2.6-flash）、OMP、CodeBuddy（hy4free）、豆包（seed-lite-7b low）第一轮通过；第二轮 Antigravity（Gemini 4 Neon Low）、ZCode（deepseek-v4.1-flash Low）、Hermes（solar-mini-4-5:free Low）、OpenCode（hy4flash-free）、WorkBuddy CN（hy4flash-free）通过，工作区快照对比无目标外改动。证据 `cliworker-now-test/test/2026-12-14-dsh-030rc1-cli-mac/`（含 `round2/results.md` 与截图）。
  - Windows（192.168.1.148，插件包 `dsh-cliworker-now-0.9.5.tgz` 由 `172a1b99` 打包，SHA-256 `537eced3…1618`，安装后 1454/1454 文件一致）：Antigravity、Codex、Claude Code、MiMo、OpenCode、Pi、ZCode、OMP、WorkBuddy CN、CodeBuddy、豆包、WorkBuddy（国际版）12 个通过，SSH 逐个读取内容精确、worker.json 均 completed。OMP 首次 bash 授权卡排在主 Agent 提问卡之后、到 30 分钟总时长停止，主 Agent 改用写入工具重派后通过。装包前 profile 已不含本插件（此前被停用），插件页启用后正常。证据 `cliworker-now-test/test/2026-12-14-dsh-030rc1-windows/results.md`。
  - Windows 续聊：豆包窗口回答正确（12）；WorkBuddy（国际版）窗口两次续聊（20:35、20:49）均立即失败「模型或思考强度已不可用，请重新选择」，同一 fast-model · low 派遣正常、缓存目录含该档位——可稳定复现的插件缺陷，修复见 4.6。
  - Windows 停止：CodeBuddy 运行中停止 → interrupted、stoppedBy user，无进程残留，文件不变，主 Agent 不续派；豆包按既定规则记「停止未经豆包确认」（Windows SIGINT 等同终止），无 doubao.exe 残留，主 Agent 未自动重试。
  - Windows 改名：弹窗 420×260，codebuddy-1 → cb-acc，`nameAliases: [codebuddy-1]`，主 Agent 按新名续派回答正确。热开关：停用 0 次错误、无白屏；启用 1 次 `session-maybe` 错误（已知限制）；面板与 cb-acc 窗口历史完整。
  - 账号阻塞（未登录或需续期，未代为登录）：Claude Code（Mac）、Kimi（两端需 /usage 续期）、Grok（两端无法确认账号）、Hermes（Windows 登录失效）、Qoder 与 Qoder CN（两端原生账号未认证）。TRAE CN 两端「模型目录格式无效」，修复见 4.6，待复测。
  - 2026-12-14 用户决定账号阻塞的 CLI 本版先不测：Kimi、Grok、Qoder、Qoder CN 两端，Hermes（Windows）、Claude Code（Mac）在 DSH 0.3.0-rc.1 上未做真实派遣，记为未验证，不阻塞 v0.9.6 发布。
- [x] 4.6 修复真实验收发现的问题并复测。
  - TRAE CN：traecli 0.215.0 `models --json` 首条 `Kuka-T` 缺 `config_name`，旧解析整表拒绝。修复跳过缺执行 ID 的条目（不猜 ID），Mac 实机目录 23 个模型；`dcf7aa1d` 并入 main（`41e31e95`），归档 `v0.9.6-traecn-catalog-leeyl`。Windows 原始输出未采集。
  - MiMo：隔离副本合并把 `.mimocode/.cron-lock` 写回项目；修复在复制、合并扫描与旧清单中排除该锁，`7af837c2` 并入 main（`59db6b60`），归档 `v0.9.6-doubao-mimo-writeback-leeyl`。豆包 worker.json 无 `observedModel` 属 CLI 原生流不回报，规格与 README 已注明。
  - main `59db6b60` Node 24 全量 Vitest：377 文件通过、1 失败、4 跳过；9,373 通过、1 失败、17 跳过。失败为 `cli-management-download.test.ts`「持续有真实字节仍受两小时总预算约束」（假定时器，与本次改动无关），单独重跑 3 次均 18/18 通过。日志 `sdk-logs/vitest-main-59db6b60-node24.log`。
  - 「模型或思考强度已不可用」：Windows WorkBuddy（国际版）续聊两次稳定复现。只读 ACP 探测证实 CLI 原生目录在派遣后由 4 个模型变为 30 个，Fast 的 ID 由 `fast-model` 改为 `auto`，Worker 保存的旧 ID 被严格校验拒绝（证据 `cliworker-now-test/test/2026-12-14-mu/`）。首版「重读一次目录」方案因根因不成立而撤回。修复：派遣卡片所选项从最新目录消失时按新目录再问一次；Worker 续聊返回 `MODEL_UNSUPPORTED` 并刷新输入框模型菜单，用户改选后在原会话重发；不自动换模型、不降强度。`c114f67d` 并入 main（`e942d1d7`），归档 `v0.9.6-model-unavailable-leeyl`。Mac ZCode 那一次的上游原因未能证实（当时目录未留存，回放当日缓存 352 种组合 0 拒绝）。
  - main `e942d1d7`：`pnpm build`、`typecheck` 通过，lint 0 error / 332 warning，`format:check` 无改动文件，`spec:check` 37/37；Node 24 全量 Vitest 378 文件通过、4 跳过，9,378 通过、17 跳过、0 失败（`sdk-logs/vitest-main-e942d1d7-node24.log`）。
  - 复测（e942d1d7）。Mac（Desktop 重启加载新构建，证据 `…-cli-mac/round3/`）：TRAE CN 目录 23 个模型，Doubao-Seed-2.1-Turbo 写 `rc030/traecn.txt` 通过；ZCode 选 `new-provider/workbuddy/hy4flash-free` · 默认写 `rc030/zcode-free.txt` 通过；两者 worker.json completed、observedModel 与所选一致，工作区仅新增这两个文件。
  - Windows（`pnpm pack` 包 SHA-256 `b48995b3…e011`，安装后 1457/1457 文件一致，远端目录 `cliworker-now-remote\dsh030rc1-20261214-e942`；Desktop 经「应用→退出」菜单 UIA 正常退出后重开，Web 端口改为 10370）：WorkBuddy（国际版）旧 Worker 续聊显示「当前 CLI 已不再提供原模型或思考强度。本轮未启动，原会话已保留……」（MODEL_UNSUPPORTED），输入框模型菜单列出新目录，改选 Fast 后在原会话（sessionId 不变）重发，回答 12 正确，preference 更新为 `auto` · default。TRAE CN 沿用 Seed-Code，一次「Editing files」授权后写 `rc030w/traecn.txt`（内容精确），工作区无其他变化。
  - 未实测：派遣卡片「模型目录已变化」再问一次（真实使用中未出现目录漂移，仅模拟回归覆盖）；Windows TRAE CN 原始目录输出未采集。

## 5. 收尾 〔后端｜2h｜前置 4〕

- [x] 5.1 版本号改为 0.9.6（用户 2026-12-14 确认）：package.json、README 备用安装包链接与 5 处协议客户端版本；本变更与同版三个归档由 `vnext-` 改名 `v0.9.6-`。
  - 提交 `12c900d6`（chore(release): 0.9.6）；`pnpm spec change rename` 完成本变更改名，三个同版归档以 `git mv` 改名并在 `.openspec.yaml` 记录 `previous_names`。
- [x] 5.2 发布验收：Mac typecheck、全量 Vitest、`spec:check`、`git diff --check origin/main...HEAD`、lint、格式检查；Windows 远程隔离检查；正式构建、公开包与内容扫描、官方 dsh 隔离 profile 安装；Mac 与 Windows Desktop 原生安装器装入发布包后的只读核对。
  - 首轮（`12c900d6`）：全量 Vitest 1 例失败（下载两小时预算测试）并有 1 个未处理拒绝（Pi 清理时目录已删）；`git diff --check` 报两份随包 `source.patch` 的空白上下文行（统一 diff 格式所需、字节受 SHA-256 约束），`4a75a982` 在 `.gitattributes` 对其关闭空白检查。两个偶发问题交 gpt-6.3-astra high 在 `…/worktrees/2026-12-14-release-flakes` 复现修复：下载测试为假时钟随真实写盘轮询漂移（仅测试）；Pi/OMP 测试未等待清理，产品侧 `sealPrivateTree` 遇并发消失的条目抛 ENOENT（改为跳过该条、继续封存其余），修复后 7 个相关测试各 30 轮、全量 3 轮均 0 失败，归档 `v0.9.6-release-flakes-leeyl`，并入 main（`74449568`）。证据 `cliworker-now-test/test/2026-12-14-release-flakes/`。
  - Windows 测试机原生 Node 24.15.0 低于要求，用户批准后以官方 MSI 升级到 24.24.0（SHA-256 与 nodejs.org SHASUMS256 一致，安装包备份 `cliworker-now-test/backup/2026-12-14-windows-node-24.24.0/`）。随后 Windows 远程 run `6a1694a3`（`4a75a982`）1 例失败：在 Windows 主机上模拟 macOS 的 ZCode 短临时目录测试——Windows 报告目录权限恒为 666，0700 复用检查不成立、每次新建目录（生产代码仅 macOS 走此路径），`55c22f67` 改为在 Windows 主机按路径形状匹配。
  - 发布候选 `71b0e658`（Node 24.24.0）：typecheck（DSH 0.3.0-rc.1）通过；lint 0 error / 332 warning；`format:check`、`spec:check` 37/37、`git diff --check origin/main...HEAD` 通过；全量 Vitest 378 文件通过、4 跳过，9,380 通过、17 跳过、0 失败、无未处理错误。Windows 远程 run `1a12ef9f`：冻结安装、安装包列表/条目/解包、契约类型、typecheck、32 个 Windows CI 文件 1,067 项（1,059 通过、8 跳过、0 失败）、安装包 Host 加载全部通过。日志 `.test-data/release-v0.9.6/71b0e658/`。
  - 正式构建与 run `1a12ef9f` 预览包比对：`lib` 1,194/1,194、`runtime-host` 257/257 一致，仅 `lib/client.js(.map)` 打包器 `//#region` 路径注释不同（去掉注释行后 0 差异）。`artifacts/dsh-cliworker-now-0.9.6-verification.json` 记录比对与界面核对；`scripts/package-release.mjs` 生成公开包，`npm pack` 得 `dsh-cliworker-now-0.9.6.tgz`：1,457 个文件，SHA-256 `9625ecca381bd44d3a8e1adbeaab4e8bb100d05f7417127d35723e65c36d1b06`，SHA-1 `bae2df85fb85d2a81480f07443d4c96d4137d638`。
  - 包内容扫描：无 `.env`、日志、密钥、数据库或 JSONL 文件，无私人路径、邮箱、内网地址或令牌形态字符串；公开 `package.json` 的 repository、homepage、bugs 指向 `SuperWheel/dsh-cliworker-now`，无 scripts，engines 为 `^24.22.3 || >=26.13.1`。
  - 官方 dsh 0.3.0-rc.1（Desktop 自带 CLI 与 pnpm 11.28.5）在全新隔离 HOME/DSH_HOME 的 web profile 安装：退出 0，版本 0.9.6，1,457 个文件与包内逐字节一致，`lib` 与 `runtime-host` 1,451 个文件与正式构建一致；临时 profile 已删除，日志 `cliworker-now-test/test/2026-12-14-v0.9.6-release/isolated-install/`。
  - macOS Desktop 0.3.0-rc.1（正式构建链接，经内置浏览器连 Host Web UI 只读核对）：插件 v0.9.6 已启用、6/6 组件运行中；CLI Worker 设置 18 个 CLI 均显示账号状态（Claude Code 官方账号未登录、Grok 未登录、Kimi 需续期、Qoder CN 当前账号模型全部停用、WorkBuddy 未安装；CodeBuddy 提示原默认模型已不在目录、请重新选择，即模型目录变化处理生效）。核对后退出并用 `open -a` 正常重开。
  - Windows Desktop 0.3.0-rc.1（原生安装器装入发布包，原 profile 备份在远端 `%LOCALAPPDATA%\cliworker-now-remote\v0.9.6-release-20261214\profile-before\`）：1,457 个文件逐个核对 SHA-256 一致，Host 哈希 `1d4523ee…4b5f` 与 macOS 正式构建相同；插件 v0.9.6 已启用、6/6 组件运行中，18 个 CLI 均显示账号状态（Grok 未登录、Hermes 登录失效、Qoder 两版原生账号未认证，均为该机账号状态）。Desktop 经「应用→退出」UIA 菜单正常退出后重开。证据 `cliworker-now-test/test/2026-12-14-v0.9.6-release/windows/`。
- [x] 5.3 推送 main 与标签 `v0.9.6`、GitHub Release 与回读、GitHub CI（用户 2026-12-14 批准推送与 Release）。
  - main `95300145..3ff6edda` 已推送；附注标签 `v0.9.6`（标签对象 `37c04d21`）指向 `3ff6edda`。
  - Release「dsh-cliworker-now v0.9.6」附 `dsh-cliworker-now-0.9.6.tgz` 与 `SHA256SUMS.txt`：从 Release 重新下载后 SHA-256 `9625ecca…1b06` 与本地包一致，`shasum -c` 通过；正文已补 CI 结果。
  - 标签提交 `3ff6edda` 的 Windows native runtime CI（run 49305130336）1 例失败：`zcode-app-runtime.test.ts` 在 Windows 主机模拟 macOS 临时目录，GitHub 运行器工作盘没有 `\tmp`，产品不加临时变量，测试却要求 `\tmp\cwn-`。`d9f56652` 只改该测试（Windows 主机接受无临时变量或新建的 `cwn-` 目录）：Mac 54/54；Windows 远程 run `c015fb36` 全部通过（1,067 项，1,059 通过、8 跳过、0 失败）；用户批准后推送 `3ff6edda..d9f56652`，Windows CI run 49308030328 通过（31 文件，1,035 通过、8 跳过）。
  - Linux checks（run 49305130338、49308030341）各 53 例失败，均在 v0.9.5 已知失败的文件（WorkBuddy 注册、CLI 管理安装/接管/本地产物等未固定模拟平台的用例；v0.9.5 run 47137590080 为 58 例），无新增文件或用例；Linux 不是插件支持的运行平台。
- [x] 5.4 npm 发布（用户在终端完成登录与 2FA 确认）。
  - `npm publish dsh-cliworker-now-0.9.6.tgz --access public` 退出 0，输出 `+ dsh-cliworker-now@0.9.6`，上传前 shasum `bae2df85fb85d2a81480f07443d4c96d4137d638`、1,457 个文件、标签 `latest`，日志 `cliworker-now-test/test/2026-12-14-v0.9.6-release/npm-publish.log`。
  - 回读未确认：发布后约 12 分钟，registry（含绕过缓存的直接请求）仍未列出 0.9.6，`latest` 仍为 0.9.5；npm 提示包在处理中。用户决定不再等待，面板按已完成处理；npm 元数据、shasum 与 `latest` 指向留到下次检查补核。
