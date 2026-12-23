# Tasks

## 1. 根因核实 〔后端｜2h〕

- [x] 1.1 读取 issue #22、#23，核对 agy 1.6.1 的登录槽位规则。
  - 本机 agy 1.6.1 反汇编与隔离 `HOME` 假令牌运行结果一致，见 design.md；本机钥匙串只有旧条目（仅查存在性，未读内容）。
- [x] 1.2 核对 `dsh-claude-style` 0.23.5 的座位判断与宿主 SlotCore。
  - npm 包 `lib/client.js` 中 `aA()` 只看首项 `priority !== 0`；主题不登记座位，直接改 DOM。

## 2. Antigravity 登录槽位 〔后端｜4h｜前置 1〕

- [x] 2.1 Host 按标记文件选择槽位，Windows、macOS、Linux 读取对应凭据与令牌文件。
  - `599a0cde`、`e5388f1c`；三平台共用 `agyLoginSlots`，读完再核对一次标记，期间切换则按读取失败处理。
- [x] 2.2 补三平台自动化用例：统一登录、残留凭据、未启用、绑定不变、标记不可读。
  - `tests/agy-login-slots.test.ts` 覆盖三平台；读取期间切换槽位的用例修复前失败、修复后通过。

## 3. 模型座位按需代理 〔前端｜3h｜前置 1〕

- [x] 3.1 模型代理改为引用计数登记，普通会话不登记，Worker 会话行为不变。
  - `e9ccc9c2`、`e5388f1c`；右侧栏收起时释放；权限与规划插件都停用时退回常驻代理。
- [x] 3.2 补用例：普通会话、打开、离开、原生座位更替、停用清理。
  - `tests/harness-native-controls.test.tsx`；收起与插件停用两条用例修复前失败、修复后通过。

## 4. 验证 〔测试｜4h｜前置 2,3〕

- [x] 4.1 独立复核、typecheck、lint、格式、关联回归与 `build:preview`。
  - Codex 6.3 astra high 独立复核提出 3 条，逐条核对源码后均成立，已在 `e5388f1c` 修复；修复后未再做第二轮独立复核。
  - 最终代码全量 vitest：9,417 通过、18 跳过、0 失败；typecheck 通过；lint 0 error、332 warning（与 main 相同）；`build:preview` 通过。
  - 验收目录 `cliworker-now-test/test/2026-12-23-v098-issues/`；包 `pkg/final/dsh-cliworker-now-0.9.8.tgz`，SHA-256 `229067389cb84791c05456aa852fd9f158674a3324fb925f36ae82f76605e2ef`。
- [x] 4.2 Windows 实机核对统一凭据读取与 agy 1.6.1 的槽位选择。
  - 官方 agy 1.6.3 在 Windows 测试机的四种槽位状态见 design.md。
  - 0.9.8 的 Host 源码在同一机器桌面会话运行（隔离 `USERPROFILE`、假统一凭据，用后删除）：无标记读旧登录；有标记且统一凭据缺失判未登录；有标记加统一凭据判已登录并绑定；无标记时忽略统一凭据。结果见 `windows/host-e2e-result.txt`。
  - 0.9.8 包装入 Windows Desktop 0.3.0-rc.2：1,457 个文件哈希一致；设置页 Antigravity（已装 1.5.9，旧槽位）仍为已登录，模型与强度可读；Worker 会话的模型控件在收起、展开后正常。
  - Mac 真实统一登录下的识别、派遣、续聊、停止已在 `v0.9.8-dsh-030rc5-adapt-leeyl` 通过；Windows 真实统一登录未验证。
- [x] 4.3 隔离 Web 同时启用 `dsh-claude-style` 0.23.5，核对普通会话与 Worker 会话的模型座位。
  - DSH 0.3.0-rc.2、主题 0.23.5、无头 Chromium。0.9.7 复现：普通会话主题按钮 0 个，关闭 Worker 面板后仍为 0。
  - 0.9.8：普通会话 1 个；Worker 全屏与停靠时显示 CLI 模型；收起右侧栏、关闭面板后恢复 1 个；控制台无错误。截图在 `theme-web/baseline/` 与 `theme-web/phase2/`。
  - Worker 记录与模型目录为模拟数据；DSH 0.3.0-rc.5 已复跑通过；issue 报告者所用的 0.3.0-rc.4 未单独测。

## 5. 收尾 〔后端｜1h｜前置 4〕

- [x] 5.1 版本号改 0.9.8，同步 `doc/` 与使用说明。
  - `3c296644`。
- [x] 5.2 发布时更新 README 备用下载链接与 AGENTS.md「最新发布版本」。
  - 用户 2026-12-23 批准合并并发布；发布过程记入 `v0.9.8-dsh-030rc5-adapt-leeyl`。
