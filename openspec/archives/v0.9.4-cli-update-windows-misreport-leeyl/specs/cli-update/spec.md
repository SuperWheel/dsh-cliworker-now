## ADDED Requirements

### Requirement: Windows 确认找不到入口归入未安装
Windows 探测器确认默认路径、PATH 刷新结果与该 CLI 的所有后备入口都不存在时，SHALL 抛出带 `reason: 'not-installed'` 的 `WindowsCliNotFoundError`，适用于 OpenCode、Qoder、Qoder CN、TRAE CN、ZCode 与 CodeBuddy Code。检查服务与安装后复核 SHALL 把该错误记为 `installed: false`、`group: notInstalled`、`reason: NOT_INSTALLED`，MUST NOT 产生「检查失败」。父类错误码 `CLI_INSTALLATION_UNAVAILABLE` 的其他来源（入口无法确认、执行路径指向另一变体、安装目录存在但没有可用入口、安装损坏）MUST NOT 被当作未安装，SHALL 继续进入「检查失败」并写明原因。

#### Scenario: 四个 CLI 都没有安装
- **WHEN** Windows 上 OpenCode、Qoder、Qoder CN、TRAE CN 都没有安装，也没有手动路径，用户点「检查更新」
- **THEN** 四项进入「未安装」，缓存记录为 `installed: false`、`reason: NOT_INSTALLED`，「检查失败」分区和播报中没有这四项

#### Scenario: TRAE CN 找不到入口
- **WHEN** PATH 刷新后仍找不到 `traecli`
- **THEN** 探测器抛 `WindowsCliNotFoundError`，消息为「TRAE CN 未找到，请配置 traecnExecutable」，更新页与账号页都显示未安装

#### Scenario: 安装后复核找不到入口
- **WHEN** 从「未安装」安装某个 CLI 后，复核阶段探测器抛 `WindowsCliNotFoundError`
- **THEN** 复核按未安装处理，与检查服务一致

#### Scenario: Qoder 跨变体
- **WHEN** Qoder 的执行路径指向 Qoder CN 安装
- **THEN** 进入「检查失败」并显示「执行路径指向另一版本」，不归为未安装

#### Scenario: Hermes 目录存在但没有入口
- **WHEN** 检测到 Hermes 安装目录，但找不到可用 CLI 入口
- **THEN** 进入「检查失败」，提示完成安装或配置已有入口

### Requirement: 「由原渠道管理」行与检查播报
「由原渠道管理」的行 SHALL 显示本地版本和原渠道说明，展开后给出原渠道说明与官方说明链接，MUST NOT 使用「需要更新」字样，MUST NOT 显示目标版本箭头或「更新」按钮。检查完成播报 SHALL 分别统计「可更新」「需要手动更新」「由原渠道管理」「检查失败」，「由原渠道管理」与「需要手动更新」MUST NOT 计入导航徽标。

#### Scenario: 展开由原渠道管理的行
- **WHEN** 用户点「由原渠道管理」分区中某行的「查看方法」
- **THEN** 行内展开原渠道说明与「官方说明」链接，行上没有目标版本箭头和「更新」按钮

#### Scenario: 播报分别统计
- **WHEN** 检查完成时有 1 个可更新、1 个由原渠道管理、0 个需要手动更新
- **THEN** 播报为「检查完成：1 个可更新，1 个由原渠道管理」，导航徽标为 1

### Requirement: 外部包管理器安装的版本比较
WinGet、Scoop、Nix 安装 SHALL 进入「由原渠道管理」，只给原管理器说明，MUST NOT 查询这些管理器或上游的版本源来宣称需要更新。Bun、pnpm 全局安装 SHALL 查询该 CLI 的 npm 发布源并比较版本，有更高兼容版本时进入「需要手动更新」，否则进入「已是最新」；查询失败按现有规则进入「检查失败」。

#### Scenario: WinGet 安装
- **WHEN** Grok Build 的真实路径位于 `%LOCALAPPDATA%\Microsoft\WinGet\` 下
- **THEN** 识别为 WinGet，进入「由原渠道管理」，行内为「<本地版本> · 由 WinGet 管理」，展开后显示原管理器说明与官方说明链接，没有「更新」按钮

## MODIFIED Requirements

### Requirement: 手动更新原因与桌面应用版本
「需要手动更新」（`manual`）SHALL 只用于用户确实需要动手的两类情况：插件已查到更高的兼容版本但不能自动安装；安装需要用户修复。没有比较过版本、插件无法判断是否需要更新的已安装 CLI SHALL 进入「由原渠道管理」（`channel`）：WinGet、Scoop、Nix 安装，没有插件自动更新方法的桌面应用内置 CLI（原因 `APP_MANAGED`），未识别安装方式，ZCode 插件私有 runtime，不支持的平台，以及确实没有可用官方源（`NO_RELEASE_SOURCE`）。两个分组的每一行 SHALL 说明原因。ZCode/WorkBuddy 两版 SHALL 调用桌面更新器，下载回调仅返回已完整校验的文件。WorkBuddy 的官方 204 无更新响应 SHALL 映射为 latest，latestVersion 为当前应用版本且无更新计划，不得归检查失败。共享协议 appVersion、notice、channel SHALL 为可选字段。

#### Scenario: WorkBuddy 返回无更新
- **WHEN** 已核实应用版本的 WorkBuddy feed 返回 204
- **THEN** 显示已是最新，不启动安装，也不生成更新 token

#### Scenario: 官方 Windows 工件缺摘要
- **WHEN** 桌面发布读取器确认此平台的官方工件没有摘要
- **THEN** 进入「由原渠道管理」并显示具体原因，MUST NOT 下载执行未校验安装程序

#### Scenario: Windows WorkBuddy 应用包封装于 ASAR
- **WHEN** WorkBuddy 已通过安装根、内置 CLI 包和站点核对，且 resources/app/package.json 没有有效应用版本
- **THEN** Host SHALL 只读使用同安装的内置 CLI product.json 中通过应用版本格式校验的 genieVersion；MUST NOT 将 agent-cli 的 package.version 作为应用版本，MUST NOT 启动桌面应用
- **AND** genieVersion 无效或缺失时 SHALL 继续标记应用版本不可核实；版本变化 SHALL 进入现有安装指纹，另一站点的元数据 MUST NOT 被接受

#### Scenario: Codex 应用包内置 CLI
- **WHEN** 插件选中 `C:\Program Files\WindowsApps\OpenAI.Codex_<版本>\app\resources\codex.exe`，版本为 `codex-cli 0.171.0-alpha.13`
- **THEN** 进入「由原渠道管理」，原因 `APP_MANAGED`，行内为「0.171.0-alpha.13 · 随 Codex 应用更新」，没有「通过 WinGet 安装」字样、目标版本箭头或「更新」按钮

#### Scenario: pnpm 全局安装有新版本
- **WHEN** pnpm 全局安装的 Codex 当前为 0.170.0，npm 发布源最新兼容版本为 0.171.0
- **THEN** 进入「需要手动更新」，行内显示 0.170.0 → 0.171.0，展开后说明请用 pnpm 更新，没有「更新」按钮

#### Scenario: bun 全局安装已是最新
- **WHEN** bun 全局安装的 CLI 已是 npm 发布源最新兼容版本
- **THEN** 进入「已是最新」

#### Scenario: 0.9.3 留下的旧缓存
- **WHEN** 持久化状态中某行为 `group: manual`、`reason` 为 `UNSUPPORTED_MANAGER`、`UNKNOWN_INSTALLATION` 或 `NO_RELEASE_SOURCE`，且没有高于当前版本的 `latestCompatibleVersion`
- **THEN** Host 读取时把该行迁到「由原渠道管理」，页面不出现「需要更新」字样；下一次检查写入新结果
- **AND** 来源为自带更新、官方安装器、npm 或 Homebrew 的 `UNSUPPORTED_MANAGER` 行可能是需要修复的安装，SHALL 保持原分组，等下一次检查改写

#### Scenario: 桌面应用目录或版本无法核实
- **WHEN** ZCode 或 WorkBuddy 的桌面应用目录或应用版本无法核实
- **THEN** 进入「需要手动更新」，提示先修复原安装

### Requirement: 「更新 CLI」设置页入口与分区
设置窗口 SHALL 在左侧导航「智能体设置」之后、「CLI 连接」之前提供「更新 CLI」入口，图标为原生 `IconDownloadOutlineRegular`。有可更新的 CLI 时，入口右侧 SHALL 显示数量徽标，数量来自缓存，不必先进入该页；徽标 SHALL 只统计「可更新」，MUST NOT 统计「需要手动更新」与「由原渠道管理」；有更新或安装进行中时，徽标 SHALL 换成转圈；数量为 0 时 MUST NOT 显示徽标。页面 SHALL 依次显示「检查中」「检查失败」「可更新」「需要手动更新」「由原渠道管理」「已是最新」「未安装」「下载设置」分区，没有内容的分区 MUST NOT 显示。每个分区标题行最右侧 SHALL 有同一个折叠按钮，「未安装」默认收起，其余默认展开，收起状态按分区记在本机。页头 SHALL 只有标题、副标题、「检查更新」和页内唯一的 primary 按钮「全部更新」，MUST NOT 显示状态行。分组标题与播报 SHALL 进入中英文字典。

#### Scenario: 导航徽标来自缓存
- **WHEN** DSH 启动后预加载已得出 3 个可更新的 CLI，用户打开设置窗口但停留在通用页
- **THEN** 「更新 CLI」导航项显示徽标 3

#### Scenario: 没有可更新的 CLI
- **WHEN** 检查完成，所有已安装的 CLI 都是最新、只能手动更新或由原渠道管理
- **THEN** 导航不显示徽标，页头不显示「全部更新」，「可更新」分区不出现

#### Scenario: 收起状态保留
- **WHEN** 用户收起「已是最新」后关闭设置窗口再打开
- **THEN** 「已是最新」仍为收起，标题里的数量随检查结果更新

### Requirement: 安装来源识别与更新计划
Host SHALL 解析可执行文件的符号链接，按真实路径识别安装来源：Homebrew（路径属于 Cellar 或 Caskroom，且 brew 元数据对应该 CLI 的包）、npm 全局包（路径含 `node_modules/<包名>/`，包名在该 CLI 的白名单内）、CLI 自带更新命令、官方独立安装器与桌面应用。Windows 应用包目录（路径含 `/WindowsApps/`）与 macOS `.app/Contents/` 下的入口 SHALL 识别为桌面应用内置 CLI；只有 `Microsoft/WinGet/` 下的入口 SHALL 识别为 WinGet。识别不出时 SHALL 写「没有识别出安装方式」。npm 更新 MUST 在原前缀下进行，MUST NOT 换包管理器。计划 SHALL 记录指纹（CLI、动作、平台、当前版本、可执行文件路径与文件状态、方法、目标版本及锁版能力）；开始执行前 Host SHALL 重新生成计划，指纹不一致时 MUST 拒绝，并提示「CLI 或安装方式已变化，请重新检查」。

#### Scenario: npm 全局安装
- **WHEN** Codex 的真实路径为 `<前缀>/lib/node_modules/@openai/codex/bin/codex.js`
- **THEN** Host 下载 `@openai/codex@<目标版本>` 主包并按官方 sha512 校验，在同一 `--prefix` 下安装已校验的本地 tgz；Node/npm 安装独立于包前缀解析，命令以参数数组执行

#### Scenario: Windows 应用包入口
- **WHEN** 入口真实路径位于 `C:\Program Files\WindowsApps\` 下
- **THEN** 识别为桌面应用内置 CLI，不识别为 WinGet

#### Scenario: Qoder 官方分发入口
- **WHEN** Qoder/CN 真实路径分别为 `<home>/.qoder/entry/qoder` 或 `<home>/.qoder-cn/entry/qodercn`，且发布源存在兼容更新
- **THEN** Host 识别为 self-update、进入可更新，计划为 `[记录入口, 'update']`；entry 下其他名字不据此识别

#### Scenario: Qoder 分发路由冲突
- **WHEN** 即将执行官方分发入口（或其符号链接）的 update，而 homedir 下存在同名路径或无法检查
- **THEN** Host 在启动进程前拒绝并说明冲突，不转入 IDE，不删除用户路径

#### Scenario: Grok 官方下载实体
- **WHEN** Grok 记录入口为 `<home>/.grok/bin/grok`，真实路径位于 `<home>/.grok/downloads/`，官方 stable 文本有新版本
- **THEN** Host 识别为 self-update，生成 `[记录入口, 'update', '--version', 目标版本]`

#### Scenario: 计划过期
- **WHEN** 用户检查后在终端里重装了 Codex，回到页面点「更新」
- **THEN** Host 拒绝执行，提示 CLI 或安装方式已变化，并把该行重新检查
