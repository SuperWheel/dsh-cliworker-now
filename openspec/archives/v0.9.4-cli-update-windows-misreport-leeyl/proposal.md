## Why

2026-11-23 GitHub issue [#18](https://github.com/SuperWheel/dsh-cliworker-now/issues/18)、[#19](https://github.com/SuperWheel/dsh-cliworker-now/issues/19) 报告「更新 CLI」页在 Windows 上的两类误报：没有安装的 OpenCode、Qoder、Qoder CN、TRAE CN 被列为「检查失败」；Codex 桌面应用（MSIX）包内的 `codex.exe` 被当成 WinGet 安装，没有查询发布源就被列为「需要手动更新」。用户刚装好或已是最新时也会看到失败和更新提示，只能自己判断真假。

面板需求：REQ-0142（目标版本 0.9.4，P1）。背景、证据和需求明细见 PRD `doc/prd/2026-11-24-v0.9.4-cli-update-windows-misreport-PRD.md`，面板快照见 `pm.prd`（`doc/prd/2026-11-24-v0.9.4-REQ-0142.md`），这里不重写。2026-11-24 已在 main（`2e41cfc`）上逐条核对两份 issue 的根因：

- #18：`WindowsCliNotFoundError`（`src/host/windows-cli-installation.ts:31`）没有 `reason: 'not-installed'`；TRAE CN 的缺失分支（`src/host/adapters.ts:685`）抛的是父类 `WindowsCliInstallationError`。检查服务（`src/host/cli-management/service.ts:265`）和安装后复核（`src/host/cli-management/install.ts:78`）只把 ENOENT、ENOTDIR、SUBPROCESS_EXECUTABLE_NOT_FOUND 和 `reason === 'not-installed'` 当作未安装。
- #19：`classifyInstallation` 把路径含 `/windowsapps/` 的入口归为 winget（`src/host/cli-management/identity.ts:97`）；`remote()` 遇到没有自动更新方法或存在 problem 时直接发布 `manual` 并返回，不查发布源（`service.ts:273` 起）；界面把 `manual` 固定显示为「需要手动更新」（`src/shared/cli-management.ts` `cliUpdateGroupLabel`）。未识别安装方式、ZCode 插件私有 runtime、macOS Codex.app 内置 CLI、查不到可用官方工件的桌面应用也走同一条路径。

成功指标：issue 报告机器上的误报行数，基线 5（4 行检查失败加 1 行需要手动更新），目标 0。

## What Changes

- Windows 探测器确认找不到入口时统一抛带 `reason: 'not-installed'` 的 `WindowsCliNotFoundError`，覆盖 TRAE CN；检查服务与安装后复核据此归入「未安装」。`CLI_INSTALLATION_UNAVAILABLE` 的其他用途（入口无法确认、跨变体、安装损坏）继续显示「检查失败」。
- `/windowsapps/` 下的入口识别为桌面应用内置 CLI（`desktop-app`），不再归为 winget；没有插件自动更新方法的桌面应用内置 CLI 使用原因 `APP_MANAGED`，行内写「随 <应用> 更新」。
- 新增更新分组「由原渠道管理」（协议值 `channel`）：没有比较版本、插件无法判断是否需要更新的已安装 CLI 进入该分组，不使用「需要更新」字样，不显示目标版本箭头和「更新」按钮。
- 「需要手动更新」（`manual`）只保留两类：已查到更高的兼容版本但插件不能自动安装；安装需要用户修复。
- pnpm、bun 全局安装与 npm 共用发布源，检查时查询 npm 发布源并比较版本。
- 0.9.3 留下的 `manual` 旧缓存按新规则迁移；检查完成播报、导航徽标、中英文文案同步。
- **BREAKING（协议内部）**：`CLI_UPDATE_GROUPS` 新增 `channel`。Host 与 Client 同包发布，不影响外部调用方。

## 范围外事项

- 不查询 Microsoft Store、WinGet、Scoop、Nix 的版本源：清单常晚于上游，Store 版本源没有核实过的公开接口。
- 不为 WinGet、Scoop、Nix、pnpm、bun、应用包内 CLI 增加插件自动更新：已有安装只在原安装上更新，插件不另装一份。
- 不调整账号页已正确的未安装判定，不处理 Linux CI 已知失败用例。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `cli-update`：新增「Windows 确认找不到入口归入未安装」；修改「手动更新原因与桌面应用版本」「「更新 CLI」设置页入口与分区」「安装来源识别与更新计划」三条需求。

## Impact

- Host：`src/host/windows-cli-installation.ts`、`src/host/adapters.ts`（TRAE CN 缺失分支）、`src/host/cli-management/identity.ts`、`planner.ts`、`service.ts`、`install.ts`、发布源查询（pnpm/bun 走 npm 源）、持久化状态迁移。
- 共享协议：`src/shared/cli-management.ts`（分组枚举、分组标签、原因）。
- Client：`src/client/cli-update-layout.ts`（分组顺序、播报、徽标）、`src/client/cli-update-page.tsx`（行内文案、展开内容）、`src/client/i18n-messages.ts`。
- 文档：`openspec/specs/cli-update/spec.md`（归档时合并）、README、`doc/feature-details.md`、`doc/design.md` 中的分组描述。
- 安装入口、权限、Worker 派遣不受影响。
