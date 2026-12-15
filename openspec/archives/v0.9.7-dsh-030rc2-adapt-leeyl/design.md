# Design

## Context

沿用 0.3.0-rc.1 适配（`openspec/archives/v0.9.6-dsh-030rc1-adapt-leeyl/`）的构建目标、随包四包与 vendor 流程。

| 官方版本   | npm 发布时间（UTC）        | 官方 tag          | Git commit                                 |
| ---------- | -------------------------- | ----------------- | ------------------------------------------ |
| 0.3.0-rc.1 | `2026-12-12T11:59:11.336Z` | `dsh-v0.3.0-rc.1` | `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87` |
| 0.3.0-rc.2 | `2026-12-14T08:54:51.188Z` | `dsh-v0.3.0-rc.2` | `3c8592f5417a5cb74e52832ac656260f3a3b58ee` |

rc.2 tag 是 rc.1 tag 的后代，区间 68 个提交、4,112 个文件（+19,767 / −56,664）；主会话以 `git ls-remote` 复核 tag 指向。本机 Desktop Info.plist 为 0.3.0-rc.2。取证报告 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-dsh-030rc2-adapt/sdk-compare/report.md`（SHA-256 `85320c1570170d33d6c3c7bebb16ade8fc748866591b82e459887f66ccdc68f9`），98 个 tarball 的 SHA-512、SHA-1 与字节数复验一致。

### 0.3.0-rc.1 → 0.3.0-rc.2 差异结论

| 核对面                                   | 结论与依据                                                                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 依赖图                                   | 48 个直接依赖均存在，精确升级；上游退役的间接包 `dsh-cua-bundle` 移出锁文件与发布期限例外（插件未直接引用）。非 DSH 的 716 项名称与版本不变 |
| 工具注册、PTC、子 Agent、会话存储        | 接口未变：`dsh-tools` 只改注释链接，`dsh-subagent` 无运行代码变化，SessionData、写租约与恢复接口不变                                        |
| Gateway、Remote、ui-slots、ui-primitives | 运行文件与导出未变                                                                                                                          |
| 四个随包界面包                           | session、subagent 仅版本号变化，conversation 改 README，chat 改两处注释；rc.1 补丁 52 文件直接应用、0 冲突                                  |
| Desktop 加载                             | profile 新增旧 CUA 迁移；overlay 顺序、bundle 加载与插件入口契约不变                                                                        |
| Node、Cordis、React                      | 不变                                                                                                                                        |

未发现需要改插件业务代码的破坏性变化。

### 工作目录提示被 Worker 面板遮挡

DSH 0.3.0-rc.2 的 `ProjectRow` 渲染工作目录 Tooltip 时未开启 portal（`Tooltip` 默认 `portal=false`，fixed 定位、z-index 100），提示因此留在主对话 `data-chat-aside` 的 sticky 层叠上下文里（z-index 9）。右栏 DockKit 停靠层为 10、分隔条为 11，所以任何停靠右栏都会盖住提示；无插件的隔离 Web 中原生「工作区文件」栏同样遮挡。

## Goals / Non-Goals

- SDK、随包四包、默认 vendor 目标与当前适配版本说明对齐 0.3.0-rc.2，保留历史目标的校验能力。
- Worker 面板停靠时提示完整可见；不修改 DSH 核心，不接入 0.3.0 新功能，不处理 Worker 以外的原生右栏。

## Decisions

- 遮挡修复复用 `src/client/native-job-overlay.ts` 已有的观察、逐帧协调与属性还原机制，不另建生命周期。只在主对话环境浮层的工作目录提示与可见 Worker 停靠格相交时，给 `data-chat-aside` 打插件属性，样式把它提到 z-index 12（高于停靠层与分隔条，低于 portal 浮层的 1100）。
  - 不选择开启 portal 或移动节点：两者都要改写 React 管理的节点。不选择放开 `overflow`：提示是 fixed 定位，裁剪不是原因，实测只需提升层级。
- 插件版本号 0.9.7（用户 2026-12-14 指定），同步 `package.json` 与各 CLI 协议握手里的 `clientInfo.version`。

## Risks / Trade-offs

- 选择器依赖 DSH 当前 DOM 标记（`data-chat-aside`、`data-session-panel`、`data-dockkit-host` 等）；宿主改标记后修复失效，但不会报错或影响原生行为，需在后续适配时复核。
- 相交期间整个 aside 位于停靠层之上；该状态仅在悬停提示时短暂存在。
