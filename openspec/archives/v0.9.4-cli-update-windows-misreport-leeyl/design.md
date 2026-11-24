## Context

「更新 CLI」页的状态由 Host 检查服务（`src/host/cli-management/service.ts`）分两段写入：`local()` 识别安装并读取本地版本，`remote()` 查询发布源并比较版本。结果存入每台机器一份的持久化缓存（`cache.ts`，`entrySchema` 用 `z.enum(CLI_UPDATE_GROUPS)` 严格校验），Client 按分组排版（`cli-update-layout.ts`）和渲染行内文案（`cli-update-page.tsx`）。

两份 issue 暴露的是同一个问题：Host 把「无法判断」写成了「有问题」。#18 是探测器的「确认找不到」没有稳定标记；#19 是 `remote()` 在没有自动更新方法时提前返回，同时界面用一个「需要手动更新」承载了「确认有新版但插件装不了」和「插件根本没比较」两种含义。

## Goals / Non-Goals

**Goals:**

- 确认找不到入口时稳定归入「未安装」，真实故障仍是「检查失败」。
- 「需要手动更新」只表达用户需要动手；没比较过版本的行有独立分组，不宣称需要更新。
- 应用包内 CLI 与 WinGet 区分开。

**Non-Goals:**

- 不接入 Microsoft Store、WinGet、Scoop、Nix 的版本源。
- 不给外部管理器和应用包内 CLI 增加自动更新。

## Decisions

### 决定 1：在异常产生处加「未安装」标记，不放宽错误码判定

`WindowsCliNotFoundError` 增加 `readonly reason = 'not-installed' as const`，构造参数加入 `traecn`（显示名「TRAE CN」，消息保持「TRAE CN 未找到，请配置 traecnExecutable」）；`adapters.ts` 的 TRAE CN 缺失分支改抛该错误。检查服务与安装后复核沿用现有 `reason === 'not-installed'`，并补 `instanceof WindowsCliNotFoundError` 作为第二道判定。

备选：把 `CLI_INSTALLATION_UNAVAILABLE` 整体当作未安装。否决原因：该错误码还用于入口无法确认、跨变体、安装损坏，这些必须显示失败。

### 决定 2：新增分组 `channel`（「由原渠道管理」），不改 `manual` 的协议值

`CLI_UPDATE_GROUPS` 在 `manual` 与 `latest` 之间加入 `channel`。`manual` 保留给「已确认有更高兼容版本但插件不能自动安装」和「安装需要修复」；其余没有比较版本的情况进入 `channel`。原因值沿用 `UNSUPPORTED_MANAGER`、`UNKNOWN_INSTALLATION`、`NO_RELEASE_SOURCE`，应用内置 CLI 使用已定义但尚未使用的 `APP_MANAGED`。分类集中在 `service.ts` 的 `manualKind()`（repair / compare / channel）。桌面更新器报出的不可用原因里，只有 Host 自己抛出的「无法核实桌面应用目录或版本，请先修复原安装」算修复，留在 `manual`；其余官方源不可用的原因进入 `channel`。

备选 A：只把 `manual` 改名为「手动管理」。否决原因：真正有新版本的 pnpm/bun 行也会失去「需要更新」提示。
备选 B：所有渠道都比较上游版本。否决原因：WinGet、Scoop、Nix 清单常晚于上游，Store 版本源未核实，会造成新的误报。

### 决定 3：`/windowsapps/` 归为 `desktop-app`，内置 CLI 原因用 `APP_MANAGED`

`classifyInstallation` 中 `/windowsapps/` 不再归 winget，与 macOS `.app/Contents/` 一起归 `desktop-app`。`desktop-app` 且 `isDesktopCli(cli)` 为假（如 Codex）时，`updateProblem` 返回「随 <应用名> 更新」，`remote()` 发布 `channel` + `APP_MANAGED`。ZCode、WorkBuddy 的桌面更新路径不变。

### 决定 4：pnpm、bun 先比较 npm 发布源

`remote()` 对 `pnpm`、`bun` 来源且该 CLI 有 `spec.npm` 时，以 `source: 'npm'` 调用 `releases.query`（避免落到 `NATIVE_RELEASES` 分支），用 `latestCompatible` 与 `updateAvailable` 比较：有更高兼容版本发布 `manual` 并带 `latestVersion`、`latestCompatibleVersion`；否则发布 `latest`。查询失败沿用现有 `RELEASE_UNREACHABLE` 处理。`planCliOperation` 仍拒绝为这些来源生成计划。

### 决定 5：旧缓存在 Host 读取时迁移

缓存加载后，对 `group: manual` 且原因属于 `UNSUPPORTED_MANAGER`、`UNKNOWN_INSTALLATION`、`NO_RELEASE_SOURCE`，并且没有高于 `currentVersion` 的 `latestCompatibleVersion` 的行，改写为 `channel`。来源为自带更新、官方安装器、npm、Homebrew 的 `UNSUPPORTED_MANAGER` 行可能是需要修复的安装（Pi、TRAE 通道），保持原样等下次检查；桌面应用行只要记录过目标版本就保持原样，因为应用版本格式与 CLI 版本不同。Client 不做兼容分支，避免两处规则分叉。降级到 0.9.3 时 `channel` 无法通过旧版 schema，旧版会丢弃整份缓存并重新检查，不会报错。

## Risks / Trade-offs

- [其他 CLI 也从应用包目录被选中] → 它们修复前同样不能自动更新，变化只是文案与分组，不会多出更新动作。
- [协议枚举新增值] → Host 与 Client 同包发布；用 Client 布局与播报的单元测试覆盖新分组。
- [Windows 实机条件] → 需要远端 Windows 机器上四个 CLI 未安装、MSIX 版 Codex 已安装；条件不全时在 tasks.md 写明未验证项。

## Migration Plan

升级后首次加载按决定 5 迁移缓存；下一次「检查更新」写入新结果。无需用户操作，无需数据清理。
