# Tasks

测试目录：`cliworker-now-test/test/2026-12-23-dsh-030rc5-adapt/`；实施 worktree：`cliworker-now-test/test/worktrees/2026-12-23-v098-issues`。

## 1. SDK 比对与依赖升级 〔后端｜4h〕

- [x] 1.1 比对 rc.2 → rc.5 的 48 个直接依赖与 8 个间接包，确认是否影响插件接口。
  - 未发现需要改插件业务源码的变化；Chat 预设的工具白名单见 design。报告在 `sdk-compare/report.md`。
- [x] 1.2 升级 DSH 依赖与 Cordis 配套包，冻结安装、peer 检查、构建、类型检查、lint 通过。
  - 提交 `9004942b`；锁文件 1099 项，`pnpm peers check` 无冲突，没有 overrides；lint 0 error、332 warning（存量）。

## 2. 随包四包与构建目标 〔前端｜3h〕

- [x] 2.1 在官方 tag `dsh-v0.3.0-rc.5`（`42235f12…`）上重建四包，更新 `runtime-host/` 与默认 vendor 目标。
  - 提交 `c785f34b`；补丁 0 冲突；四包测试原版 2,248 例、补丁后 2,391 例全过（`four-packages/verification.md`）。

## 3. agy 升级到 1.6.3 〔测试｜2h〕

- [x] 3.1 Mac 1.6.1 → 1.6.3、Windows 1.5.9 → 1.6.3，均用 `agy update` 在原安装上更新，旧版已备份。
  - 备份：Mac `cliworker-now-test/backup/2026-12-23-agy-1.6.1-mac/`；Windows `%LOCALAPPDATA%\cliworker-now-remote\backup-agy-1.5.9-20261223\`。
- [x] 3.2 核对登录与模型目录。
  - Mac 为真实统一登录，Windows 为旧登录位置，插件读取均为已登录；模型列表正常，Windows 23 个。

## 4. 集成与验收 〔测试｜4h｜前置 1,2,3〕

- [x] 4.1 rc.5 依赖下全量 vitest。
  - 三分片合计 9,421 通过、18 跳过、0 失败（`logs/vitest-*.log`）。
- [x] 4.2 打包 `pkg/dsh-cliworker-now-0.9.8.tgz`（SHA-256 `4ef0f5e9…881a`，1,457 文件，源提交 `77cd0233`）。
- [x] 4.3 Mac Desktop 0.3.0-rc.5：主界面、面板、设置正常，四包各加载一次且为插件版本；agy 派遣、续聊、停止。
  - `rc035/agy.txt` 两行内容正确；三轮为同一原生会话；停止后 `sleep` 与 agy 进程均已退出，未生成后续文件；控制台无错误。证据 `desktop-mac/`。
  - 验收时 profile 链接临时指向实施 worktree，结束后已恢复指向主仓库。
- [x] 4.4 Windows Desktop 0.3.0-rc.5：安装 1,457/1,457 文件哈希一致；agy 派遣、续聊、停止。
  - `rc035w/agy.txt` 两行内容正确；停止后 `ping` 与 agy 进程数为 0；控制台无错误。证据 `desktop-windows/`。
- [x] 4.5 隔离 Web 宿主 rc.5 复跑 issue #23 主题共存对照。
  - 主题 0.23.5，七个状态与 rc.2 结果一致并通过校验（`2026-12-23-v098-issues/theme-web/rc5-final/`）。

未验证：除 agy 外的其他 CLI 未在 rc.5 上真实派遣；Windows 上的真实统一登录；官方 agy 未来版本。

## 5. 文档与收尾 〔后端｜1h｜前置 4〕

- [x] 5.1 同步中英文 README、`doc/design.md` 与宿主扩展协议文档的当前适配版本。
- [ ] 5.2 用户批准后合并 main、正式构建更新 Mac 链接、发布 Release 与 npm，并归档。
