<div align="center">

<img src="icon.png" width="96" alt="CLI Worker Now">

# dsh-cliworker-now

**在 DeepSeek Harness 里，给不同 CLI 一个共同的协作空间。**

[![npm](https://img.shields.io/npm/v/dsh-cliworker-now?logo=npm)](https://www.npmjs.com/package/dsh-cliworker-now)
[![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.1-4D6BFE)](https://github.com/deepseek-ai/deepseek-harness)
[![CLIs](https://img.shields.io/badge/CLI-18_%E7%A7%8D-FF7A45)](#支持的-cli)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3%2B-3C873A?logo=node.js&logoColor=white)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/Platform-macOS_%7C_Windows-6E56CF)](#安装与更新)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**简体中文** · [English](README.en.md)

[这是什么](#这是什么) · [亮点](#亮点) · [界面一览](#界面一览) · [支持的 CLI](#支持的-cli) · [安装](#安装与更新) · [开始使用](#开始使用) · [常见问题](#常见问题) · [反馈问题](https://github.com/SuperWheel/dsh-cliworker-now/issues)

</div>

![CLI Worker 侧栏按 CLI 分组管理全部智能体](doc/assets/readme/worker-list.webp)

## 这是什么

dsh-cliworker-now 是 DeepSeek Harness 的**多 CLI 智能体插件**，安装后显示为 **CLI Worker / CLI Worker Now**。它把终端里的 AI CLI 接进 Harness，分工如下：

| 🗣️ 主对话                   | 🤖 CLI 智能体                       | 📋 右侧栏                                       |
| --------------------------- | ----------------------------------- | ----------------------------------------------- |
| 点名 CLI 派遣任务，接收结果 | 用该 CLI 自己的账号、模型、工具运行 | 用 Harness 原生对话视图实时显示过程、用量与状态 |

**一次任务的流程**：主对话点名 CLI → 选模型、强度与角色 → 智能体在后台运行 → 侧栏实时查看 → 结果回到主对话 → 按名字续聊

| 适用场景      | 例子                                   |
| ------------- | -------------------------------------- |
| 💻 开发协作   | 让 Codex 审查代码，再按名字追问        |
| ✍️ 写作与审校 | 为逻辑、文风、商业审稿配置不同角色     |
| ⏳ 长任务跟进 | 对话与执行记录完整保留，结束后可接着做 |

> 插件不附带模型服务、订阅或 API 额度，模型调用走各 CLI 自己的账号。

## 亮点

<table>
<tr>
<td width="50%" valign="top">🧭 <b>一个主对话，指挥 18 种 CLI</b><br>说一句「用 Codex 检查登录逻辑」就能派遣；侧栏按 CLI 分组，可搜索、按状态筛选</td>
<td width="50%" valign="top">💬 <b>原生体验的子会话</b><br>每个智能体都是完整的 Harness 对话：实时过程、用量与上下文，可排队、停止、续聊。展开「思考」即可在限高区域内滚动阅读 CLI 公开的长摘要</td>
</tr>
<tr>
<td width="50%" valign="top">🧩 <b>原生能力全保留</b><br>各 CLI 用自己的协议、登录、工具和 skill；Codex 的 Computer Use、Antigravity 生图照常可用</td>
<td width="50%" valign="top">🎯 <b>先选型，再运行</b><br>问题卡片选模型、强度和角色，选项读自当前账号的真实目录；也可直接用项目默认</td>
</tr>
<tr>
<td width="50%" valign="top">🏷️ <b>有名字、有角色</b><br>每个智能体有唯一名字，可反复调用；内置七种小说创作角色，也可自定义</td>
<td width="50%" valign="top">🛡️ <b>权限三档，审批回到 DSH</b><br>询问 / 自动审批 / 完全权限，按 CLI 原生模式运行；授权请求在 DSH 页面处理</td>
</tr>
<tr>
<td width="50%" valign="top">🔑 <b>账号与更新一站管理</b><br>分步登录、多账号、自带 API 服务商；「更新 CLI」页官方与插件双通道下载、断点续传</td>
<td width="50%" valign="top">🔒 <b>调度可靠，结果可核查</b><br>同会话互斥、同目录写任务串行；不偷换 CLI；停止等进程全部退出；按 CLI 终态判定结果</td>
</tr>
</table>

## 界面一览

|                                      主对话汇总结果，右侧查看智能体对话                                       |                             首次使用时选择模型、强度与角色                             |
| :-----------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------: |
| ![主对话汇总各 CLI 的回复，右侧打开 Antigravity 智能体的原生对话](doc/assets/readme/worker-conversation.webp) | ![主对话中选择 Antigravity 模型的问题卡片](doc/assets/readme/dispatch-model-card.webp) |
|                                  **让 Antigravity 生成图片，主对话核验产物**                                  |                   **让 Codex 生成 GIF，再用 Computer Use 插入 Word**                   |
|                ![Antigravity 智能体生成红色小汽车图片](doc/assets/readme/agy-image-task.webp)                 |  ![Codex 智能体生成 GIF 并插入 Word 文档](doc/assets/readme/codex-computer-use.webp)   |
|                                          **账号登录与项目默认模型**                                           |                                   **图形化分步登录**                                   |
|              ![Antigravity 的账号与项目默认设置](doc/assets/readme/account-model-settings.webp)               |          ![Antigravity 分步登录窗口](doc/assets/readme/graphical-login.webp)           |
|                                        **「更新 CLI」集中检查与更新**                                         |                                   **智能体角色预设**                                   |
|                      ![更新 CLI 页面列出可更新的 CLI](doc/assets/readme/cli-update.webp)                      |                 ![智能体预设页面](doc/assets/readme/role-presets.webp)                 |

> 截图拍摄于 2026-11 的 Harness Desktop（macOS），账号信息已打码。

## 支持的 CLI

| CLI            | 原生通路                     | CLI                      | 原生通路         |
| -------------- | ---------------------------- | ------------------------ | ---------------- |
| Antigravity    | ACP（旧版 stream-json 后备） | OMP（Oh My Pi）          | RPC              |
| Codex          | app-server                   | Pi                       | RPC              |
| Claude Code    | stream-json                  | Hermes Agent             | Runs API         |
| Kimi Code      | ACP                          | OpenCode                 | HTTP + SSE       |
| 官方 MiMo Code | HTTP + SSE                   | Qoder                    | ACP              |
| ZCode          | app-server                   | Qoder CN                 | ACP              |
| Grok Build     | ACP                          | CodeBuddy Code           | ACP              |
| TRAE CN        | ACP                          | WorkBuddy CN · WorkBuddy | ACP · **试验性** |
| 豆包 CLI       | stream-json                  |                          |                  |

- **简称**：`agy` → Antigravity，`glm / zhipu / 智谱` → ZCode，`harmes` → Hermes Agent。名称不明确时只给出候选，不会自动派遣。
- **调用 DSH**：说「调用 dsh 帮我总结 README」「用 DeepSeek Harness 检查这个目录」（`dsh`、`deepseekharness`、`harness` 及加 cli 的说法同样可以），任务交给 DeepSeek Harness 自己的原生子 Agent（宿主 `subagent` 工具），不走 CLI 选型；它出现在 CLI Worker 窗口的「Deepseek Harness」分组。当前 Agent 预设不含子智能体委派工具（如「极简模式」）时，主 Agent 会提示你在「设置 → Agent 预设」改用含该工具的预设（如「标准模式」）后新开任务；子智能体层级已达到 DSH「最大递归深度」时，宿主同样会去掉该工具，主 Agent 会提示你在插件页的子智能体设置中调高该值。两种情况都不会改用其他 CLI，也不会由主 Agent 自行代做。「调用 dsh 和 codex 分别审查」会各派一个。旧版外部 Harness CLI 的历史任务仍只读。
- **前提**：先安装对应 CLI 的原生版本并完成它自己的登录或 API 配置。WorkBuddy 两版使用各自桌面应用内置的 CLI，依赖非公开接口；TRAE CN 只使用官方 `traecli`，模型列表跳过缺少 `config_name` 的条目。
- **豆包 CLI** 的「询问」档在本轮结束后列出被拒操作。允许后，在同一会话重做，重做的整轮都会自动放行。Windows 版没有沙箱，工作区外写入直接执行。不支持规划模式，Worker 只显示本地工具步骤。原生流未回报实际模型和强度，选型仅表示请求值。
  启动时短暂等待已结束调用的后台服务退出。运行中的 Worker 可与探测及其他目录的 Worker 并行。探测超时会标出登录检查、模型目录或版本检查阶段。
- **验证边界**：每个 CLI 的实测版本、已通过与未验证的部分见 [支持范围与验证边界](doc/usage-details.md#42-支持范围与验证边界)。能列出模型不代表一定有调用权限。

## 功能一览

| 功能                      | 说明                                                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 派遣与续聊                | 主对话点名派遣，按名字续聊；也可以在子会话里直接继续。运行中发送的消息按原生规则排队或引导                                         |
| 项目设定                  | 每个项目分别保存默认模型与强度；同项目的新主对话会询问是否沿用                                                                     |
| 目标 · 规划 · 反馈 · 分支 | 在子会话使用 Harness 的这些功能；规划映射到 CLI 原生规划模式，分支创建 CLI 原生分支；CLI 不支持的入口会说明原因                    |
| 账号管理                  | 分步登录、退出、切换与多账号；Pi、OMP、OpenCode、Hermes、ZCode 可添加自己的 API 服务商；仍可打开原生账号终端                       |
| 更新 CLI                  | 检查、全部更新、逐个更新或首次安装；只在原安装上更新，不另装一份；支持官方与插件双通道下载、续传与结束后清理                       |
| 同级派遣                  | 智能体可再派出同级 Worker；DSH 原生子 Agent 也汇入 CLI Worker 窗口；Worker 名与 DSH 子 Agent 名一致（codex-1、agy-1…），可原地改名 |
| 同目录并行写（可选）      | 打开后，冲突的写任务在插件私有副本中运行，由主 Agent 合并回项目，跳过 MiMo 运行锁（不依赖 Git、不替你提交）                        |
| 任务时限与语言            | 总时限默认 30 分钟、可设空闲时限；界面可选跟随 DSH、中文或 English                                                                 |

各 CLI 的规划、分支等支持范围及更多细节，见 [功能细节与验证边界](doc/feature-details.md)。

## 安装与更新

**运行环境**为 macOS 或 Windows，当前适配 DeepSeek Harness 0.3.0-rc.1。插件与该版 Harness 均要求 Node.js `^24.22.3 || >=26.13.1`。

先结束活动任务并**完全退出 Harness**，再执行：

```sh
dsh plugin --profile desktop add dsh-cliworker-now@latest
```

完成后重新打开 Harness。

- `dsh` 命令可在 Desktop 菜单「管理 dsh 命令…」中启用；Web profile 把 `desktop` 换成 `web`。也可以在插件页「添加插件」中输入 `dsh-cliworker-now@latest`。
- 启动 Harness 不会自动更新插件，更新时重新执行上面的命令。pnpm 11 默认等待新版本发布满 24 小时，可用 `dsh plugin --profile desktop ls dsh-cliworker-now --depth=0` 核对版本。
- 备用安装包：`dsh plugin --profile desktop add https://github.com/SuperWheel/dsh-cliworker-now/releases/download/v0.9.5/dsh-cliworker-now-0.9.5.tgz`，每个 Release 附 `SHA256SUMS.txt`。
- 安装包自带原生子对话所需的界面扩展，无需手工构建宿主；卸载插件即恢复官方界面，详见 [runtime-host](runtime-host/README.md)。
- 卸载：`dsh plugin --profile desktop remove dsh-cliworker-now`（保留本机账号、历史会话和偏好）。

<details>
<summary>从 GitHub 源码安装</summary>

从源码构建时，使用 Node.js 24.22.3 或更高的 24.x 版本，并确保能在 PATH 中直接调用 pnpm 11.25.0。

```sh
dsh plugin --profile desktop add github:SuperWheel/dsh-cliworker-now
```

或本地构建后链接安装（源码目录需保留）：

```sh
git clone https://github.com/SuperWheel/dsh-cliworker-now.git
cd dsh-cliworker-now
pnpm install --frozen-lockfile
pnpm --config.verifyDepsBeforeRun=false build
dsh plugin --profile desktop add .
```

源码目录必须先完成上面的安装依赖和构建两步才能使用；直接下载的源码压缩包（GitHub「Download ZIP」或 Release 附带的 Source code）没有构建产物。v0.9.3 起，Harness 会拒绝启用未构建的目录；之前因此导致对话区和输入框消失的，冷启动后会恢复官方界面，再改用上面的安装命令即可。

遇到 `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`、`ERR_PNPM_IGNORED_BUILDS` 等情况，见 [安装细节](doc/usage-details.md#5-安装与更新)。

</details>

## 开始使用

1. **派遣**：在已选工作目录的主对话里点名 CLI，例如：

   > 用 Codex 检查这个项目的登录错误处理，把这个智能体命名为 `code-reviewer`。

2. **选型**：首次在某个项目使用这个 CLI 时，依次在问题卡片里选择**模型、思考强度和角色**，全部确认后才启动；取消不会保存半套设定。不想每次被问，可在「CLI Worker 设置 → 任务调度」关闭「调用前询问模型」。
3. **查看与停止**：点侧栏的任务卡片，在右侧打开它的对话；关闭侧栏不会停止任务。运行中可以随时停止。
4. **继续**：结束后直接在子会话里继续，或在主对话说「让 code-reviewer 继续检查测试覆盖」。右键任务卡片可改标题、改名或删除。

WorkBuddy 两版和 ZCode 的模型目录可能变化。确认派遣时，如果所选模型或思考强度已消失，插件会用新目录再问一次。续聊时遇到这种情况，请打开 Worker 输入框的模型菜单，重新选择模型和思考强度后重发消息。即使模型同名，也需手动确认。原会话会保留。

在同一主会话内改名后，插件卡片与随包 DSH 子 Agent 页头显示新名，原名可用于按名续聊。页头保留任务描述，打开面板之前也能显示改名。原生发信署名、团队看板和工作区树沿用宿主登记的名称。

角色预设见 [角色预设说明](doc/role-presets.md)；更多操作见 [使用细节](doc/usage-details.md)。

## 权限与数据

| 档位                              | 行为                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **询问**（各 CLI 按实际能力命名） | 通常在改动前询问；豆包在本轮结束后询问是否重做被拒操作                                                        |
| **自动审批**                      | 使用 CLI 原生的自动审批，由 CLI 判断放行；没有自动审批的 CLI 改用原生编辑模式，命令仍先问你                   |
| **完全权限**                      | 使用 CLI 原生的免确认模式。**CLI 可以不经确认执行命令、修改工作区外的文件和访问网络，请只在信任该任务时使用** |

- **你选的档位优先**：没选过档位的智能体跟随主对话的权限预设；选过后，主 Agent 派遣和续聊都按所选档位运行。
- **审批交给 DSH**：主 Agent 派出的任务在主对话页弹出授权问题，你在子会话里发起的轮次在子会话中审批。Harness 处于规划模式时一律拒绝写入。
- **原生模式，不加沙箱**：插件不附加系统沙箱；CLI 版本没有目标模式时按更严一档运行并说明，绝不改用更宽的模式。
- **数据在本机**：记录保存在 `~/.dsh/cliworker-now`（目录 `0700`、文件 `0600`）。用量只显示 CLI 提供或可核查的数据，未知项显示 `—`。

各 CLI 的档位名称、映射到的原生模式及关闭的原生功能，见 [功能细节 · 权限与数据](doc/feature-details.md#权限与数据)。

## 常见问题

<details>
<summary><strong>终端里装了 CLI，Desktop 却找不到？</strong></summary>

Desktop 不读取 `.zshrc`。插件会识别常见安装位置；仍找不到时，在该 CLI 设置的「高级设置」中填写可执行文件的完整路径。

</details>

<details>
<summary><strong>登录页面打不开，或已登录却显示无可用模型？</strong></summary>

多半是代理问题。插件会读取 macOS 系统网络代理或 Windows「Internet 选项」，把有效的 HTTP(S) 代理交给它启动的 CLI；已有 `HTTP_PROXY` 等变量时以已有设置为准。只有 PAC 或 SOCKS 时不会注入，请改用显式 HTTP(S) 代理。

</details>

<details>
<summary><strong>已登录为什么调用仍失败？</strong></summary>

订阅、计费和模型权限由各 CLI 的服务商决定，能登录或列出模型不代表一定能调用。Grok 登录约 6 小时过期，插件会在后台运行一次 `grok models` 让 Grok 自己续期；Kimi 提示时请在 Kimi 原生终端执行 `/usage` 后重试。

</details>

<details>
<summary><strong>更新插件后模型菜单报错或出现 HTTP 404？</strong></summary>

结束运行中的任务后，完全退出并重新打开 Harness。只刷新插件列表可能留下旧 Host 与新 Client。热停用时，插件会在识别到会话界面包切换后，让 Harness 先卸载页面，待官方会话服务就绪再原地恢复。切换时页面可能短暂空白。热启用时，部分 Web 环境仍会先报 `session-maybe` 错误再恢复，详见[热切换设计](doc/design.md#2026-12-14-热停用时先卸载应用根)。

</details>

<details>
<summary><strong>为什么没有思考强度或上下文百分比？</strong></summary>

插件只提供 CLI 明确支持的强度；CLI 没有提供可核查的上下文数据时显示 `—`，不按模型名猜测。

</details>

<details>
<summary><strong>设置页显示「已暂停此 CLI」？</strong></summary>

插件没能确认这个 CLI 的进程已经退出，为避免冲突暂停了它的登录、模型刷新和派遣，其他 CLI 不受影响。在任务管理器或活动监视器确认没有残留进程后，点账号行的「解除暂停」。

</details>

更多问题（输出截断、代理细节、各 CLI 账号规则）见 [功能细节 · 常见问题](doc/feature-details.md#常见问题) 与 [使用细节](doc/usage-details.md)。

## 开发

开发与验收使用 Node.js 24（24.22.3 或更高的 24.x 版本）和 pnpm 11.25.0。

TypeScript ESM + React：Host 管理进程与持久化，Client 只通过 Harness Gateway 访问 Host。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build:preview   # 隔离包：.cache/preview-package
pnpm check:browser --frontend <frontend-dist> # 检查宿主浏览器原语导出
pnpm build
```

- 变更用 [OpenSpec](doc/openspec.md) 管理（`pnpm spec:list`、`pnpm spec:check`），任务与验证记录见[活动变更](openspec/changes/)和[归档变更](openspec/archives/)。
- 真实 CLI 验收会消耗账号额度，入口为 `pnpm smoke:extended --help`；Windows 远程测试见 [指南](doc/windows-remote-testing.md)，浏览器兼容性见 [原语检查说明](doc/knowledge/verification/browser-primitives.md)。
- 接入新 CLI 按 [新 CLI 接入流程](doc/knowledge/cli-integration/new-cli-onboarding.md) 实施。

## 文档

- [功能细节与验证边界](doc/feature-details.md)：各 CLI 补充说明、更新与下载机制、权限映射、完整常见问题
- [使用细节与 CLI 说明](doc/usage-details.md)：各 CLI 的账号、路径、模型规则及完整安装说明
- [设计与协议](doc/design.md) · [原生通信说明](doc/protocols/native-protocols.md) · [原生界面说明](doc/protocols/native-conversation-ui.md) · [WorkBuddy 协议](doc/protocols/workbuddy-protocol.md) · [豆包 CLI 协议](doc/protocols/doubao-protocol.md)
- [历史验证记录](doc/tasks.md)（2026-10-28 之前） · [文档索引](doc/README.md)
- [提交 Issue](https://github.com/SuperWheel/dsh-cliworker-now/issues)：请附 Harness / 插件 / CLI 版本、复现步骤和脱敏日志，不要上传令牌或私人项目内容。

## 许可与致谢

[MIT License](LICENSE)。本项目是独立社区插件，DeepSeek Harness 及各 CLI 的名称和商标归各自权利人所有，不表示官方关联或背书。

感谢 [codex-host](https://github.com/BytePioneer-AI/codex-host)、[Codingns4DSH](https://github.com/jingyi0605/Codingns4DSH) 和 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的作者与贡献者，以及 [Codex](https://github.com/openai/codex)、[Hermes Agent](https://github.com/NousResearch/hermes-agent)、[Kimi Code](https://github.com/MoonshotAI/kimi-code)、[Grok Build](https://github.com/xai-org/grok-build)、[Pi](https://github.com/earendil-works/pi)、[Oh My Pi](https://github.com/can1357/oh-my-pi)、[OpenCode](https://github.com/anomalyco/opencode)、[MiMo Code](https://github.com/XiaomiMiMo/MiMo-Code) 和 [ZCode](https://github.com/zai-org/ZCode) 的开发者公开源码与协议文档。参考范围见 [CLI 数据接口核查](doc/audits/cli-native-data-audit.md) 与 [Codingns4DSH 参考记录](doc/audits/codingns-reference-audit.md)。
