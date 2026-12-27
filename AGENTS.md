# dsh-cliworker-now

## 目标与边界

为 DeepSeek Harness 提供独立的多 CLI 可视化插件，当前适配版本以 `package.json` 的 `devDependencies.@deepseek-ai/dsh` 为准。支持 Antigravity、Codex、Claude Code、Kimi、官方 MiMo Code、ZCode、Grok Build、OMP、Pi、Hermes Agent、OpenCode、Qoder、Qoder CN、CodeBuddy Code、TRAE CN、豆包 CLI、WorkBuddy CN 和 WorkBuddy（两项均为试验性）。支持明确派遣、项目级模型偏好、实时过程、两层任务树、停止及结束后续聊。遵循 `doc/design.md`；任务清单、实施进度与实际验证写入对应 `openspec/changes/<change-name>/tasks.md`，每个变更各自维护，不再集中写入 `doc/tasks.md`。

## 开发约定

- TypeScript ESM；Host、React Client 与共享协议分开。通过 Cordis 扩展点接入，不修改 Harness 核心或用户现有 skill。
- Host 负责进程和持久化，Client 只通过 Harness 原生 Gateway 访问 Host。使用参数数组，禁止拼接 shell 命令执行任务。
- 模型、强度与会话 ID 不得猜测。按 CLI 的实际能力生成参数，禁止套用另一种 CLI 的协议或权限开关。首次选择前不启动任务（唯一例外：用户关闭“调用前询问模型”且该项目与 CLI 已保存的完整设定当前仍有效，此时直接使用该设定，仍做实时授权）；同会话互斥；同目录写任务串行。仅当用户在「CLI Worker 设置」打开「同目录写任务并行」时，冲突的新写任务改在插件私有隔离副本中运行（不依赖 Git、不替用户提交），由主 Agent 合并或丢弃（两边都改过的文件由主 Agent 整合，目标矛盾时才询问用户）；见 `openspec/archives/add-isolated-parallel-writes/`。
- 使用各 CLI 的原生保护和权限模式，不附加插件操作系统沙箱；遵循宿主规划模式。Worker 权限档位：用户没选过的 Worker 跟随主对话的权限预设；用户选过的档位按所选运行（含主 Agent 派遣与续聊，可高于主对话，主 Agent 不另行询问），见 `openspec/specs/worker-permission-levels/`。凭据、用户日志和运行数据不入 Git。持久化目录 0700、文件 0600。
- 所有注册、订阅、进程都必须有生命周期清理。停止操作只有在进程范围退出后才报告成功。
- 使用 Harness 的主题 token 和共享组件；CLI 内容视为不可信文本，不渲染未经处理的 HTML。
- 接入新 CLI 按 `doc/knowledge/cli-integration/new-cli-onboarding.md` 逐阶段实施：先按包名、可执行文件、配置根、登录站点等证据判定国内版与国际版是两个 CLI 还是同一 CLI 的不同账号或站点，再按其附录 B 核对交付物。
- 设置页新增或调整内容须先读 `doc/settings-ui-design.md`，复用统一文字层级、间距、分隔线及控件规则；修改设计参数时同步该文档。
- UI 不伪造进度、对话或内部推理。测试夹具须明确标注模拟；真实验收保留可核查的结果。
- 测试与备份目录（2026-11-18 用户规定）：仓库外的测试和备份只放 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/`（目录 0700）。`test/` 放实机验收工作区、工作区外目标、临时 `HOME`/`DSH_HOME`、并行 worktree（`test/worktrees/<主题>`）与验收产物；`backup/` 放 CLI 程序、配置、插件版本等备份及其恢复脚本。每次新建一个子目录，命名 `<YYYY-MM-DD>-<主题>`，在对应 `tasks.md` 里写明路径。禁止在 `~/AI-Project/`、`~/AI-Project/DeepSeekHarness/`、`~/.cache/` 或主目录等其他位置新建测试、备份或 worktree 目录。仓库内被 Git 忽略的 `.test-data/`、`artifacts/` 只放脚本自动生成的日志和构建产物；会话 scratchpad 只放用完即弃的临时文件。worktree 分支并入 main 后立即 `git worktree remove` 并删除分支；变更归档时删除不再需要的测试子目录，作为证据保留的留在 `test/` 下。

## 验证与交付

- 最新发布版本为 `v0.9.9`（适配 DeepSeek Harness 0.4.0-rc.1，只支持该版本，0.3.x 用户留在 v0.9.8：SDK 与随包四包对齐 0.4.0-rc.1、Cordis 4.3.0；「不限制副本大小」开关；Codex 模型目录暂时性失败不再误报无模型；Worker 分支续聊与「询问」档保持；无终端沙箱的 Windows 上 Antigravity 1.6 命令恢复逐条审批；v0.9.8：适配 DeepSeek Harness 0.3.0-rc.5：SDK 与随包四包对齐 rc.5、Cordis 4.2.1；issue #22 Antigravity 1.6 统一登录识别、issue #23 主题模型选择器不再被插件常驻占用；v0.9.7：适配 DeepSeek Harness 0.3.0-rc.2：SDK 与随包四包对齐 rc.2，「工作目录」提示不再被 Worker 面板遮住；v0.9.6：适配 DeepSeek Harness 0.3.0-rc.1：SDK 升级、Node 要求改为 `^24.22.3 || >=26.13.1`、React 19 与 Cordis 4.2、随包四包补丁迁移重建，只支持 0.3.0-rc.1，0.2.2-rc.5 用户留在 v0.9.5；TRAE CN 模型目录缺 ID 条目不再整表被拒、模型目录变化后重新选型并原会话续聊、MiMo 隔离副本不写回运行锁、Pi/OMP 清理时目录消失不再报错；v0.9.5：Windows 渲染进程 OOM：思考区改用官方正文槽位、客户端按窗口单实例；issue #20 派遣调度与并发边界 9 条；Pi/OMP 模型目录暂时性失败不再误报登录；v0.9.4：豆包 CLI Worker、「更新 CLI」页 Windows 误报修复；v0.9.3：Desktop 热启用后很快停用不再落入重启提示，每次切换各原地重挂一次；构建末步生成必需补丁 `lib/build-complete.patch.yml`，未构建的源码目录被 DSH 拒绝启用、已误选的冷启动整层跳过；6 篇 README 链接文档移入 `doc/protocols`、`doc/audits`；v0.9.2：DSH 0.2.2-rc.5 适配、Worker 名与 DSH 子 Agent 一致并可原地改名、「调用 DSH」派给原生子 Agent、OMP 其他服务商图形化、手动停止后主 Agent 不再续派、Antigravity 命令转后台判「结果待核实」；v0.9.1：各 CLI 更新后登录读取排查与修复，含 issue #13 的 Antigravity Windows/macOS/Linux 登录识别；CLI 更新只在原安装上进行、ZCode 改用应用自带 CLI；官方更新 10 秒无进展切插件下载与手动「切换插件下载」；Hermes Windows 依赖改名失败与「未完成」重试；v0.9.0：「更新 CLI」页与双通道下载、ZCode 订阅过期后自有 API Key、DSH 0.2.2-rc.3 / Pi 1.5.2 / MiMo 0.1.17 / ZCode 0.17.1 / Grok 1.0.77 适配、Worker 工作目录与工具错误文本修复；原计划号 v0.8.10 未发布；v0.8.9：TRAE CN「询问」档、DS Bot 换段后 Worker 自动归入新段；v0.8.8：接入 CodeBuddy Code、TRAE CN 与 WorkBuddy CN／WorkBuddy（试验性），CodeBuddy 与 TRAE 图形账号窗口，积分用量与 CodeBuddy 系上下文分类；v0.8.7：同级派遣、CLI 原生与 DSH 子 Agent 汇入 Worker 窗口、Grok 登录续期、Pi/OMP 逐条退出凭据、超大工具事件摘要、热启用白屏修复、DSH 0.2.2-rc.1 适配；v0.8.6：修复超长工具命令导致 Harness 无法启动；v0.8.5：Harness 0.2.1-rc.5 适配、Antigravity 改走 ACP、原生审批转交 DSH、Worker 权限三档与 Windows 代理/登录修复；v0.8.1 起的原生会话与工具桥迁移已发布；v0.7.10 已备份）。之后的修复与调整在下一次正式提交时使用用户确认的版本号，不自行增加版本号。GitHub 提交及发布须用户明确批准；允许按阶段本地 Git 提交，不自动推送或发布。
- 日常修改只执行与影响范围对应的最小验收（关联回归、必要类型检查、隔离构建及必要平台检查）；发布验收在用户批准的正式 GitHub 提交之前执行，范围见 `openspec/specs/development-workflow/`（不跑 Windows 隔离环境全量 vitest；真实 CLI 只测自上次真实验收以来有改动的）。明确记录未执行的真实账号、模型与平台验证。
- 常用命令：`pnpm typecheck`、`pnpm test`、`pnpm build:preview`、`pnpm build`、`pnpm smoke:extended --help`；真实模型调用需已有选型授权。
- 代码规范：提交前跑 `pnpm lint`（error 必须为 0；Client/Shared 不得导入 `src/host`，Shared 不得导入 `node:*`）和 `pnpm format:check`（只查相对 main 有改动的文件）。新代码不得新增 lint warning；`pnpm typecheck:tests` 目前只作提示（2026-11-18 存量 938 个错误），不并入 `pnpm typecheck`。不要对存量文件整仓跑 Prettier。
- 测试应覆盖流解析、互斥、取消、恢复、权限边界、配置继承和安装协议。不要只验证实现细节。
- 先用 `pnpm build:preview` 构建隔离包并测试，再正式构建更新 Desktop 链接；更新前确认无活动任务。不得覆盖现有会话、密钥或不相关配置。
- 真实 CLI 完成说明不是验收证据；必须检查事件、退出状态及实际产物。
- 更新用户行为、协议或安装方式时同步 README 和设计文档。只报告真正执行过的测试。
- 外部分发名称统一为 `dsh-cliworker-now`；DSH 内已安装插件的界面名称保留 `CLI Worker / CLI Worker Now`，不因仓库改名修改页签、标题、设置弹窗或按钮提示。
- GitHub Release 标题统一为 `dsh-cliworker-now v<版本号>`；正文沿用 v0.7.7 的章节结构，发布前按 `doc/release-template.md` 填写并核对实际验收证据。
- 使用 `/Library/Developer/CommandLineTools/usr/bin/git`；按阶段提交，不推送远程。

## OpenSpec 工作流

- 阅读 `doc/openspec.md` 和 `openspec/config.yaml`。新增能力、行为/协议/权限变更及跨模块重构，先创建或续用 `openspec/changes/<change-name>/`，再按提案、增量规格、设计、任务清单实施；拼写、排版等无行为变化的小修正可直接完成并记录验证。
- `openspec/specs/` 表示已落实的规格；未覆盖的业务域应在实际变更触及时，对照源码、测试与当前文档逐步补齐。`doc/design.md` 保留架构及历史决策，`doc/tasks.md` 只保留 2026-10-28 之前的历史验证记录，不再追加；旧版本未勾选项不自动成为当前待办。
- 工具为项目锁定的 pmspec（OpenSpec 的产品面板分叉，源码在产品面板仓库 `tools/pmspec/`）：技能示例中的 `openspec …`／`pmspec …` 命令一律写成 `pnpm spec …`，不要依赖全局安装。常用 `pnpm spec:list`、`pnpm spec status --change <name>`、`pnpm spec tasks <name> --json`、`pnpm spec:check`。配置和规则使用中文，保留 OpenSpec 要求的英文结构标题及 SHALL/MUST、WHEN/THEN。
- 新变更用 `pnpm spec new change --version <x.y.z|next> --topic <主题> --creator leeyl --creator-name Leeyl --title <中文标题>` 创建，目录名形如 `v0.9.0-cli-update-page-leeyl`：版本号保留点号，不用横线连接（2026-11-13 用户要求；pmspec 1.14.1-pm.3 起新建和改名都直接生成带点的名字，校验不再警告），版本未定写 `vnext`，创建人代号对应飞书显示名 Leeyl。`tasks.md` 分两级：`## N. 主任务 〔职能｜工时｜前置 N〕` 下列 `- [ ] N.M 子任务`，证据写成子任务下的缩进普通列表项，相似工作并入同一主任务。完成后 `pnpm spec archive <name>` 归档到 `openspec/archives/<name>/`；改用 pmspec 前创建的旧名变更照常实施和归档。
- `.agents/skills/pmspec-*` 由 `pnpm spec update` 生成，不手改生成内容；定制写入本文件和 `openspec/config.yaml`。显式选择 explore/propose 时先完成探索/方案；实施仍按用户本次及此前已给出的授权范围执行，不因流程重复索取已有授权。
- 任务完成后先核对规格、实现和验收证据，再运行严格校验并归档。OpenSpec 格式通过或文件存在不等于业务验收通过；必须保留未验证、权限/订阅阻塞及待授权事项，不能虚勾任务或通过归档隐藏缺口。
