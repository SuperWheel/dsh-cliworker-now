# Tasks

## 1. SDK 来源、差异与依赖升级 〔后端｜6h〕

- [ ] 1.1 建立独立 worktree 与验收目录，固定 0.3.0-rc.2 官方 tag、npm 发布时间和本机 Desktop 版本。
  - 实施 worktree `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-14-dsh-030rc2-adapt`，分支 `dsh-030rc2-adapt`，基于 main `9e1ab7b4`；验收目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-dsh-030rc2-adapt`（0700）。
  - npm 0.3.0-rc.2 发布于 `2026-12-14T08:54:51.188Z`；Desktop Info.plist 为 0.3.0-rc.2。
- [ ] 1.2 逐包比较 rc.1 与 rc.2 的 npm 产物、源码与升级指南，判定插件需适配项。
- [ ] 1.3 记录升级前基线，DSH 开发依赖锁定 0.3.0-rc.2，同步锁文件与发布期限例外，按差异结论改插件源码。

## 2. 随包四包与构建目标 〔前端｜4h｜前置 1〕

- [ ] 2.1 在 0.3.0-rc.2 源码上迁移四包补丁，官方 typecheck、构建与包内测试通过。
- [ ] 2.2 新增 0.3.0-rc.2 构建目标并设为 `vendorDefault`，新增 `host-extensions/dsh-0.3.0-rc.2/`，更新 `runtime-host/` 与 manifest。

## 3. 主对话浮层被 Worker 面板遮挡 〔前端｜4h〕

- [ ] 3.1 查明「环境 / 子智能体」浮层「工作目录」提示被停靠 Worker 面板盖住的根因。
  - worktree `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-14-header-tooltip-overlay`，分支 `fix-header-tooltip-overlay`；验收目录 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-header-tooltip-overlay`（含用户截图 `user-report.webp`）。
- [ ] 3.2 修复并补回归测试：越界才处理，关闭浮层、隐藏面板、停用插件后还原，不影响「后台任务」菜单原修复。

## 4. 集成与验收 〔测试｜6h｜前置 1,2,3〕

- [ ] 4.1 合并两条分支，Node 24 下 typecheck、lint、格式检查、全量 Vitest 零新增失败，`pnpm build:preview` 通过。
- [ ] 4.2 隔离 `DSH_HOME` 启动 0.3.0-rc.2 Web 宿主，核对四包唯一来源、主界面、CLI Worker 面板与设置。
- [ ] 4.3 正式构建更新 Desktop 链接（确认无活动任务），Mac Desktop 0.3.0-rc.2 核对浮层提示完整显示，真实派遣、续聊与停止。

## 5. 收尾 〔后端｜2h｜前置 4〕

- [ ] 5.1 同步 README、设计与协议文档，版本号改为 0.9.7，补规格增量与设计说明。
- [ ] 5.2 本地提交；推送、标签、GitHub Release 与 npm 发布须用户当轮批准，记录未验证项后归档。
