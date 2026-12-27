# Tasks

测试目录：`cliworker-now-test/test/2026-12-27-dsh-040rc1-adapt/`；实施 worktree：`cliworker-now-test/test/worktrees/2026-12-27-dsh-040rc1`。

## 1. SDK 比对与插件适配 〔后端｜6h〕

- [x] 1.1 记录 v0.9.8 在官方 0.4.0-rc.1 上的实际表现，作为适配前对照。
  - 官方 npm `dsh` 0.4.0-rc.1、隔离 `HOME`/`DSH_HOME`：安装退出 0（pnpm 列出 39 项 peer，由宿主在 profile 之外提供，0.9.9 同样列出 41 项，不代表不兼容）；6 个组件均为运行中，主界面与 CLI Worker 入口正常，Host 日志与控制台无错误。未在该环境派遣、停止或查看统计。
- [x] 1.2 逐篇对照升级指南并比对插件用到的宿主包，列出影响结论。
  - 57 篇中文指南、83 个相关包逐项比对，结论见 design；逐条依据在 `sdk-compare/report.md`。
- [x] 1.3 升级 DSH 依赖与 Cordis 配套包，冻结安装与 peer 检查通过。
  - 50 个直接依赖锁定 0.4.0-rc.1，无 overrides；锁文件 1,099 → 1,102 项，非 DSH 仍为 716 项，其中 Pi 三包因上游要求升到 1.12.0；`pnpm peers check` 无冲突。提交 `d84b9893`。
- [x] 1.4 修改受影响的源码并补回归用例。
  - 8 个源码文件；新增 8 条回归用例。

## 2. 随包四包与构建目标 〔前端｜5h〕

- [x] 2.1 迁移补丁到官方 tag `dsh-v0.4.0-rc.1`，重建四包并设为默认 vendor 目标。
  - 提交 `12a2e902`；旧补丁 2 个文件冲突，52 个补丁文件中 7 个改写语义；补丁 SHA-256 `5b87f908…a1ca`；245 个继承文件与官方 npm 包逐字节一致。
- [x] 2.2 四包官方测试在原版与补丁版上逐例对照。
  - 原版 130 文件 2,277 例、补丁版 136 文件 2,422 例全过，新增 145、消失 0。typecheck 5/5、build:check 2/2 用上游本地默认编译器 tsrs；CI 用的 TypeScript 7.1.2 首轮因内存不足被终止，后补跑为增量结果，不作为独立证据。

## 3. 集成与验收 〔测试｜5h｜前置 1,2〕

- [x] 3.1 类型检查、lint、隔离构建与全量 Vitest。
  - 2026-12-27 提交 `3d2cd545`：全量 Vitest 380 文件通过、4 跳过，9,485 通过、18 跳过、0 失败（`logs/vitest-full-final.log`）；typecheck 通过；lint 0 error / 332 warning；规格严格校验 39/39。隔离构建在版本号改动后通过，分支修复后只做了正式构建。
- [x] 3.2 独立复核。
  - Codex gpt-6.3-astra high 只读复核，1 条 P1：子会话归档等待工作区写队列可死锁。已改为后台归档，补 2 条用例，旧代码上均失败、修复后通过；关联 5 文件 119 通过、1 跳过。修复后未再复核。
- [x] 3.3 隔离 Web 宿主加载核对。
  - 隔离构建包 `pkg/dsh-cliworker-now-0.9.9.tgz`，官方 dsh 0.4.0-rc.1：6 个组件运行中，面板与设置弹窗正常，Host 日志无错误。热停用、启用三轮均恢复；停用 0 次、启用 1 次 `session-maybe` 异常，与 v0.9.6 记录的已知限制相同。未在此环境派遣。
- [x] 3.4 Mac Desktop 0.4.0-rc.1：加载、派遣、续聊、停止。
  - 第一轮（`eb497ad9`，报告 `desktop-mac/report.md`）：6 组件运行；Codex 派遣与续聊产物 `codex.txt` 为 first、second；「询问」档审批只在主对话出现，拒绝后无文件，允许一次后 `ask.txt` 为 ask；Antigravity 停止 2.242 秒显示已停止，未续派，无 `late.txt`；命令菜单、归档与取消归档通过。被停止的 Worker 无 Token 用量。
  - 第一轮分支失败：`/fork` 后报 `MODEL_SWITCH_COMPACTION_FAILED`，根因见 design，修复提交 `3d2cd545`，新增用例在旧代码上失败、修复后通过。
  - 第二轮（`3d2cd545`，`desktop-mac/round2/report-2.md`）：从最新轮、从分支再分支、从较早一轮分支均创建成功并能续聊，`fork.txt` 内容核对为 fork；源 Worker 独立续聊。发现分支丢失「询问」档，修复提交 `5ebd7937`，新增 4 条用例；全量 9,489 通过、18 跳过、0 失败，lint 0 error。
  - 第三轮（`5ebd7937`，`desktop-mac/round3/report.md`）：新分支 `rc040-fork-4` 显示「询问」，落盘 `level: ask`；写工作区外文件先出现审批，拒绝后文件不存在。
  - 当时发现的小问题（`/fork` 文字残留、切换列表 Token 为 0）在 3.5 修复；被停止的 Antigravity Worker 原始记录里没有用量回执，不显示 Token 属实。
  - 未验证：分支修复没有独立复核；Windows Desktop、Codex 与 Antigravity 之外的真实 CLI 在 0.4.0-rc.1 上未跑，留到发布验收。
  - 清理：`rc040/`、`outside/` 测试文件已删，工作区原有 61 个文件哈希不变，Desktop 已正常重启；测试对话「派遣 RC040 创建指定文件」保留在 Desktop。
- [x] 3.5 修复命令文字残留与子 Agent 列表 Token 为 0。
  - 提交 `bec0d5c6`，根因与取舍见 design。`/fork`、`/goal`、`/feedback` 三条清字用例在旧代码上失败、修复后通过；另补用量汇总、列表数据源用例。
  - 随包只有 ui-session、ui-subagent 两个 `client.js` 变化，补丁 SHA-256 `22082136…d35e`；补丁版四包官方测试 152 文件 2,689 例全过，typecheck 5/5、build:check 2/2，补丁可应用到官方源码。
  - 全量 Vitest 9,496 通过、18 跳过、1 失败：`agy-windows-account` 断言路径不含 `token`，而 worktree 目录名含该词；同一提交在主检出单跑 25/25 通过。typecheck 通过，lint 0 error / 332 warning，规格 39/39。
  - Mac Desktop 第四轮（`bec0d5c6`，`desktop-mac/round4/report.md`）：切换列表 rc040 258K、fork-2 315K、fork-2-fork-1 343K、fork-3 97.2K、fork-4 313K，与 Worker 落盘用量一致；无用量的 fork-1、fork-5、rc040late 不显示；活动列表悬停卡片 258K、343K。`/fork` 回车与「目标」菜单点击后输入框均为空。未调用模型。
  - 未验证：`/feedback` 未在 Desktop 点击；只提供单次运行用量的 CLI 未在 Desktop 核对；Windows Desktop 未测。
- [x] 3.6 发布前独立复核分支、命令文字与列表 Token 的改动。
  - 第一轮（Codex gpt-6.3-astra high，只读）：`ba7d651d`、`3d2cd545`、`5ebd7937` 未发现问题；`bec0d5c6` 有 3 条 P2、1 条 P3，均已修复，提交 `5235ec3e`，各补用例。
  - 第二轮复核 `5235ec3e`：常规路径成立，剩余 4 条少见情况记入 design 已知限制，不改代码。
- [x] 3.7 修复派遣识别把「不要改用其他 CLI」当成未知 CLI。
  - 发布验收在 Windows Desktop 发现，v0.9.8 同样存在；提交 `4ad7bac4`，新增 11 条用例中 10 条在旧代码上失败、修复后通过，关联 7 文件 284 通过。
  - Mac Desktop 原句复测：直接弹出 Codex 选型卡片，`rc099/route.txt` 内容为 route-ok（`desktop-mac/routing/report.md`）。
- [x] 3.8 发布验收：自动检查、打包、Mac Desktop。证据在 `cliworker-now-test/test/2026-12-27-v0.9.9-release/`。
  - 当时的候选包由 `71760bd7` 构建（后由 3.11 的 `f6ebbf7d` 包取代），1,459 个文件，SHA-256 `856137df…bae5`，敏感内容扫描为空；官方 dsh 0.4.0-rc.1 隔离 profile 安装后逐字节一致，宿主启动正常。与实测所用的 `485a8fc0` 包只差 `lib/index.js`、`lib/types/host/routing.js`、`lib/types/host/storage.js` 及其 map，`lib/client.js` 逐字节相同。
  - `4ad7bac4` 全量 Vitest 三分片：9,509 通过、18 跳过、3 失败。两条 ZCode 大快照用例因夹具 600 毫秒时限失败（空闲时缩到 300 毫秒可复现同样报错，放宽到 5 秒通过），已放宽；一条 WorkBuddy 用例随机失败，查明是模拟 CLI 的 stdin 与就绪 socket 竞态（加压 912 次失败 6 次，修正夹具后 936 次全过，`58910b4a`）。`71760bd7` 全量 9,515 通过、18 跳过、0 失败。typecheck、lint 0 error、规格 39/39、`git diff --check` 通过。
  - Mac Desktop（`485a8fc0`，`desktop-mac/report.md`）：6 组件运行、18 个 CLI 列出；旧 Worker 列表 Token 为 15.5K、22.2K、15.7K、42.6K，与运行记录一致，无用量的不显示；`/goal`、`/feedback` 打开后输入框清空；Codex 派遣与续聊产物为 first、second。主对话模型请求两次连接错误，自动重试恢复。
  - Mac 大项目并行（`485a8fc0`，DSH 0.4.0-rc.1，`desktop-mac/parallel/report.md`）：1.2 GB、21,002 个文件，豆包在主目录写约 4 分钟，CodeBuddy 副本 16 秒建成并先完成；合并后两边改动、24 行日志和删除均正确，1.2 GB 文件哈希不变。测试后开关恢复关闭，合成数据已删，工作区原有 59 个文件哈希不变。
- [x] 3.9 发布验收：Windows 远程检查与 Desktop 实测。
  - 远程检查在 `485a8fc0` 上通过（运行 `c6991ec0`，32 文件，1,060 通过、8 跳过），`71760bd7` 尚未重跑。
  - Windows Desktop 装入 `485a8fc0` 候选包，1,459 个文件哈希一致，profile 已备份；6 组件运行、旧会话可打开、`/goal` 正常、无用量 Worker 不显示 Token、Codex 派遣完成。
  - 续聊发送后测试机失联约一小时，与插件无关：系统日志 13:28:29 记录进入现代待机，原因为 Sleep Button。待机期间短暂联网时续聊自动完成，`rc099w/codex.txt` 为 first、second 两行，Worker 状态 completed。
  - `71760bd7` 候选包：原句派遣直接派出 Codex，`route.txt` 为 route-ok；Antigravity 派遣 `agy.txt` 为 agy-ok；停止执行中的 `ping` 后显示「已停止」，无残留进程。执行 `ping` 时没有审批也没有沙箱，见 3.11。
  - 最终安装包（`f6ebbf7d`）：1,459 个文件哈希一致，v0.9.9 的 6 个组件运行中，旧会话与 Worker 可打开。远程检查运行 `fd168bcf` 通过，32 文件，1,065 通过、8 跳过、0 失败。
  - 清理：`rc099w/` 已删，工作区原有 19 个文件哈希与基线一致；Desktop 保持运行，电源设置未改。测试对话「派 Codex Worker 创建文件」保留。
  - 未验证：文件派遣与续聊没有在 `f6ebbf7d` 包上重跑（与 `71760bd7` 包只差 `lib/native-agy.mjs`）；拒绝审批的路径未在 Windows 实测；Windows 上没有用真实 CLI 跑大项目并行。
- [x] 3.10 修复另一 Host 正在写 `host.lock` 时误报「Invalid store lock」。
  - 验收全量测试中随机失败一次后查明：获锁方先建空文件再写内容，竞争方读到空文件。互斥未被破坏，只是提示错误。提交 `71760bd7`，新增 3 条用例，其中 2 条在旧代码必现失败；修复后加压 18 轮通过。
- [x] 3.11 修复 Antigravity 1.6 无终端沙箱时被误判为有沙箱。
  - Windows 11 23H2（22631）与 agy 1.6.3 实测发现：警告改为 `--mode auto is not available: sandboxing on Windows requires Windows 11 24H2 or later …`，旧正则不匹配，命令带 `--dangerously-skip-permissions` 执行。v0.9.8 同样存在。
  - 提交 `3ed2645d`、`b6007c4a`、`fa77d303`：只有明确证据才判定有沙箱，未读完、过晚或认不出的警告一律逐条审批。Codex gpt-6.3-astra high 三轮只读复核，前两轮各 5 条均已修复，第三轮未发现问题。
  - 最终安装包由 `f6ebbf7d` 构建，1,459 个文件，SHA-256 `b9bb46e4…500a`；官方 dsh 0.4.0-rc.1 隔离安装逐字节一致，宿主启动正常。全量 Vitest 9,537 通过、18 跳过、0 失败（分片 1 在 `f6ebbf7d`，分片 2、3 在只差一个测试文件的 `dc884699`）；typecheck、lint 0 error、规格 39/39。
  - Windows 最终包复测：时间线显示「agy 报告此主机没有终端沙箱，原生请求逐条经 DSH 审批」，审批卡片出现时没有 `ping` 进程，允许一次后 17:08:12 才启动；停止后状态 interrupted，`ping`、`agy` 进程为 0。
  - Mac 为 agy 1.6.4，有系统沙箱，探测无警告，行为不变。

## 4. 版本与文档 〔后端｜1h｜前置 3〕

- [x] 4.1 版本号改为 0.9.9，同步当前适配版本说明。
  - 6 处版本号、README 中英文徽章与要求、design 与协议说明已更新；「未发布」标记与下载链接已在发布前改好。
- [x] 4.2 合并到本地 main。
  - 已合并到本地 main；2026-12-27 用户批准发布后推送。
- [x] 4.3 推送 main、GitHub CI、标签 `v0.9.9` 与 GitHub Release。
  - 标签 `v0.9.9` 指向 `27eae0c9`，相对构建提交 `f6ebbf7d` 只改验收记录。
  - Windows native runtime（run 52091039953）通过：31 文件，1,041 通过、8 跳过。
  - Linux checks（run 52091039993）两次分别失败 53、57 例，其中「只有慢段重试」两次都失败、历次名单里没有；停在按事件循环次数等待的测试辅助函数，相关产品代码自 v0.9.8 未改。根因未验证完，用户明确不维护 Linux，停止排查。
  - Release 安装包重新下载后与验收包逐字节一致，SHA-256 `b9bb46e4…500a`。
- [x] 4.4 npm 发布与回读，更新 Release 正文的 npm 说明并归档。
  - 用户在浏览器完成登录与两步验证，2026-12-27 `npm publish` 退出 0，约 8 分钟后 registry 可查。`latest` 为 0.9.9，shasum `31bff1d1…82fa`、1,459 个文件，无 scripts；重新下载与验收包逐字节一致。
  - 适配测试目录 `cliworker-now-test/test/2026-12-27-dsh-040rc1-adapt/` 已从 12 GB 清到 115 MB，保留报告、截图、日志与安装包；删除前 53 项源码改动与仓库 `source.patch` 逐项一致。
  - 未做：从 npm `@latest` 实际安装到 profile（pnpm 11 默认等待新版本满 24 小时）。
