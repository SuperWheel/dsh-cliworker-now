# worker-dispatch Specification

## Purpose

保证用户在主对话明确指定外部 CLI 时，能够通过插件入口解析名称并进入原生选型与派遣流程；对简称、别名和轻微拼写误差提供可靠处理，同时保持宿主权限、首次选型及直接子 Agent 的边界。

## Requirements

### Requirement: 明确调用与别名路由

插件 SHALL 向主 Agent 提供明确派遣工具及中文调用指引，支持规范名称和常用别名；agy 对应 Antigravity，glm／智谱对应 ZCode。名称解析 SHALL 返回规范 CLI 与解析依据，不得改用其他 CLI 或 shell 执行。同一 CLI 的名称与括号别名 SHALL 归一；不同 CLI 或未知括号内容 MUST 不作为单一可信目标。

#### Scenario: 用户指定 agy

- **WHEN** 用户要求“调用 agy cli 帮我检查代码”
- **THEN** 提示与工具接受该名称并解析为 antigravity，进入插件选型与派遣路径

#### Scenario: 用户指定 glm

- **WHEN** 用户要求“调用 glm cli”并通过插件提交 glm 名称
- **THEN** 解析结果是 zcode，展示 ZCode 模型，不将 GLM 当作已授权模型

#### Scenario: 同名括号别名

- **WHEN** 用户明确要求“只使用 Antigravity（agy）CLI”，或工具传入这一名称与别名
- **THEN** 解析为唯一 antigravity；括号内为 codex 或未知名称时拒绝，不舍弃冲突或未知部分

### Requirement: 保守模糊路由与明确意图

插件 SHALL 仅在明确调用上下文解析名称。外部 CLI 名称的轻微拼写误差只有唯一可信候选时才可解析。目标有歧义、名称未知或本步指定多个不同外部 CLI 时，插件 MUST 在启动前返回候选或要求澄清。明确分别交办给 DSH 和一个外部 CLI 的任务 SHALL 按「同次请求的派遣入口指引」处理。普通模型或 CLI 讨论 MUST 不作为自动派遣授权。

#### Scenario: 唯一名称误差

- **WHEN** 明确调用中传入一个与已知较长名称仅差一个字符且具有唯一候选的名称
- **THEN** 返回规范 CLI 和模糊匹配依据

#### Scenario: 歧义与未知名称

- **WHEN** 请求不能唯一确定 CLI 或传入未知名称
- **THEN** 不启动进程、不保存选型，返回澄清信息

#### Scenario: 普通讨论

- **WHEN** 用户仅询问「GLM 模型有哪些」或引用一段调用示例
- **THEN** 插件指引不要求自动派遣，路由提示不将该消息判作执行请求

### Requirement: 选型和宿主权限保持

派遣 SHALL 以项目和 CLI 隔离模型、思考强度和角色的完整设定，并按主对话确认是否沿用。宿主规划状态 MUST 拒绝外部执行；子 Agent 发起的派遣以其所属主对话的状态为准。主对话为仅可查看（整体只读）时 SHALL 允许派遣：已保存档位的 Worker 按所选档位运行；没有保存档位的 Worker 按其第一项运行，能询问的 CLI 以原生询问模式运行、改动前询问用户，第一项无法提供该保护的 CLI（Antigravity、Hermes、Kimi、豆包 CLI）MUST 拒绝派遣。未完成选择和取消选择后 MUST 不启动进程，且不得保存部分设定。复用设定 MUST 仍核验当前账号、模型与强度。显式 `read_only=true` 的派遣 SHALL 在版本选择及模型询问前按与 `submit` 相同的只读能力判定检查目标：已知不支持的 Kimi 非原生桥、Qoder、Qoder CN、豆包 CLI MUST 直接返回具体原因，不弹窗、不修改项目偏好或对话设定；Kimi 的传输方式尚无法确定时留到 `submit` 检查。

#### Scenario: 首次使用与取消

- **WHEN** 用户首次调用一个未保存完整设定的 CLI，随后取消选型
- **THEN** 不产生 Worker 进程，不自动选择模型，不保存半套设定

#### Scenario: 宿主拒绝执行

- **WHEN** 主会话处于规划模式，主对话或其子 Agent 发起派遣
- **THEN** 返回原有规划模式拒绝，名称别名不得绕过边界

#### Scenario: 仅可查看下的只读派遣

- **WHEN** 主会话为仅可查看，用户要求 Codex 修改代码
- **THEN** 任务以 Codex 原生询问模式运行（`read-only` 沙箱、按需申请），每次改动前询问用户

#### Scenario: 无整进程只读模式的 CLI

- **WHEN** 主会话为仅可查看，用户派遣没有保存档位的 Antigravity、Hermes、Kimi 或豆包 CLI
- **THEN** 拒绝派遣并说明需切换权限预设、为该 Worker 选定档位或改用其他 CLI

#### Scenario: 旧版偏好

- **WHEN** 项目只有旧版模型和强度偏好，尚未确认角色
- **THEN** 首次派遣询问完整设定，不从历史任务猜测角色

#### Scenario: 规划服务对插件不可见

- **WHEN** 宿主把规划模式服务挂在各 Agent 预设内部（DSH 0.2.2-rc.3 Desktop），插件上下文与主 Agent 上下文都取不到该服务，而主会话已 `/plan`
- **THEN** 插件按该会话的 `plan` 投影状态判断仍处于规划模式并拒绝派遣；投影存在但无法读出布尔状态时同样拒绝，只有宿主未注册规划投影时才视为未处于规划模式

#### Scenario: 通称 Qoder 的只读派遣

- **WHEN** 主 Agent 以 read_only=true 派「Qoder」（通称）
- **THEN** 不出现版本或模型选择，直接返回 Qoder 不支持只读规划的原因；.preference.json 与 .conversation-setup.json 不变

#### Scenario: 豆包 CLI 的只读派遣

- **WHEN** 主 Agent 以 read_only=true 派豆包 CLI
- **THEN** 直接返回豆包 CLI 不支持规划模式，不弹窗

#### Scenario: 受支持 CLI 的只读派遣

- **WHEN** 主 Agent 以 read_only=true 派 TRAE CN 或 Codex
- **THEN** 照常选型和启动

#### Scenario: Kimi 原生桥的只读派遣

- **WHEN** Kimi 走原生桥时只读派遣
- **THEN** 照常启动，与 submit 的判定一致

### Requirement: OMP 与 Pi 独立身份

工具指引、账号、模型和执行入口 SHALL 将 OMP（Oh My Pi）与 Pi Coding Agent 标为独立 CLI；相同模型或共享桥接实现 MUST 不改变用户选择。执行入口 SHALL 校验所选 CLI 身份和所需原生能力，错误入口在登录、发现或派遣前拒绝。

#### Scenario: 相同模型独立派遣

- **WHEN** 用户分别指定 OMP 和 Pi 使用同名模型
- **THEN** 选择、账号、偏好及会话保持对应 CLI 身份，不推断为同一 CLI

#### Scenario: 错误的程序路径

- **WHEN** OMP 设置指向 Pi 或 Pi 设置指向 OMP
- **THEN** 显示身份不匹配并拒绝启动，不静默替换程序

#### Scenario: 原生安装版本

- **WHEN** 当前原生 Pi 安装满足已核验的桥接能力
- **THEN** 发现、登录和执行使用同一安装；不暗中优先另一旧版本的私有安装

#### Scenario: 明确支持版本

- **WHEN** Pi 安装身份、所需接口及版本均有效，版本为 1.0.2、1.0.4、1.1.0 或 1.5.2
- **THEN** 安装、登录、发现、运行和更新兼容检查 SHALL 使用同一支持名单；保留旧版 RPC 与权限门行为

#### Scenario: 未核验版本

- **WHEN** Pi 版本不在明确支持名单中，或 managed launcher 身份无法核实
- **THEN** 插件 MUST 拒绝启动并列出支持版本，不猜测相邻版本或回退旧安装

### Requirement: 项目设定与主对话确认

首次派遣 SHALL 询问模型、模型支持的思考强度及角色并保存完整设定。相同项目和 CLI 的新主对话 SHALL 先询问是否沿用以前设定；唯一例外是用户已关闭调用前询问且该项目和 CLI 的已保存设定仍有效，此时 SHALL 直接沿用。同一主对话后续派遣 SHALL 使用自身已经确认的设定，Host 重启后仍有效。明确选择不使用角色 SHALL 视为完整设定。

#### Scenario: 新对话沿用

- **WHEN** 项目和 CLI 已有有效完整设定，新主对话首次派遣并选择沿用
- **THEN** 只出现一次沿用询问，任务使用既有模型、强度与角色

#### Scenario: 新对话重新选择

- **WHEN** 新主对话选择不沿用
- **THEN** 询问模型、强度及角色，完成后更新该对话和项目设定

#### Scenario: 关闭询问时新对话直接沿用

- **WHEN** 用户已关闭调用前询问，且项目和 CLI 已有有效完整设定
- **THEN** 新主对话首次派遣不出现沿用询问，直接使用既有模型、强度与角色

#### Scenario: 同一对话继续派遣

- **WHEN** 已确认设定的主对话再次派遣相同 CLI
- **THEN** 不再次提问，其他对话修改项目默认不改变该对话已确认设定

#### Scenario: 项目或 CLI 不同

- **WHEN** 请求切换项目或 CLI
- **THEN** 对应设定独立读取与确认，不跨项目、CLI 或主对话代答

#### Scenario: 账号或模型变化

- **WHEN** 已确认设定的账号来源改变或模型、强度不再有效
- **THEN** 不静默替换账号或模型；关闭询问且项目设定仍有效时使用项目设定，否则可选目录有效时进入完整选型，无可用目录时返回简短错误且不启动

#### Scenario: 设置页更新默认

- **WHEN** 用户在设置页更改项目的模型和强度
- **THEN** 后续新主对话沿用更新后的默认及已确认角色，已有对话与 Worker 的快照保持不变

### Requirement: 仅两类简洁派遣询问

插件派遣 SHALL 仅生成“模型、思考强度、角色选择”和“是否沿用以前设定”两类询问。选型 MUST 只提供实际模型支持的强度；问题卡 SHALL 省略灰色选项描述、项目路径和说明段落。工具指引 SHALL 要求直接进入插件流程，不要求主 Agent 自行提前提问或增加确认。

#### Scenario: 选择问题卡

- **WHEN** 用户进行完整选型
- **THEN** 问题卡仅含必要标题、问题和选项，不显示免费额度、项目路径和额外说明

#### Scenario: 强度随模型

- **WHEN** 用户选择不同模型
- **THEN** 后续强度选项与该模型实际能力一致；唯一强度可直接采用，不生成额外确认

#### Scenario: 沿用问题卡

- **WHEN** 需要确认是否沿用
- **THEN** 展示既有设定和沿用或重新选择两个选项，不新增第三类问题

### Requirement: 询问并发和取消隔离

相同主对话、项目和 CLI 的并发派遣 SHALL 顺序共享已确认结果，不重复询问；不同主对话 SHALL 独立确认。已有本对话设定、无需询问的并发派遣 MUST NOT 在询问顺序中逐个等待模型目录检查，SHALL 并行完成检查；目录不再提供该设定时 SHALL 重新排队，按顺序询问。未询问问题的派遣以本次新读取的目录为检查，询问过问题的派遣 MUST 在写入设定前重新读取目录；提交前的授权检查 MUST 保留。等待者取消 MUST 及时结束且不取消其他调用的询问；询问发起者取消后其他等待者 SHALL 能重新取得选择机会。插件关闭 MUST 清理等待和询问状态。

#### Scenario: 同对话并发

- **WHEN** 同一对话在首次选型未完成时再次触发相同 CLI
- **THEN** 同时仅一套问题，完成后两个请求均使用同一完整设定

#### Scenario: 已确认设定并行派遣

- **WHEN** 同一对话已有有效设定，主 Agent 同时派遣多个相同 CLI 任务
- **THEN** 各派遣同时检查模型目录、均不询问，任务按并发上限同时进入运行，而非按目录读取耗时逐个创建

#### Scenario: 已确认设定失效

- **WHEN** 同一对话已有设定，但当前目录不再提供该模型或强度，且多个派遣同时到达
- **THEN** 仅出现一套重新选择问题，完成后这些派遣使用同一新设定

#### Scenario: 不同对话并发

- **WHEN** 不同主对话同时触发同一项目和 CLI
- **THEN** 各自完成自己的选型或沿用确认，不共享未确认答案

#### Scenario: 等待或选择取消

- **WHEN** 某等待者或当前问题发起者取消
- **THEN** 对应调用结束，未完成设定不写入，其他调用可以继续，等待状态最终清理

### Requirement: 同次请求的派遣入口指引

插件 SHALL 在主模型第一次处理已准入的明确派遣请求时，按目标提供当次入口指引。外部 CLI 使用 `cliworker_start` 先选型后启动，主模型无需预问模型、强度或角色。DSH 原生派遣按「明确指令派遣 DSH 原生子 Agent」处理。指引 MUST 区分原始人类消息与插件指引，尊重准入、取消、子 Agent 和工具作用域，且不拦截通用提问工具。`CLI Worker`、`cliworker_start` 和 `cliworker_resolve` MUST 不被解析为 CLI 名称。SHALL 合并同一规范外部 CLI 的重复指令。明确分别交办 DSH 与外部 CLI 时 SHALL 区分各自任务，保留外部 CLI 的选型与权限检查；多个不同外部 CLI、未知目标或真实歧义仍 MUST 拒绝自动选择。

#### Scenario: 原生组装顺序

- **WHEN** Harness 先组装 system prompt 再执行 agent/pre-step，用户本次请求「用agy和我说你好」或「调用 dsh 总结 README」
- **THEN** 本次模型请求已包含对应入口的指引，外部 CLI 指引含 `cli=antigravity`，DSH 指引涉及原生 `subagent`，两者均不延迟到下一步

#### Scenario: 无新增派遣或入口不可见

- **WHEN** 已准入消息无明确人类指令、步骤被拒绝或取消、当前为子 Agent，或请求的外部 CLI 派遣入口不可见
- **THEN** 无明确指令、未准入及取消的步骤不新增派遣指引；子 Agent 不收到 DSH 原生派遣指引，其外部同级派遣沿用原有边界；外部工具不可见时不提供该入口的指引。原始消息与通用提问工具的可见性及执行均保持原样

#### Scenario: 内部选型不变

- **WHEN** 主模型直接调用 `cliworker_start`，仅提供 CLI、标题和任务
- **THEN** 插件呈现完整选型或沿用以前设定的问题，用户完成必要选型前不启动 Worker，已有宿主权限检查保持有效

#### Scenario: 入口说明和明确目标并存

- **WHEN** 本次用户请求「请调用 CLI Worker 的 cliworker_start，只使用 Antigravity（agy）CLI」，或在要求「用 agy cli」后说明 `cliworker_start` 的 `cli` 参数
- **THEN** 入口说明不产生未知目标，提示唯一 antigravity，不误报全部候选

#### Scenario: 当前批次去重与冲突

- **WHEN** 本步已准入的人类消息重复指定同一外部 CLI，或同时明确指定不同外部 CLI
- **THEN** 前者提示唯一规范 CLI，后者继续拒绝自动选择。插件仅依据本步消息处理，不从旧轮次补目标，也不丢弃本批冲突

#### Scenario: 引用与未知名称

- **WHEN** 用户仅引用、讨论或否定派遣，或一个已知目标与明确未知目标并存
- **THEN** 引用、讨论和否定不构成授权，已知目标也不能因舍弃未知目标而自动放行

#### Scenario: DSH 和 Codex 分别执行

- **WHEN** 用户在主对话发送「调用 dsh 和 codex 分别审查这个模块」，两个入口均可用且宿主允许派遣
- **THEN** 主 Agent 用 `subagent` 派遣一个 DSH 原生子 Agent，并通过 `cliworker_start` 显式指定 `cli='codex'`，按 Codex 原有选型和权限流程派遣一个 Codex Worker，两项任务分别执行

#### Scenario: 分别交办时缺少原生工具

- **WHEN** 用户明确把任务分别交给 DSH 与 Codex，主 Agent 看不到 `subagent`，外部 CLI 入口可用
- **THEN** 主 Agent 告知用户如何启用原生子 Agent 工具，Codex 入口仅处理明确交办给 Codex 的任务

### Requirement: 新派遣显式 CLI 参数

新建派遣工具 SHALL 将 cli 作为必填参数，包含明确调用 Antigravity 的情况。缺失或无效 CLI MUST 在账号查询、读取选型、保存偏好和创建任务前返回工具参数错误，不得从历史调用、项目默认、标题或任务文本推断为 Antigravity 或其他 CLI，不增加用户询问。历史记录的兼容读取 SHALL 保持。

#### Scenario: Hermes 请求但工具漏参

- **WHEN** 用户本次明确要求 Hermes，主模型调用 cliworker_start 时遗漏 cli，且同对话已有 Antigravity 设定
- **THEN** 原生工具参数校验失败，不读取或使用 Antigravity 设定，不显示选型问题，不启动任何 Worker

#### Scenario: 明确 CLI 后使用对应设定

- **WHEN** 同项目存有 Antigravity 和 Hermes 设定，工具明确传 cli=hermes 或其已支持别名
- **THEN** 只查询和确认 Hermes 的模型、强度和角色；有当前对话设定则按原流程使用，新对话则确认是否沿用 Hermes 设定

#### Scenario: 全部 CLI 与旧历史

- **WHEN** 工具明确选择任一受支持 CLI，或用户查看省略 cli 的旧 Antigravity 记录
- **THEN** 新任务按显式 CLI 路由，旧记录保持原有归属；新任务不得因旧记录省略过 cli 而省略参数

### Requirement: 同目录写任务调度

Host SHALL 按以下规则放行排队任务：总运行数不超过当前并发上限；同一 Worker 同时只有一轮；同一项目主目录中，只要有一方按最终生效权限是可写任务，运行中或排在前面的任务与新任务 MUST 串行。「同目录写任务并行（隔离副本）」开关关闭时，仍 MUST 按上述主目录互斥规则调度。开关打开时，仅当新写任务与主目录中运行中或排在前面的任务冲突、且该 Worker 尚未在主目录建立原生会话时，Host SHALL 为它建立隔离副本，创建成功后放行；不冲突的任务 MUST 仍在主目录运行，只读任务 MUST NOT 建副本。已绑定隔离副本的 Worker 在副本中运行，不与主目录任务互斥。主目录正在写回合并时，同项目主目录任务 MUST 等待合并结束。写互斥与新建副本 SHALL 共用 CLI 启动时的模式判定。实际启动模式为 `plan` 时按只读调度，其余模式按可写调度，包括可在工作区编辑或经询问后改动的模式。

#### Scenario: 开关关闭

- **WHEN** 开关关闭，同一项目已有写任务在运行，又派遣一个写任务
- **THEN** 新任务排队，直到前一个结束后才在主目录启动，不创建任何副本

#### Scenario: 冲突时建副本

- **WHEN** 开关打开，同一项目已有写任务在主目录运行，又派遣一个新的写任务
- **THEN** 新任务在隔离副本中立即开始，CLI 的工作目录和原生目录参数是副本路径

#### Scenario: 不冲突时不建副本

- **WHEN** 开关打开，项目中没有运行中或排在前面的任务
- **THEN** 写任务照旧在主目录运行，不创建副本

#### Scenario: 只读任务与旧会话

- **WHEN** 开关打开，冲突的是只读任务，或是已在主目录建立原生会话的续聊
- **THEN** 该任务按原规则排队，不迁入副本

#### Scenario: 合并期间

- **WHEN** 某隔离副本正在写回项目主目录
- **THEN** 同项目主目录任务等待合并结束后才放行

#### Scenario: 跟随只读不互斥

- **WHEN** 同目录中两个均未声明 `read_only=true` 的任务跟随只读权限，且两轮实际启动模式均为 `plan`
- **THEN** 两轮不因彼此占用写互斥而排队，各自在主目录运行，不为它们新建隔离副本

#### Scenario: 显式可写仍互斥

- **WHEN** Worker 档位为显式可写，宿主只读
- **THEN** 仍按可写处理写互斥与隔离，与权限档位规格一致

### Requirement: 调用前询问开关

「CLI Worker 设置」通用页 SHALL 提供全局“调用前询问模型”开关，默认开启。开关 MUST 私有保存于通用设置；缺少该字段或旧版本配置 MUST 视为开启。关闭后，新主对话派遣某个 CLI 时，只有在该项目和 CLI 已保存完整设定（模型、强度、角色）且当前账号的目录仍提供该模型与强度时（换号本身不使设定失效，见 `continue-tasks-across-account-changes`），才 SHALL 不弹出沿用或选型问题卡而直接使用该设定；该设定 MUST 仍在启动前通过实时授权、宿主权限、CLI 开关与项目一致性检查。没有完整设定或设定失效时 MUST 回退到完整选型，不得猜测模型、强度或角色，不得套用其他项目或 CLI 的设定。

#### Scenario: 默认询问

- **WHEN** 用户从未修改开关，或升级后旧配置缺少该记录
- **THEN** 开关显示为开启，新主对话派遣时与原流程一致，先询问沿用或完整选型

#### Scenario: 关闭后直接启动

- **WHEN** 用户已关闭调用前询问，且项目和 CLI 已保存的完整设定仍有效
- **THEN** 新主对话派遣不出现任何问题卡，任务使用该设定的模型、强度与角色，且该对话记住此设定

#### Scenario: 无完整设定时回退

- **WHEN** 已关闭询问，但项目只在设置页保存了模型和强度、从未确认角色，或从未保存设定
- **THEN** 进入完整选型问题卡；完成后保存完整设定，后续新主对话可直接使用

#### Scenario: 设定失效时回退

- **WHEN** 已关闭询问，但保存的模型不在当前账号的目录或强度不受支持
- **THEN** 不静默替换模型，进入完整选型；无可用目录时返回简短错误且不启动

#### Scenario: 启动前检查失败

- **WHEN** 已关闭询问且设定通过目录检查，但宿主拒绝执行，或启动前实时授权发现模型或强度在当前账号下不可用
- **THEN** 返回明确错误且不启动任务；只是换号且模型仍可用时静默继续

#### Scenario: 设定不跨项目或 CLI

- **WHEN** 已关闭询问，但当前项目的另一个 CLI 或另一个项目没有有效完整设定
- **THEN** 该项目或 CLI 进入完整选型，不借用其他项目或 CLI 的设定；同会话互斥、同目录写任务规则与宿主规划/只读拒绝不变

### Requirement: 调用次数不是 CLI 名称

路由识别明确调用时 SHALL 忽略紧跟调用动词的次数或数量词（如「1 次」「两个」），MUST NOT 将其作为 CLI 名称解析，也 MUST NOT 因此产生未知或歧义 CLI 的提示。

#### Scenario: 调用 N 次插件派遣工具

- **WHEN** 用户消息为「请调用 1 次 CLI Worker 派遣工具」
- **THEN** 该句视为插件自身调用，不产生 CLI 路由提示

#### Scenario: 次数后接插件调用与 CLI 名

- **WHEN** 用户消息为「请调用一次 CLI Worker 派遣工具，使用 Grok」
- **THEN** 路由解析为 grok

#### Scenario: 次数后接 CLI 名

- **WHEN** 用户消息为「调用 2 次 codex cli 检查代码」
- **THEN** 路由解析为 codex

### Requirement: 子 Agent 同级派遣

主对话的直接子 Agent（CLI Worker 或 DSH 原生子 Agent）调用 `cliworker_start` 时，插件 SHALL 把新 Worker 登记在该子 Agent 所属的主对话下，与发起者同级，并保存发起者（Worker ID 或子会话 ID 与显示名）。任务树 MUST 始终只有「主对话 → 子 Agent」两层：新 Worker 不得作为任何子 Agent 的下级运行或显示。发起者 SHALL 立即收到后台 job、worker ID 与 agentName；新 Worker 的结束通知照常送到主对话。发起者可以用只读的 `cliworker_status` 查询同一主对话的 Worker；派遣与查询都 MUST NOT 阻塞等待其他 Worker 结束。

#### Scenario: Worker 派遣另一 CLI

- **WHEN** 主 Agent 派遣的 Codex Worker 调用 `cliworker_start`，要求 Claude Code 处理子问题
- **THEN** 同一主对话下新增 Claude Code Worker，与 Codex Worker 同级，记录「由 Codex-1 发起」；Codex 收到新 Worker 的 ID 与 agentName

#### Scenario: 同级 Worker 再次派遣

- **WHEN** 由 Worker 发起的 Worker 再次调用 `cliworker_start`
- **THEN** 新 Worker 仍挂在主对话下，与前两者同级，不出现下级节点

#### Scenario: 发起者结束

- **WHEN** 发起者 Worker 被停止或删除
- **THEN** 它发起的 Worker 不被连带停止或删除，按自身状态继续或结束

#### Scenario: 主对话不可用

- **WHEN** 发起者所属的主对话已删除或无法解析
- **THEN** 派遣被拒绝并说明原因，不创建 Worker 进程

### Requirement: 同级派遣的选型、档位与审批位置

子 Agent 发起的派遣 SHALL 使用与主对话派遣相同的项目设定与选型规则：有有效完整设定且用户关闭「调用前询问模型」时直接使用，否则询问用户。发起者 MUST NOT 提供或覆盖模型、思考强度、角色与会话 ID。选型和原生审批的询问 SHALL 优先使用发起者当前轮的审批位置：主 Agent 发起的轮次使用主对话，Worker 窗口续聊的轮次使用该 Worker 子会话。新 Worker SHALL 按自身档位规则运行（选过档位按所选，没选过跟随主对话预设），不继承发起者的档位。

子会话位置不可用或选型服务明确报告无法投递时，Host SHALL 使用主对话的 DSH 提问卡，选型标题以「来自 <发起者名称>：」开头。原生授权若需要询问且已指定审批位置，只在能够确定原位置尚未送达时 SHALL 回退到主对话，标题为「<请求授权的 Worker 名>（<CLI>）请求授权」。已送达或送达状态不明的原生授权 MUST 按不可用拒绝；已有答复、用户拒绝或取消 MUST NOT 触发再次询问。主对话也无法送达时 SHALL 拒绝，并记入相应 Worker 的过程。

#### Scenario: 目标 CLI 首次使用

- **WHEN** Worker 为一个在该项目尚无完整设定的 CLI 发起派遣，用户在选型卡片中取消
- **THEN** 不启动进程、不保存半套设定，发起者收到「用户取消」的明确错误

#### Scenario: 不继承高档位

- **WHEN** 发起者以「完全访问」运行，目标 CLI 未选过档位，主对话为「工作区内修改」
- **THEN** 新 Worker 以「工作区内修改」运行

#### Scenario: 发起者试图指定模型

- **WHEN** 发起者在派遣参数中附带模型或强度
- **THEN** 插件忽略或拒绝这些字段，模型和强度仍来自用户设定或用户选择

#### Scenario: 原窗口关闭后向主对话询问

- **WHEN** 用户在 W1 窗口让 W1 派出 W2，随后 W1 的会话被关闭或销毁，其原审批位置不可用
- **THEN** 若仍需选型，主对话问题标题以「来自 W1：」开头；若 W2 已开始且需要原生授权，主对话卡片标题为「W2（<CLI>）请求授权」

#### Scenario: 原窗口仍可用

- **WHEN** W1 仍可用
- **THEN** 审批照常出现在 W1 窗口，行为与修复前一致

#### Scenario: 两个位置都不可用

- **WHEN** W1 与主对话都不可用
- **THEN** 按拒绝处理，选型在发起者 W1 的过程记录「原审批窗口不可用，已拒绝」，原生授权在请求者 W2 的过程记录同一提示

#### Scenario: 原生审批已送达后出错

- **WHEN** 子会话已写入 `approval/asked` 后审批回调或决定记录失败，或 Host 无法确认送达状态
- **THEN** 按原审批不可用拒绝，不在主对话重复询问

### Requirement: 子 Agent 发起派遣的上限

子 Agent 发起的 Worker SHALL 计入「最高同时对话数」，超出部分排队。同一主对话中本轮由子 Agent 发起、尚未结束（排队中、运行中或停止中）的任务 MUST 最多 6 个；仅子 Agent 发起新派遣或续聊时 SHALL 校验此上限，超出时返回明确错误，不创建任务或启动新轮。Worker 的创建来源仅用于显示。主 Agent 的派遣与 `cliworker_followup`、用户在侧栏或 Worker 窗口发起的续聊均 MUST NOT 校验或占用这 6 个名额。

#### Scenario: 达到同时运行上限

- **WHEN** 同时运行的 Worker 已达「最高同时对话数」，又有 Worker 发起派遣
- **THEN** 新任务排队并显示排队状态，不中断已在运行的任务

#### Scenario: 超出发起上限

- **WHEN** 同一主对话已有 6 个由子 Agent 发起且处于排队中、运行中或停止中的 Worker，又有 Worker 发起派遣
- **THEN** 返回「子 Agent 发起的任务已达上限」错误，不创建 Worker

#### Scenario: 主 Agent 或用户续聊空闲 Worker

- **WHEN** 已有 6 个子 Agent 发起的未结束任务，主 Agent 用 `cliworker_followup` 或用户在侧栏、Worker 窗口续聊原由子 Agent 创建、现已空闲的 Worker
- **THEN** 不报上限，新轮正常开始且不计入这 6 个名额；同样情况下由子 Agent 发起续聊则报上限，不启动新轮

### Requirement: Pi 中止终态不报成功

Pi Worker SHALL 将原生 `agent_settled.aborted=true` 视为失败或中止，即使未收到助手错误消息；旧版本省略该字段时 SHALL 继续依据既有助手消息、终态、状态回读及退出码判断。插件 MUST 在进程范围退出后才确认停止。

#### Scenario: 新版显式中止

- **WHEN** Pi 1.1.0 或 1.5.2 返回 aborted=true，随后回读空闲且进程退出 0
- **THEN** Worker 不报告成功，保留原生中止结果

#### Scenario: 旧版正常结束

- **WHEN** Pi 1.0.4 的终态省略 aborted，且助手消息、状态回读与退出码均正常
- **THEN** Worker 保持成功结束并可用原生会话 ID 续聊

### Requirement: 正常完成先等待原生进程及范围退出

Worker 和原生分支元数据操作在正常协议管道结束后 SHALL 有界等待直接进程自然退出；进程完成后 SHALL 有界等待范围退出，只有仍未退出才终止并再次确认范围清理。直接进程回执 MUST NOT 代替范围退出证明。

#### Scenario: Windows 原生回执先于 runner 结束

- **WHEN** 桥已正常完成，隐藏窗口回执先于 Windows Job runner 结束
- **THEN** 插件等待范围自然退出，不重复发送终止破坏正在关闭的 IPC；范围确认后保留本轮结果且不暂停后续派遣

#### Scenario: 已完成但进程仍停留

- **WHEN** 正常管道结束后直接进程或其范围在对应 3000ms 宽限内仍未退出
- **THEN** 插件发出终止并继续等待范围退出，不以协议 SUCCESS 直接释放任务资源

#### Scenario: 停止或超时取消

- **WHEN** 用户停止、超时或 abort 已发生，或在宽限等待中发生
- **THEN** 不再等待自然退出宽限，立即沿现有终止流程处理，范围退出前不报告停止成功

#### Scenario: 真实清理错误

- **WHEN** waitForExit 拒绝或无法证明范围已清理，包括 EPIPE
- **THEN** 插件保留 failed、资源和全局派遣隔离，不按错误文本忽略失败

### Requirement: Pi 与 OMP 保留 Windows 原生安装目录发现

Pi/OMP 的桥、权限能力探测及账号终端环境 SHALL 保留已存在的 ProgramFiles、ProgramFiles(x86)、ProgramW6432，用于原生 Git Bash 查找；MUST NOT 修改 Host 环境或扩大无关环境白名单。

#### Scenario: PATH 仅包含 Git cmd

- **WHEN** Windows 已安装 Git/bin/bash.exe 且 PATH 只包含 Git/cmd，父环境提供 ProgramFiles
- **THEN** Pi 原生 bash 查找仍能通过传入安装目录找到 Git Bash

#### Scenario: 父环境未定义安装目录

- **WHEN** 父环境没有这些 Windows 变量
- **THEN** 不猜测目录或创建新的值，其他平台保持原行为

### Requirement: 明确指令派遣 DSH 原生子 Agent

插件 SHALL 将主对话中明确调用 `dsh`、`DeepSeek Harness`、`deepseekharness`、`harness` 或 `DeepSeek Harness 原生子 Agent` 的指令识别为 DSH 原生子 Agent 派遣，匹配时忽略别名内的大小写和空格差异，并接受紧随别名的 `cli` 或「命令行」。当前主 Agent 可用 `subagent` 且宿主允许派遣时，指引 SHALL 要求主 Agent 向 `subagent` 传入用户交办的任务。该任务 MUST NOT 调用 `cliworker_start`、进入外部 CLI 选型，或触发外部 Harness 退役及未知 CLI 提示。宿主 SHALL 负责原生子 Agent 的执行和结果交付。

#### Scenario: 直接调用 DSH

- **WHEN** 用户在主对话发送「调用 dsh 帮我总结 README」，且主 Agent 可用 `subagent` 并获宿主放行
- **THEN** 主 Agent 通过 `subagent` 派遣任务，主对话收到原生子 Agent 的结果，面板的原生子 Agent 分组在开启显示时列出该子 Agent，本次调用不打开外部 CLI 选型卡

#### Scenario: 自然语言别名

- **WHEN** 用户明确要求「调用 DeepSeek Harness」「用 deepseekharness 检查这个目录」「调用 harness 帮我审查」「调用 dsh cli 检查代码」或「用 DeepSeek Harness 原生子 Agent 审查这个模块」
- **THEN** 大小写或空格差异均指向同一 DSH 原生派遣入口，提示不包含「外部 Harness CLI 入口已移除」或「本步用户调用的 CLI 无法确定」

#### Scenario: 讨论与引用

- **WHEN** 用户仅询问「dsh 的子 Agent 是什么」「调用 dsh 和 codex 有什么区别」，或只是讨论、引用、否定派遣指令
- **THEN** 插件不生成派遣指引，主 Agent 不因此派遣原生子 Agent 或外部 CLI

#### Scenario: 当前预设没有原生委派工具

- **WHEN** 用户明确请求 DSH 原生派遣，当前主 Agent 的工具列表没有 `subagent`
- **THEN** 主 Agent 告知用户在「设置 → Agent 预设」改选包含子智能体委派工具（`subagent`）的预设后新开任务，且不通过 `workflow`、`agent()`、`subagent_fork` 或外部 CLI 代为执行该任务

#### Scenario: 委派深度已用尽

- **WHEN** 用户明确请求 DSH 原生派遣，宿主因委派深度已达「最大递归深度」而未提供 `subagent`，并在运行上下文写明剩余层级为 0
- **THEN** 主 Agent 说明原因是最大递归深度而非预设，提示在插件页的子智能体设置中调高该值；不派遣、不由主 Agent 自行代做该任务（可询问用户是否改由主 Agent 直接完成），也不改用其他执行入口

#### Scenario: 宿主拒绝原生派遣

- **WHEN** 当前主 Agent 可见 `subagent`，但 DSH 原生权限或层级检查拒绝本次调用
- **THEN** 主 Agent 如实说明失败，不宣称子 Agent 已启动，也不改用其他执行入口

### Requirement: 退役外部 Harness 记录只读

插件 SHALL 按退役的外部 CLI 身份读取 `cli='harness'` 的存量 Worker 记录。用户查看历史时 SHALL 保留原记录的归属和可读内容，续聊或重新派遣这些记录的请求 MUST 被拒绝。向外部 CLI 工具显式传入退役目标 MUST NOT 启动任务；退役 ID 和存量记录 MUST NOT 转为 DSH 原生子 Agent 或 Hermes Agent。

#### Scenario: 查看和续聊旧外部 Harness 任务

- **WHEN** 用户打开旧 Harness Worker 或要求按旧 Worker 的名称或 ID 继续
- **THEN** 插件仍能查看原始记录，续聊被拒绝且保留退役说明，不启动原生子 Agent 或外部进程

#### Scenario: 误传退役 CLI 参数

- **WHEN** 外部 CLI 的派遣工具收到 `cli='harness'` 或解析为退役身份的旧别名
- **THEN** 插件返回退役错误，不进入选型或创建任务

### Requirement: 同次派遣复用目录授权

选型授权 SHALL 携带所属主对话、项目、CLI、账号绑定、模型和强度、目录版本及可执行来源版本。启动前 SHALL 核对这些依据，未变化时复用本次授权；账号、目录或来源变化时 MUST 重新授权，项目变化时要求重新选择。询问后 SHALL 按当前账号核验答案，模型与强度仍可用时沿用答案，否则拒绝本次启动并返回原因。账号目录等待期间检测到换号仍按账号等待规则结束。不得跨派遣复用该授权；执行时复核 MUST 保留。

#### Scenario: 免询问直接启动

- **WHEN** 不需要询问、沿用有效设定直接启动
- **THEN** 目录探测由 2 轮降为 1 轮

#### Scenario: 首次询问后启动

- **WHEN** 首次选型并询问后启动，期间授权依据保持不变
- **THEN** 目录探测由 3 轮降为不超过 2 轮（选型 1 轮，询问后变化检测 1 轮）

#### Scenario: 询问期间换号

- **WHEN** 询问期间用户切换了 CLI 账号
- **THEN** 按新账号重新核验原答案，模型与强度仍受支持时沿用该答案；不受支持时报告原因，不保存这次选择或启动任务

#### Scenario: 启动前项目变化

- **WHEN** 选型到启动之间项目目录变化
- **THEN** 仍报「项目已变更，请重新选择」

### Requirement: 实时目录变化后由用户重新选型

对于 WorkBuddy 两版和 ZCode，若身份核对通过的非空实时目录不再提供所选模型或强度，Host SHALL 保持完整 ID 和强度校验，MUST NOT 自动切换同名模型、降低强度或用展示缓存授权。

#### Scenario: 卡片确认时路由消失

- **WHEN** 用户回答选型卡后，实时授权发现原路由或强度已不可用
- **THEN** 在本次派遣中最多重新询问一次，明确提示目录变化，只有用户确认且实时验证通过才保存和启动

#### Scenario: 续聊时同名模型的 ID 已变化

- **WHEN** 原 Worker 续聊准入发现已保存的完整 ID 或强度从实时目录消失
- **THEN** 不启动 CLI 任务，保留偏好和原会话，提供明确错误及输入框模型菜单的改选指引，菜单可读取新目录
- **AND** 用户明确改选并重发后，仍须实时授权，沿用原会话

### Requirement: 限制性分句不是 CLI 名称

识别本步派遣目标时，SHALL 把后续分句里的「不要改用其他 CLI」「列出支持的 CLI」等说法当作限制或普通内容，不得当作 CLI 名称，也不得因此给出「CLI 无法确定」的提示。已写明的 CLI SHALL 保持为派遣目标；同一句写出的多个 CLI 仍按多目标处理，MUST NOT 只取其中一个。

#### Scenario: 指定 CLI 并禁止改用其他 CLI

- **WHEN** 用户说「用 Codex 写 a.txt，不要改用其他 CLI」
- **THEN** 派遣目标为 Codex，不返回候选错误

#### Scenario: 只提出设定要求

- **WHEN** 用户说「请派一个 Codex CLI Worker 新建文件。用已保存的模型设定，不要改用其他 CLI」
- **THEN** 插件不追加「本步用户调用的 CLI 无法确定」提示，由主 Agent 按用户写明的 Codex 派遣

#### Scenario: 逗号分隔的多个 CLI

- **WHEN** 用户说「用 codex 写 a，agy cli 写 b」
- **THEN** 仍判为多个目标，不只派遣 Codex
