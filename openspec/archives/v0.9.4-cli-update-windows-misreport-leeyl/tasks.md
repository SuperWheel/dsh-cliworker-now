## 1. 需求、PRD 与 OpenSpec 〔产品｜3h〕

- [x] 1.1 核对 issue #18、#19 根因并写 PRD
  - 2026-11-24 在 main `2e41cfc` 上逐条核对两份 issue 的源码定位，与描述一致；补充发现安装后复核（`cli-management/install.ts:78`）同用一套判定，以及未识别安装、ZCode 插件私有 runtime、macOS Codex.app 内置 CLI、`NO_RELEASE_SOURCE` 同样未比较版本即进入「需要手动更新」
  - 用户选定：#19 组合修复；两个 issue 合成一条需求
  - PRD 草稿 `doc/prd/2026-11-24-v0.9.4-cli-update-windows-misreport-PRD.json`（同名 `.md`），面板 `prd/validate` 0 个错误
- [x] 1.2 面板登记与排期
  - `POST prd` 返回 201，需求 REQ-0142（`reczz28dTyTRETa2`），飞书 PRD 文档已生成
  - `PATCH requirements/reczz28dTyTRETa2`：已排期、P1、R1500/I1/C0.8/E0.5、负责人 Leeyl、目标版本 0.9.4，返回 200
  - 用户确定 0.9.4 计划开始 2026-11-24、计划上线 2026-12-01：`PATCH versions/reczz28caQLBwzFi` 返回 200
- [x] 1.3 建变更并写 proposal、specs/cli-update、design、tasks
  - `corepack pnpm exec pmspec new change --version 0.9.4 --topic cli-update-windows-misreport …` 生成本变更；需求快照 `doc/prd/2026-11-24-v0.9.4-REQ-0142.md`（面板评论读取不可用，快照已注明）
  - `pmspec validate … --strict` 通过；全量 `pmspec validate --all --strict` 37/37 通过
  - 首次同步：`tasks/sync?dryRun=1` 预演新建 6、更新 0、缺失 0、冲突 0；正式写入返回 201，新建 6 条任务（开始 11-24，截止 12-01）

## 2. Windows 未安装判定 〔后端｜3h｜前置 1〕

- [x] 2.1 `WindowsCliNotFoundError` 增加 `reason: 'not-installed'`，支持 `traecn`；`adapters.ts` TRAE CN 缺失分支改抛该错误
  - `src/host/windows-cli-installation.ts`：类上加 `readonly reason = 'not-installed'`，显示名表加入 TRAE CN，各 CLI 消息原文不变（测试核对 OpenCode、Qoder CN、TRAE CN、CodeBuddy 四条）
  - `src/host/adapters.ts`：PATH 刷新后仍找不到 `traecli` 时改抛 `WindowsCliNotFoundError('traecn')`；Hermes 目录存在无入口的分支保持父类错误
  - 未执行：adapters 的 Windows 专用分支没有单独的模拟测试，由 6.2 Windows 实机验证
- [x] 2.2 检查服务与安装后复核补 `instanceof WindowsCliNotFoundError` 判定
  - 新增 `confirmedAbsent()`（同文件导出），合并 ENOENT/ENOTDIR/SUBPROCESS_EXECUTABLE_NOT_FOUND、`reason === 'not-installed'` 与 `instanceof WindowsCliNotFoundError`；`cli-management/service.ts` 的 `local()` 与 `install.ts` 的 `inspect()` 共用
- [x] 2.3 回归测试：四个 CLI 缺失归未安装；Qoder 跨变体、TRAE CN 读版本失败、OpenCode 桌面端入口无法确认、Hermes 目录存在无入口仍为检查失败；账号页未安装判定不变
  - `tests/cli-update-windows-misreport.test.ts`（模拟）：OpenCode、Qoder、Qoder CN、TRAE CN 探测抛 `WindowsCliNotFoundError` → `installed: false`、`notInstalled`、`NOT_INSTALLED`；跨变体、入口无法确认、Hermes 目录无入口 → `failed`、`installed: true`
  - TRAE CN 读版本失败走既有「版本读不出 → failed」路径，本次未改动，未单独加用例；`tests/accounts.test.ts` 全部通过，账号页判定不变

## 3. 安装来源与更新分组 〔后端｜6h｜前置 1〕

- [x] 3.1 `classifyInstallation`：`/windowsapps/` 归 `desktop-app`，`/microsoft/winget/` 仍归 winget
  - `src/host/cli-management/identity.ts`；`tests/cli-management.test.ts` 原 WindowsApps→winget 用例改为 desktop-app，并新增 WinGet Packages 路径用例
- [x] 3.2 共享协议新增分组 `channel` 与标签「由原渠道管理」；`updateProblem` 对无自动方法的桌面应用内置 CLI 返回「随 <应用名> 更新」
  - `src/shared/cli-management.ts`：`CLI_UPDATE_GROUPS` 在 manual 与 latest 之间加入 `channel`；`planner.ts` 返回「此 CLI 随 Codex 应用更新，请在应用内或应用商店更新。」，ZCode/WorkBuddy 不受影响（测试核对）
- [x] 3.3 `remote()`：没有比较版本的情况发布 `channel`（应用内置 CLI 用 `APP_MANAGED`）；`manual` 只保留确认有新版本与需要修复两类
  - `service.ts` 新增 `manualKind()`（repair / compare / channel）与 `channelReason()`；`local()`、`remote()` 与发布源不可用的 catch 分支按它分组；桌面应用目录或版本无法核实（Host 自己的修复提示）留在 manual
  - 既有用例改预期：外部渠道 winget/scoop/nix/unknown、WorkBuddy 缺摘要、ZCode 插件 runtime、unknown→npm 恢复均改为 `channel`；WorkBuddy 应用版本无法核实仍为 manual 且通过
  - 6.2 实机发现后补修：同一行先按 npm 比较过、再换成应用包内 CLI 时，缓存保留了上次的 `latestVersion`/`latestCompatibleVersion`（界面不显示，但与规格不符）。`remote()` 的未比较分支与官方源不可用分支改为同时清空目标版本字段（`NOT_COMPARED`）；新增模拟用例「npm 安装换成应用包内 CLI 后，不保留上次比较得到的目标版本」，修复前失败、修复后通过
- [x] 3.4 pnpm、bun 以 npm 发布源比较版本，有更高兼容版本进 `manual`，否则 `latest`
  - 查询时固定 `source: 'npm'` 并按 npm 包名建缓存键，避免落到 NATIVE_RELEASES；不生成更新计划。模拟：pnpm 1.0.0 → manual、latestCompatibleVersion 1.2.3、只请求 dist-tags；bun 1.2.3 → latest；没有 npm 包的 CLI（Grok）走 channel
- [x] 3.5 缓存加载时迁移 0.9.3 的 `manual` 旧记录
  - `cache.ts` 的 `migrateUncomparedManual()`；自带更新、官方安装器、npm、Homebrew 来源的 UNSUPPORTED_MANAGER 行与有新版本记录的行保持原样（设计决定 5、规格场景已同步）
- [x] 3.6 单元测试：identity 分类、planner、service 分组与原因、pnpm/bun 比较、旧缓存迁移
  - `corepack pnpm vitest run tests/cli-update-windows-misreport.test.ts`：17 项通过（含 6.2 后补的残留目标版本用例）
  - `tests/cli-management*.test.ts`、`cli-update-*.test.ts*`、`windows-cli-installation`、`accounts`、`settings-dialog`、`zcode-app-runtime` 共 50 个文件：改预期后全部通过（首次运行中 `cli-management-download` 一项计时用例偶发失败，单独重跑通过）

## 4. 设置页分组、播报与文案 〔前端｜4h｜前置 3〕

- [x] 4.1 `cli-update-layout.ts`：分区顺序加入「由原渠道管理」；播报分别统计；徽标只计「可更新」
  - 分区顺序来自 `CLI_UPDATE_GROUPS`；播报新增「N 个由原渠道管理」；`navIndicator` 只计 updatable，channel 算作已有结果
- [x] 4.2 `cli-update-page.tsx`：`channel` 行显示本地版本与原渠道说明，展开给出说明与官方链接，无「需要更新」字样、箭头和「更新」按钮
  - `channelLabel()`：APP_MANAGED →「随 Codex 应用更新」，WinGet/Scoop/Nix →「由 … 管理」，NO_RELEASE_SOURCE →「没有可用的发布源，请按原渠道更新」；channel 行与 manual 共用「查看方法」展开
  - `tests/cli-update-page.test.tsx` 新增模拟用例：分区为「由原渠道管理、已是最新、下载设置」，Codex 行为「0.171.0-alpha.13 · 随 Codex 应用更新」，无箭头、无 WinGet、无「更新」与「全部更新」，展开显示 Host 说明与「官方说明」
- [x] 4.3 `i18n-messages.ts` 中英文文案；布局与播报单元测试
  - 新增 7 条字典项；`operation-error.ts` 为应用内置 CLI 的 Host 说明加英文模式；`tests/cli-update-layout.test.ts` 新增中英文播报断言；Client 三个测试文件 381 项通过

## 5. 文档与规格 〔产品｜2h｜前置 4〕

- [x] 5.1 README、`doc/feature-details.md`、`doc/design.md` 中关于手动更新分组的描述同步
  - `doc/feature-details.md` 第 69 行、`doc/design.md` 分区说明已改为六组并说明新分组；README 只写「检查、全部更新」等概括，没有分组描述，不需要改
- [x] 5.2 `corepack pnpm spec validate v0.9.4-cli-update-windows-misreport-leeyl --strict` 与 `corepack pnpm spec:check`
  - 变更严格校验通过；`spec:check` 脚本内部调用裸 `pnpm`，本机 shell 没有，改用等价 `corepack pnpm exec pmspec validate --all --strict --no-interactive`（结果见 6.1）

## 6. 验收 〔测试｜4h｜前置 4〕

- [x] 6.1 自动检查：关联单元测试、`pnpm typecheck`、`pnpm lint`（error 为 0、无新增 warning）、`pnpm format:check`、`pnpm build:preview`
  - `corepack pnpm typecheck` 通过；`corepack pnpm lint` 0 error，334 warning 均不在本次改动行（逐行比对 `git diff -U0 main`）
  - `corepack pnpm build:preview` 通过，隔离包 `.cache/preview-package`
  - 全量 `corepack pnpm test`（2026-11-24）：367 文件通过、1 失败、4 跳过；9058 项通过、1 失败、15 跳过。唯一失败是「持续有真实字节仍受两小时总预算约束」，与本次改动无关（下载代码与该测试文件未改，11-17 在 main 上已记录同一偶发失败），单独连跑 3 次均通过
  - `corepack pnpm exec pmspec validate --all --strict --no-interactive`：37/37 通过
  - `pnpm format:check` 未全部通过：被标记的已改动源码与测试文件在 main 上本就不符合 Prettier（逐个用 `git show main:<文件> | prettier --check` 核对），按仓库规则不整文件重排；改动前合规的 `tests/cli-update-layout.test.ts` 与新增测试已格式化；新规格文件沿用仓库规格的标题空行风格，未格式化
- [x] 6.2 Windows 实机：OpenCode、Qoder、Qoder CN、TRAE CN 未安装时进入「未安装」；MSIX 版 Codex 进入「由原渠道管理」并显示「随 Codex 应用更新」；缓存记录与界面一致
  - 2026-11-24 远端 Windows，用户选定隔离 web profile：Desktop 自带 `dsh.cmd --profile web`，临时 HOME/USERPROFILE/DSH_HOME/APPDATA/LOCALAPPDATA/TEMP 放在远端 `%LOCALAPPDATA%\cliworker-now-remote\2026-11-24-v094-cli-update\`，进程 PATH 去掉 npm/Qoder/TRAE/OpenCode 目录；未动真实 Desktop 与账号。证据在 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-11-24-v094-cli-update-windows/`（`run1/` 首轮，`run2/` 修复后复验，`run3-absent-recorded/` 沿用旧 profile 的移除 PATH 轮，`out/` 全新 profile 的移除 PATH 轮；邮箱已脱敏，token 未落盘）
  - 首轮（包 `dsh-cliworker-now-50cdaa8.tgz`，sha256 `44f39fd6…`）：在「CLI 连接 → Codex → 高级设置」把路径设为 `C:\Program Files\WindowsApps\OpenAI.Codex_26.1117.4957.0_x64__2p2nqsd0c76g0\app\resources\codex.exe`，「检查更新」后该行进入「由原渠道管理」，显示「0.171.0-alpha.13 · 随 Codex 应用更新」，无箭头、无 WinGet 字样、无「更新」按钮，展开为「此 CLI 随 Codex 应用更新，请在应用内或应用商店更新。」与「官方说明」；但缓存残留上次 npm 比较的 `latestVersion: 0.172.0`，按 3.3 补修
  - 修复包（`dsh-cliworker-now-fix1.tgz`，sha256 `2efa043e…`）装到同一 profile、确认已部署代码含修复后再次检查：Codex 缓存只剩 `currentVersion: 0.171.0-alpha.13`、`source: desktop-app`、`group: channel`、`reason: APP_MANAGED`，没有目标版本字段
  - 隔离环境变量挡不住插件从注册表重读用户 PATH。经用户同意，临时移除 HKCU\Environment\Path（REG_SZ）中 8 个 CLI 目录：原值（2170 字节，sha256 `57062367…`）先备份，脚本退出时自动逐字写回并核对一致。两轮恢复均 `equal: true`、条目数 34；备份与恢复脚本在 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/backup/2026-11-24-v094-user-path/`
  - 沿用旧 profile 的一轮里四项仍被找到：前几轮已记下它们的真实路径，插件按记录直接找到，属正确行为，不作为证据
  - 全新 profile、PATH 已移除的一轮（修复包）：Qoder、Qoder CN、TRAE CN 进入「未安装」，缓存 `installed: false`、`group: notInstalled`、`reason: NOT_INSTALLED`，连接页同样显示「未安装」；「检查失败」只有 Hermes（读不出版本，与本次无关），播报「检查完成：3 个可更新，7 个由原渠道管理，1 个检查失败」。Codex 未设路径，由插件经 Appx 查询自动选中应用包内 `codex.exe`，进入「由原渠道管理」、`APP_MANAGED`，与 issue #19 报告的情形一致
  - OpenCode 在这台机器上装有 OpenCode Desktop，插件找到其内置的 `%LOCALAPPDATA%\Programs\@opencodedesktop\resources\opencode-cli.exe`（2.0.26），归「由原渠道管理」（未识别安装方式），属真实安装。OpenCode 确认缺失的情形与另外三项同走 `WindowsCliNotFoundError`，只有 2.3 的模拟覆盖
  - 远端 Host 每轮都由停止脚本结束，子进程无残留、19505 无监听；核对无进程占用、PATH 备份已恢复后，删除远端临时目录（423 MB），本机测试目录保留作证据
- [x] 6.3 macOS 回归：「更新 CLI」页分组与播报正常，npm、Homebrew、自带更新的 CLI 行为不变
  - 2026-11-24 本机：Desktop 自带 `dsh --profile web`，`DSH_HOME`、`DSH_AGENTS_HOME` 指向临时目录、HOME 保持真实（来源识别依赖真实安装路径），装修复包 `dsh-cliworker-now-fix1.tgz`（sha256 `2efa043e…`）；未动正在运行的 Desktop 与其 profile，只读取 Desktop 0.9.3 现有缓存作基线。证据在 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-11-24-v094-cli-update-macos/out/`
  - 点「检查更新」后 17 个 CLI 的分组与来源和 0.9.3 基线逐项一致：Codex 官方安装器、Claude Code Homebrew、OpenCode 与 CodeBuddy npm、Antigravity/Kimi/MiMo/Grok/OMP/Pi/Hermes/Qoder/Qoder CN/TRAE CN 自带更新、ZCode 与 WorkBuddy CN 桌面应用、WorkBuddy 未安装；没有「需要手动更新」「由原渠道管理」行
  - 播报「检查完成：13 个可更新」，导航徽标 13，分区为「可更新 13」「已是最新 3」「未安装 1」「下载设置」；未点任何「更新」
  - 浏览器控制台只有热启用时一次 `SlotAssemblyError`（`root-recovery.ts` 已说明并恢复的已知情况），页面随后正常
  - 观察（未查，与本次改动无关的代码路径）：检查完成后页头按钮仍显示「正在检查」并禁用，Windows 隔离环境同样出现
  - Host 正常退出、19515 无监听、无残留进程；隔离 DSH_HOME（174 MB）与测试包副本已删除

## 归档

- 2026-11-24 `pmspec archive --yes`：新增 1 条、修改 3 条需求并入 `openspec/specs/cli-update/spec.md`。合并后「「更新 CLI」设置页入口与分区」「安装来源识别与更新计划」正文超过 500 字，`validate --all --strict` 报错；拆出「「由原渠道管理」行与检查播报」「外部包管理器安装的版本比较」两条（原「播报分别统计」「WinGet 安装」场景随之移入，补「展开由原渠道管理的行」场景），主规格与本归档的增量规格同步修改，内容不变。之后 `pmspec validate --all --strict` 36/36 通过
- 测试目录：删除 Windows 测试目录里两个可由提交重建的 tgz（哈希已记在 6.2），其余脚本、截图与记录留在 `cliworker-now-test/test/2026-11-24-v094-cli-update-windows/` 与 `…-macos/` 作证据；PATH 备份副本留在 `cliworker-now-test/backup/2026-11-24-v094-user-path/`
- 面板：交付物链接改指归档路径须等推送到 GitHub 后再同步

## 跟进

- 随 v0.9.4 发布后，在 issue #18、#19 回复修复版本与验证结果，经用户同意后关闭
  - 2026-12-01 用户同意后，在 #18、#19 回复 v0.9.4 修复说明与 Windows 实机验证范围，以 completed 关闭
