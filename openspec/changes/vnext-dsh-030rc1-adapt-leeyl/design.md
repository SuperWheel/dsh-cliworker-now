# Design

## Context

沿用 rc.5 适配的宿主构建、随包分发和原生 profile 接入流程。`package.json` 的 `devDependencies.@deepseek-ai/dsh` 是开发 SDK 基线，`scripts/host-targets.json` 记录受支持的构建目标及 `vendorDefault`，`runtime-host/manifest.json` 记录随包资源的来源。

| 官方版本 | npm 发布时间（UTC） | 官方 tag | Git commit |
| --- | --- | --- | --- |
| 0.2.2-rc.5 | `2026-11-18T13:17:23.604Z` | `dsh-v0.2.2-rc.5` | `9c2670d3bce5275e0d1610272958121af87787bb` |
| 0.3.0-rc.1 | `2026-12-12T11:59:11.336Z` | `dsh-v0.3.0-rc.1` | `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87` |

查询时 npm `latest` 为 0.2.2-rc.5，`next` 为 0.3.0-rc.1。新 tag 是旧 tag 的后代，中间有 0.2.3-alpha.1～4 与 0.3.0-alpha.1。源码差异 13,184 个文件（+846,773 / −178,107）。本机 Desktop 的 `CFBundleShortVersionString` 为 0.3.0-rc.1，自带运行时为 Node 24.22.3、pnpm 11.28.5。

完整取证报告在验收目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-13-dsh-030rc1-adapt/sdk-compare/report.md`，SHA-256 为 `b6e55dc12c866318dec883babfc922e229f39251b3ee44a3d54298b92ebadc79`。两版共 80 个 tarball 的 SHA-512 与 registry 一致。

### 0.2.2-rc.5 → 0.3.0-rc.1 差异结论

39 个直接依赖与额外的 ui-chat 均存在，没有改名或下架。官方升级指南 78 条：11 条 P0、3 条 P1、16 条需回归、48 条无需改动（逐条判定见报告第 6 节）。

| 核对面 | 结论与依据 |
| --- | --- |
| Node | 主包 `engines.node` 从 `>=24.9.0` 改为 `^24.22.3 \|\| >=26.13.1`。开发与验收改用 Node 24 |
| Cordis | 由 `~4.1.0` 提升到 `~4.2.0`，另 38 包同步提升 peer。插件 peer 与开发锁需改。`root-recovery.ts` 改为值导入 `Context` 并用 `ctx[Context.root]` |
| React | 客户端运行时由 18.3 改为 19.3.1。同步 React、DOM、类型与测试渲染器，修 `useRef` 零参、`inert` 取值和 Tooltip 子元素 |
| 工具注册表 | 根工具注册表与执行管道重构：`executable`、`exec.toolSet`、`setExecutor`、`schemas` 失效，`ToolExecutionSource` 需补 `get`，`executeToolBatch` 去掉第三参数 |
| 子 Agent | `prepareContinuable` 删除，改为 `continuable: true`，父上下文继承由管理器按 `inheritsParentContext` 处理 |
| 会话存储 | 会话数据与存储拆包，冷会话写入须经 `ctx.sessionData.open` 取得写租约后 `prepare(..., {mode:'restore'})` |
| Typert | 新增的 `dsh-exec-host` `./daemon.js` 无类型入口使原暂存逻辑失败，需在暂存清单排除并补齐类型图 |
| 命令与目录 | ui-primitives 的 `rankByName`、ui-commands 的 `PopupSpec.searchMode` 删除；模型目录类型改从 `dsh-api-settings-controller/types` 导入 |
| 界面包入口 | ui-slots、ui-primitives 的根类型改指 `./client`，`check-browser-primitives.mjs` 需识别动态注册与 `/client` 别名 |
| Gateway、Remote | `$mount`、`$stream` 保留，session-controller 移出的旧操作插件均未调用，无需改动 |
| 四个随包界面包 | 均仍存在但改动大。旧补丁普通试套 19/50 文件失败，三方合并 11 文件 26 处冲突，需人工迁移 |
| Desktop 加载 | profile、bundle 发现与 build-complete 机制保留；`profile.overlays` 改为 `overlayPaths`，预检脚本需改 |

## Goals / Non-Goals

- 让同一 0.3.0-rc.1 发布身份贯穿 SDK、原生界面构建、预览包与实际宿主验证，保留历史目标的独立验证能力。
- 继续使用现有 Host/Client 分工、原生 Gateway/Remote、Cordis 扩展点和 bundle 生命周期。无用户数据迁移。
- 不接入 0.3.0 新增的宿主功能。

## Decisions

### 决定 1：固定官方来源并核对安装产物

- 最终决定：以 0.3.0-rc.1 tag commit 和精确 npm 版本固定来源，逐包对比实际安装产物并按「需适配 / 需回归 / 无需改动」记录依据。
- 放弃的方案：只看源码 diff。原因：生成声明和打包输出的变化在源码 diff 中看不出来。

### 决定 2：SDK、运行时与工具链整体对齐

- 最终决定：DSH 开发依赖精确锁定到 0.3.0-rc.1，Cordis、React 随官方要求同步，开发与验收使用 Node 24（Homebrew `node@24`，keg-only，不替换默认 Node 22）。插件 `engines.node` 是否随官方收紧，按实施结论记录。
- 影响：Linux、Windows CI 的 Node 版本需同步评估。

### 决定 3：可续聊子 Agent 与冷会话写权限

- 待实施后补充：Worker 自定义 fork seed、绑定与回滚在新受控创建生命周期中的位置；冷会话写租约的获取、恢复与释放顺序。

### 决定 4：四包补丁在新上游结构上重写

- 最终决定：在 0.3.0-rc.1 源码上三方应用旧补丁并逐个解决冲突，对无冲突文件也做语义审查。官方新行为一律保留，插件的 Worker 名称页头、血缘、投影、推理正文契约与用量统计保持不变。新目标单独建 `host-extensions/dsh-0.3.0-rc.1/`，不覆盖旧目标的证据。

## Risks / Trade-offs

- 改动面远大于 rc.3 → rc.5。类型通过不能证明行为正确，需要隔离 Web 与 Desktop 实测派遣、续聊、停止、热开关与改名。
- React 19 下旧 `react-test-renderer` 测试是否可用尚未验证。
