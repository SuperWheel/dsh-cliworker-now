# Tasks

## 1. SDK 来源、差异与依赖升级 〔后端｜6h〕

- [x] 1.1 建立独立 worktree 与验收目录，固定 0.3.0-rc.2 官方 tag、npm 发布时间和本机 Desktop 版本。
  - 实施 worktree `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-14-dsh-030rc2-adapt`，分支 `dsh-030rc2-adapt`，基于 main `9e1ab7b4`；验收目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-dsh-030rc2-adapt`（0700，`notes.md`、`logs/`）。Codex gpt-6.3-astra high 实施。
  - npm 0.3.0-rc.2 发布于 `2026-12-14T08:54:51.188Z`；`dsh-v0.3.0-rc.2` 为 `3c8592f5417a5cb74e52832ac656260f3a3b58ee`（主会话 `git ls-remote` 复核），是 rc.1 `bb6cdc38…` 的后代；Desktop Info.plist 为 0.3.0-rc.2。
- [x] 1.2 逐包比较 rc.1 与 rc.2 的 npm 产物、源码与升级指南，判定插件需适配项。
  - 报告 `sdk-compare/report.md`（SHA-256 `85320c15…ccdc68f9`），98 个 tarball 校验一致。结论见 design.md：接口无破坏性变化，仅需升级依赖、重建四包；新增两篇升级指南均涉及 CUA，与插件无关。
- [x] 1.3 记录升级前基线，DSH 开发依赖锁定 0.3.0-rc.2，同步锁文件与发布期限例外，按差异结论改插件源码。
  - 基线（`9e1ab7b4`，Node 24.24.0，`--maxWorkers=2`）：378 文件通过、4 跳过；9,380 通过、17 跳过、0 失败。lint 0 error / 332 warning。
  - 提交 `e624fe41`：48 个 `@deepseek-ai/dsh*` 精确锁 0.3.0-rc.2，移除退役间接包 `dsh-cua-bundle`；锁文件 1,100 → 1,099 项（非 DSH 716 项不变），发布期限例外 391 → 390；冻结安装与 `pnpm peers check` 通过。无需改插件业务源码。
  - 过程中 `umask 077` 致 5 个 ZCode 权限夹具失败、误用 Python 3.9.6 致 1 个 Hermes 时间解析用例失败，恢复环境后全部通过，未改代码。

## 2. 随包四包与构建目标 〔前端｜4h｜前置 1〕

- [x] 2.1 在 0.3.0-rc.2 源码上迁移四包补丁，官方 typecheck、构建与包内测试通过。
  - rc.1 补丁 52 文件直接应用、0 冲突（+2,718 / −96），仅三份 slots 文档索引摘要变化；最终 `source.patch` SHA-256 `e8f3ba4f3674981824fa1add74b6358279829fe095e808b28adc8187f65b54a2`。
  - 官方 typecheck 5/5、build:check 2/2、Host 构建通过；四包 Vitest 原版 131 文件 2,248 项、补丁后 137 文件 2,391 项全过，原用例无丢失。
- [x] 2.2 新增 0.3.0-rc.2 构建目标并设为 `vendorDefault`，新增 `host-extensions/dsh-0.3.0-rc.2/`，更新 `runtime-host/` 与 manifest。
  - 提交 `c596e7c1`：`build-host-extension --target 0.3.0-rc.2 --verify` 686 项、vendor 256 项校验通过，246 个继承文件与官方 tarball 逐字节一致；`check:browser --primitives` 95 引用 0 缺失；构建相关 2 文件 30/30。提交 `35b47c66` 同步中英文 README、`doc/design.md` 与原生会话宿主扩展协议。合并为 `8ccede50`。

## 3. 主对话浮层被 Worker 面板遮挡 〔前端｜4h〕

- [x] 3.1 查明「环境 / 子智能体」浮层「工作目录」提示被停靠 Worker 面板盖住的根因。
  - worktree `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-14-header-tooltip-overlay`，分支 `fix-header-tooltip-overlay`；验收目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-header-tooltip-overlay`（含用户截图 `user-report.webp`、`notes.md`）。Codex gpt-6.3-astra high 实施。
  - 属 DSH 0.3.0-rc.2 原生层叠问题：`ProjectRow.tsx` 的 Tooltip 未开 portal（`Tooltip.tsx` 默认 `portal=false`，fixed、z-index 100），被困在 `data-chat-aside` 的 sticky 层叠上下文（z-index 9）里；右栏停靠层 DockKit 为 10、分隔条 11，因此盖住提示。无插件隔离 Web 中原生「工作区文件」侧栏同样遮挡（`native-no-plugin.png`）。插件 `.cwn` 的 `overflow:hidden` 在旁支，不是原因。
- [x] 3.2 修复并补回归测试：越界才处理，关闭浮层、隐藏面板、停用插件后还原，不影响「后台任务」菜单原修复。
  - 提交 `e1d6f921`（合并 `3fa2d280`）：复用 `native-job-overlay.ts` 的观察、逐帧协调与还原机制，仅在主对话环境浮层工作目录提示与可见 Worker 停靠格相交时把 `data-chat-aside` 临时提到 z-index 12，保留 sticky 与滚动容器，不改 React 节点与宿主内联样式。
  - 新增 2 条用例修复前失败；相关 4 文件 217 通过、`stat-popover` 1 通过；lint 0 error / 332 warning（不变），格式检查通过，`build:preview` 通过。
  - 隔离 Web 0.3.0-rc.2（模拟会话，未调用模型）1280×820 复现：修复前只露约 43 px（`before.png`），修复后完整显示（`after.png`，主会话已核对截图）；`lifecycle.jsonl` 8 次生命周期检查：重叠时 12，移开、关闭、收起右栏、切到文件页、宽屏向左显示时恢复 9。卸载清理与后台任务、Worker 菜单仅由自动化测试覆盖。
  - 只在 Worker 面板停靠时处理；原生「工作区文件」等其他右栏仍按 DSH 原生行为遮挡，属宿主问题，不在插件范围内。

## 4. 集成与验收 〔测试｜6h｜前置 1,2,3〕

- [x] 4.1 合并两条分支，Node 24 下 typecheck、lint、格式检查、全量 Vitest 零新增失败，`pnpm build:preview` 通过。
  - main `8ccede50`（两路合并后）：冻结安装通过；`build:preview` 通过；正式 `typecheck` 通过（Host/Client against DSH 0.3.0-rc.2）；lint 0 error / 332 warning（与基线同）。
  - 全量 Vitest（Node 24.24.0，隔离 HOME，`KIMI_CODE_NO_AUTO_UPDATE=1`，`--maxWorkers=2`）：378 文件通过、4 跳过；9,382 通过、17 跳过、0 失败（基线 9,380 + 新增 2），日志 `logs/vitest-main-merged-node24.log`。
  - 版本号改 0.9.7（提交 `c6fbef54`，含 5 处 CLI 协议握手 `clientInfo.version`）后重跑相关 13 文件：278 通过、1 跳过。
- [x] 4.2 隔离 `DSH_HOME` 启动 0.3.0-rc.2 Web 宿主，核对四包唯一来源、主界面、CLI Worker 面板与设置。
  - Codex gpt-6.3-astra high 实施。`c6fbef54` 副本 `build:preview` 后 link 到隔离 web profile，Desktop 自带 0.3.0-rc.2 运行时 `dsh web`，Playwright Chromium 1.62.1；证据 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-dsh-030rc2-adapt/web-acceptance/`（`notes.md`、16 张截图）。
  - 四包来源：启用、停用、重新启用三阶段 × 四包共 12 项核对通过；启用时唯一活跃来源为插件 `runtime-host/`，版本 0.3.0-rc.2，manifest 指向 `dsh-v0.3.0-rc.2` / `3c8592f5…`（`sources.json`）。
  - 主界面、CLI Worker 面板、设置正常打开；模拟会话（未调用模型）中工作目录提示完整显示，移开后层级 12 → 9、临时属性移除。
  - 热停用再启用：页面无需刷新即恢复（`14-recovered-session.png`，主会话已核对）。浏览器 console error/warn 0、Host 日志 error 0；仅启用切换时 1 条 `SlotAssemblyError: scope 'session-maybe' rendered without an installed adapter`，与 0.3.0-rc.1 验收记录的已知限制一致（启用 1 次、停用 0 次），非 rc.2 回归。停用期间停靠标签显示「这类内容还没有可用的查看方式。」，启用后恢复。
  - 未做：隔离环境中的真实账号、模型与任务（真实派遣见 4.3）。
- [x] 4.3 正式构建更新 Desktop 链接（确认无活动任务），Mac Desktop 0.3.0-rc.2 核对浮层提示完整显示，真实派遣、续聊与停止。
  - 确认 Desktop Host 无子进程后 `pnpm build`（main `c6fbef54`），Desktop profile 以 `link:` 指向仓库；重启 Desktop，用内置浏览器连 Desktop Host Web UI（1280×820）。证据 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-dsh-030rc2-adapt/desktop-mac/`。
  - 遮挡：在用户截图所示会话「用两个 Worker 创建 rc030 测试文件」右侧停靠 CLI Worker，悬停「环境」工作区行，工作目录提示完整显示（`tooltip-visible.jpg`），`data-chat-aside` 层级 12、有插件标记；移开鼠标后恢复 9、标记 0。
  - 派遣：新会话由主 Agent（DeepSeek-V4.1-Flash）`cliworker_start · zcode`，沿用已保存设定 `new-provider/workbuddy/hy4flash-free` · 默认；授权卡片「允许一次」两次后完成。`rc032/zcode.txt` 为 `rc032-zcode-ok\n`（15 字节），worker.json `completed`，observedModel 与所选一致。
  - 续聊：按名续聊 zcode-1 追加一行，`conversationId` 仍为 `sess_97ba15ef…`、新 runId，文件两行 39 字节，状态 `completed`。
  - 停止：续聊让 zcode-1 执行 `sleep 300`，确认 `sleep`（PID 17347）与 zcode-cli 进程树在运行后点 Worker 输入栏停止；2 秒内全部退出，事件末尾 `TOOL_CANCELLED` → `result ERROR` → `status interrupted「已停止」`，主 Agent 只做只读核对、未自行续聊或重派（`stop-interrupted.jpg`）。
  - 附带发现：主列宽约 424 px 时，授权卡片出现后对话根容器（`overflow:hidden`，scrollWidth 582 > clientWidth 424）被横向滚动 121 px，主列内容整体左移被裁（`main-column-shift.jpg`），之后恢复为 0。排查（Codex gpt-6.3-astra high，验收目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-main-column-shift/`，`notes.md`、`matrix.json`）：
    - 已证实：多出的 158 px 来自 DSH 0.3.0-rc.2 原生右侧调宽手柄。窄列时手柄宽 0，但透明 `::after`（left 4、width 2）越出根边界：424/2 + 680/2 + 24 + 4 + 2 = 582（`ui-conversation` `ConversationRoot.module.css:352–389,444–446,547–556`）。隔离 Web 1280×820 有插件与无插件各 6 组（宽列、窄列 × 无工具行、超长工具标题、28 行工具标题）结果一致；只隐藏该伪元素即降为 424。插件四包补丁未改这些组件，审批转交（`service-permissions.ts:160–174` 走原生 `userQuestions.ask`）与提问卡片没有横移主列的代码；卡片出现时未捕获 `scrollIntoView`、`focus` 或 `scrollLeft` 写入。
    - 触发（推测，数值吻合）：验收时用内置浏览器按元素引用点击，点击前会把目标滚到中心。选型卡「提交」按钮未偏移时约在 x=613，主列 280–704 的中心为 492，613 − 492 = 121，此后各次引用点击都落在 x≈492；点输入框后回到 0。鼠标直接点击不会触发；键盘把焦点移到右手柄时原生会偏移 153 px（Codex 主动实验）。
    - 结论：不是插件问题，插件不改。DSH 应在手柄无可用宽度时不生成该装饰，可向官方反馈。
  - 验收后退出 Desktop 并以 `open -a` 正常启动。

## 5. 收尾 〔后端｜2h｜前置 4〕

- [x] 5.1 同步 README、设计与协议文档，版本号改为 0.9.7，补规格增量与设计说明。
  - 中英文 README、`doc/design.md`、原生会话宿主扩展协议的当前适配版本为 0.3.0-rc.2（`35b47c66`）；`package.json` 与协议握手版本 0.9.7（`c6fbef54`）；规格增量 `package-distribution`（MODIFIED）、`worker-management`（ADDED）与 design.md 已补，`pnpm spec validate --strict` 通过。README 备用安装包链接与 AGENTS.md「最新发布版本」在正式发布时再改为 v0.9.7。
- [x] 5.2 发布验收（用户 2026-12-15 批准执行，不含推送与发布）：Mac 检查、Windows 远程隔离检查、正式构建、公开包与内容扫描、官方 dsh 隔离安装、Mac 与 Windows Desktop 核对。
  - 打包前补漏：README 中英文备用安装包链接改为 v0.9.7（`ec97b3b7`），顶部 DSH 徽章由 rc.1 改为 rc.2（`663ec166`）；后者为发布候选。证据目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-15-v0.9.7-release/`。
  - Mac（Node 24）：正式构建、typecheck、lint（0 error / 332 warning）、`format:check`、`spec:check` 37/37、`git diff --check origin/main...HEAD` 均通过；全量 Vitest 378 文件通过、4 跳过，9,382 通过、17 跳过、0 失败、无未处理错误。日志 `.test-data/release-v0.9.7/663ec166/`。
  - Windows 远程 run `92e73d71`（Node 24.24.0）：冻结安装、安装包列表/条目/解包、契约类型、typecheck、32 个 Windows CI 文件 1,067 项（1,059 通过、8 跳过、0 失败）、安装包 Host 加载全部通过。
  - 正式构建与该 run 预览包：`lib` 1,194/1,194、`runtime-host` 257/257 一致，仅 `lib/client.js(.map)` 打包器注释行不同（去掉后 0 差异）。
  - 公开包 `dsh-cliworker-now-0.9.7.tgz`：1,457 个文件，SHA-256 `2633a436709ac452db98718bbd5d248dfcc536470c763615cfbe1c4611f633e5`，SHA-1 `f9f98d81a7d2323dc07aa9d4a089f039fc8aac26`；公开清单指向 `SuperWheel/dsh-cliworker-now`，无 scripts，engines `^24.22.3 || >=26.13.1`。扫描未发现 `.env`、日志、密钥、数据库、JSONL、私人路径、邮箱、内网地址或令牌；仅代码注释里的 openspec 变更名含创建人代号，与 v0.9.6 相同。
  - 官方 dsh 0.3.0-rc.2 在全新隔离 web profile 安装：退出 0，1,457 个文件与包内逐字节一致；启动该 profile 后插件来源为 tgz、v0.9.7、6 个组件运行中、页面无未捕获错误。
  - macOS Desktop 0.3.0-rc.2：重启加载 `663ec166` 正式构建（`link:`），v0.9.7、6/6 组件运行中，Worker 面板与设置正常，18 个 CLI 均显示账号状态（Claude Code 官方账号与 Grok 未登录，WorkBuddy 未安装，其余 15 个已连接）。
  - **未完成项**：macOS Desktop 没有用原生安装器换成发布包。`dsh plugin --profile desktop add --save-exact <tgz>` 退出 0 并改写 `package.json`，但 pnpm 锁文件仍解析到原 `link:`，报「Already up to date」，没有替换文件；只影响从开发链接切换的 profile。换装须先卸载插件，超出本次授权，未做；profile 已从备份（`cliworker-now-test/backup/2026-12-15-mac-desktop-profile-v0.9.7/`）恢复为原链接。链接的 `lib`、`runtime-host` 与发布包逐字节一致，v0.9.6 的 Mac 验收同样使用链接。
  - Windows Desktop 0.3.0-rc.2：原 profile 备份在远端 `%LOCALAPPDATA%\cliworker-now-remote\v0.9.7-release-20261215\profile-before\`，原生安装器由 0.9.6 换为 0.9.7，1,457 个文件 SHA-256 全部一致，Host 哈希 `3757f1bf…6622` 与 Mac 正式构建相同；6/6 组件运行中，18 个 CLI 均显示状态（Grok 未登录、Hermes 登录失效、Qoder 两版原生账号未认证，与 v0.9.6 验收时相同）。900×820 视口下工作目录提示与 Worker 面板重叠时完整显示，层级 9 → 12 → 9。Desktop 经「应用→退出」正常退出，恢复为验收前的未运行状态。
  - 未执行：本轮没有新的 Windows 真实派遣，也没有 Kimi、Grok、Qoder 等的真实派遣（相对 v0.9.6，CLI 协议客户端文件只改了握手版本号）；Linux 实机未测。
- [x] 5.3 推送 main 与标签 `v0.9.7`、GitHub Release 与回读、GitHub CI（用户 2026-12-15 批准推送与 Release）。
  - main `dfec0451..646fc535` 已推送；附注标签 `v0.9.7`（标签对象 `c42e9953`）指向 `646fc535`，相对构建提交 `663ec166` 只改文档与验收记录。
  - Release「dsh-cliworker-now v0.9.7」附 `dsh-cliworker-now-0.9.7.tgz` 与 `SHA256SUMS.txt`，为仓库 latest；重新下载后 SHA-256 `2633a436…33e5`，与本地包逐字节一致。正文注明 npm 尚未发布，`@latest` 仍为 0.9.6。
  - Windows native runtime CI（run 49551264641）在打标签前通过：31 文件，1,035 通过、8 跳过。
  - Linux checks（run 49551264495）57 例失败，全部在 v0.9.6 已知失败的文件；v0.9.6 为 53 例。7 例不在 run 49308030341 的名单中，均属 `cli-management-hermes-takeover`、`cli-management-manual-takeover`；这两个文件在 v0.9.6 的 run 49305130338 与 49308030341 之间（仅差一个 ZCode 测试）失败名单同样不同，原因是固定次数的轮询等待随运行器速度超时。本版未改相关源码与测试，未修复。
- [x] 5.4 npm 发布与回读（用户在终端完成登录与 2FA），更新 Release 正文的 npm 说明并归档。
  - 首次执行停在 2FA 链接约 10 分钟未完成，npm 返回 `E404 …/-/v1/done`，没有发布；重新运行后 `npm publish` 退出 0，2026-12-15 22:31 输出 `+ dsh-cliworker-now@0.9.7`，约 6 分钟后 registry 可查。
  - 回读：`latest` 为 0.9.7，shasum `f9f98d81a7d2323dc07aa9d4a089f039fc8aac26`、1,457 个文件，repository/homepage/bugs 指向 `SuperWheel/dsh-cliworker-now`，无 scripts；从 npm 重新下载的 tgz 与验收包逐字节一致（SHA-256 `2633a436…33e5`）。
  - Release 正文已改为 npm 与 Release 两处均已核对。未做：从 npm `@latest` 实际安装到 profile（pnpm 11 默认等待新版本满 24 小时）。
  - 补核 v0.9.6 遗留项：npm 上 0.9.6 的 shasum 为 `bae2df85fb85d2a81480f07443d4c96d4137d638`，与当时上传的包一致。
