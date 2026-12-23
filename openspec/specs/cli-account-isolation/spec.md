# cli-account-isolation Specification

## Purpose

约束全部 CLI 只读取并使用自身登录或独立 API 配置，在模型发现、选择、排队与续聊中保持同一账号来源，阻止跨 CLI 凭据回退和旧快照复活。

## Requirements

### Requirement: 自身账号来源
Host SHALL 仅识别各 CLI 自身原生账号目录、插件内该 CLI 登录目录、自己配置的 API Key 和私有环境文件。Host 凭据引用、继承的通用密钥及其他 CLI 账号 MUST 不成为本 CLI 登录证据或由插件注入执行。原生登录同一服务商属于本 CLI 自身来源，不按服务商名称误判跨 CLI；插件不额外提供操作系统级文件禁读隔离。

#### Scenario: 只有其他账号
- **WHEN** 仅 Harness 或其他 CLI 有账号
- **THEN** 本 CLI 无可用模型，任何入口均不能启动模型任务

#### Scenario: 自身 API 配置
- **WHEN** 用户在该 CLI 自身配置中设置 API Key 或私有环境引用
- **THEN** 只允许当前账号确认支持且 CLI 能执行的模型；Claude 自身显式网关配置按其专门目录规则处理。通用环境及其他 CLI 文件引用无效

#### Scenario: Claude 自身配置与继承路由环境
- **WHEN** CC Switch 在 Claude 自身 settings 中写入路由，同时宿主继承了旧的凭据或模型变量
- **THEN** 当前自身 settings 决定查询及执行来源；继承变量被该进程覆盖，不单独作为账号证据，不影响其他 CLI 或改写原生配置

### Requirement: 账号绑定和执行重检
Host SHALL 以不含秘密的账号来源版本绑定目录与任务，在保存选型、启动、出队及续聊时重新检查。适用于全部 CLI：任何轮次（新派遣的首轮、已有任务的后续轮次）遇到换号时，Host SHALL 以当前登录的自身账号重新授权用户已选的模型与强度，可用即按「换号后自动续接」绑定当前账号继续，MUST 不向用户显示换号说明。当前没有可用的自身账号，或所选模型、强度在当前账号下不可用时，MUST 阻止任务，不能静默换模型或 CLI，也 MUST 不恢复旧账号凭据。同账号续期 SHALL 以当前原生来源仍存在且身份一致为前提。

#### Scenario: 选型与排队期间换号
- **WHEN** 用户回答新任务的选型期间或新任务首轮排队期间换号或切换来源
- **THEN** 以当前账号重新授权用户的选择；可用则静默继续并绑定当前账号，不可用时按模型不可用处理；退出后无账号时提示登录

#### Scenario: 续聊与旧快照
- **WHEN** 原账号已经退出或换号，当前 CLI 已登录另一自身账号，且原模型与强度在当前账号下可用
- **THEN** 按「换号后自动续接」在当前账号下继续，不恢复旧账号或覆盖当前来源，不要求新建任务

#### Scenario: 已退出且无当前账号
- **WHEN** 续聊时该 CLI 没有已登录的自身账号
- **THEN** 拒绝启动并提示登录，历史可查看，不使用旧 Worker 中残留的凭据

#### Scenario: 退出后重新登录原账号
- **WHEN** 已有任务的 CLI 原账号退出期间续聊被拒，之后再登录原账号并续聊
- **THEN** 退出期间不启动进程、保留原会话与绑定；重登后以原生续接继续同一会话，不追加改绑说明

#### Scenario: 历史任务没有账号绑定
- **WHEN** 升级前的历史任务没有可核验的原账号绑定
- **THEN** 视同换号，按「换号后自动续接」绑定当前账号续接；当前无可用账号时拒绝并提示登录

#### Scenario: 权限与强度撤销
- **WHEN** 账号未变或已改绑，但所选模型或强度在当前账号下不再可用
- **THEN** 启动前拒绝，不发送 prompt，不选择替代项，提示重新选择模型；提示只说明模型或强度不可用，不提换号

#### Scenario: 同一次启动内来源竞态
- **WHEN** 一次启动的准备阶段与实际启动之间账号来源发生 A→B→A 或其他变化
- **THEN** 按准备快照核对，不以旧准备启动；尚未启动 CLI 时静默按当前账号重新授权一次，再次变化才拒绝本次启动

#### Scenario: 模型目录读取期间换号
- **WHEN** 选型卡、任务模型菜单或设置页读取模型目录期间账号变化
- **THEN** 静默改读当前账号的目录一次，不显示换号错误；读取期间再次变化才报告失败

#### Scenario: 已保存设定遇到换号
- **WHEN** 项目或对话已保存完整设定（含关闭“调用前询问模型”后的直接派遣），之后换号
- **THEN** 当前账号目录仍提供该模型与强度时，设定继续有效、不弹出问题卡，启动时以当前账号实时授权；不提供时回退完整选型

#### Scenario: 原生续期无法保护当前账号
- **WHEN** OpenCode OAuth 等原生续期缺少版本条件写回，无法阻止退出或换号后恢复旧凭据
- **THEN** 保留真实登录状态，该模式返回空目录并拒绝执行；同一 CLI 自身 API 配置仍可按当前账号范围开放

### Requirement: 安全迁移及生命周期
升级 SHALL 停用旧 Host 路由和派生认证快照，只清理可确定由插件生成的配置；原生账号、插件登录账号、会话和偏好 MUST 保留。凭据不得返回客户端或入日志，清理未确认退出的进程前不能删除快照或放行后续任务。

#### Scenario: 旧配置升级
- **WHEN** 旧部署保留 Host 引用、自动生成 provider 或凭据快照
- **THEN** 引用不生效，派生状态按本 CLI 当前账号重建，旧偏好不静默转换

#### Scenario: 清理失败
- **WHEN** 元数据或模型进程范围退出无法确认
- **THEN** 保留相关私有状态并阻止后续任务，不报告停止成功

### Requirement: 登录与执行来源贯通
在插件内为 Hermes 建立的原生登录目录 SHALL 成为 Hermes 独立的自身来源，账号状态、模型发现及执行 MUST 使用一致的来源选择。显式切换至插件 Hermes 账号上下文后，退出不得自动回退到全局旧账号；原生全局数据保留。

#### Scenario: 独立 Hermes 登录
- **WHEN** 用户通过插件 Hermes 原生菜单建立自身账号
- **THEN** 账号状态、目录和新任务均识别该目录；只有该 CLI 真实原生登录流程或自身 API 配置被允许，其他工具导入来源仍被拒绝

#### Scenario: 插件 Hermes 账号退出
- **WHEN** 插件 Hermes 自身登录目录的账号被退出或更换
- **THEN** 状态和模型同步失效或重新核对；旧任务不能用全局账号或旧快照继续执行

#### Scenario: 全局账号保持
- **WHEN** 插件准备和关闭独立 Hermes 账号菜单
- **THEN** 不复制外部账号、不删除原生账号、不覆盖原生配置和历史；只保留该插件登录来源及必要的私有状态

### Requirement: Hermes Nous 账号绑定
Hermes Nous 的登录摘要、模型发现与执行 SHALL 使用相同的自身来源和原生认证路由。账号版本 MUST 绑定原生运行时实际使用的认证，保存、出队、启动与续聊继续执行现有重检；静态配置或过期快照不得恢复退出的账号。

#### Scenario: 当前原生运行认证
- **WHEN** 原生 Nous 账号包含网页登录令牌和运行时认证字段
- **THEN** 模型查询与绑定核对原生实际用于推理的字段、当前身份和路由，不仅检查任意非空令牌

#### Scenario: 账号改变或注销
- **WHEN** 查询过程中或已选模型后，当前自身账号退出、换号或不可用
- **THEN** 旧模型结果和选型失效，不回退全局账号、不从旧 Worker 恢复认证

### Requirement: Claude 官方账号操作独立于网关
Claude 官方登录和退出 SHALL 使用当前原生账号目录与官方认证端点，独立于当前自身网关可达性及其 API 凭据。macOS 与 Windows MUST 保留 CC Switch 路由、原生账号和会话，且拒绝无法安全隔离的账号目录重定向或强制托管覆盖。

#### Scenario: 路由关闭或旧环境仍存在
- **WHEN** 用户关闭 CC Switch 路由后从插件登录官方 Claude 账号
- **THEN** 原生官方登录流程可启动，旧的路由环境不会阻塞或把登录指向代理

#### Scenario: 登录时路由仍在运行
- **WHEN** 用户在自身 API 路由配置存在时启动官方登录或退出
- **THEN** 操作仅作用于官方账号存储，路由 settings 不变；路由开启时新任务仍使用自身选定路由

#### Scenario: 无法覆盖的托管来源
- **WHEN** 原生托管配置强制认证或账号目录来源，无法安全选择官方账号
- **THEN** 返回明确的来源错误，不启动登录或使用其他账号

### Requirement: 跨平台原生账号文件读取
Host SHALL 在 macOS 与 Windows 读取 OpenCode、Hermes、Pi 原生账号及私有元数据文件前后检查路径与已打开文件的身份，拒绝符号链接、非普通文件、多硬链接及读取期间的路径替换。平台不支持 `O_NOFOLLOW` 时 MUST 保留相同的拒绝行为；来源错误不得暴露账号内容。POSIX 私有 mode 与 Windows ACL SHALL 按平台能力分别解释，不以 Windows `stat.mode` 宣称私有 ACL 已验证。

#### Scenario: 原生账号文件是符号链接
- **WHEN** 上述 CLI 的账号或私有元数据文件路径指向符号链接，即使当前平台没有 `O_NOFOLLOW`
- **THEN** 账号状态不可用，不读取并使用链接目标中的凭据，不将目标账号视为已登录

#### Scenario: 打开或读取期间文件被替换
- **WHEN** 账号路径在初次检查后、打开或读取期间改为另一个文件或符号链接
- **THEN** 来源检查失败，不返回替换文件中的账号，不暴露其秘密

#### Scenario: 原生普通文件保持稳定
- **WHEN** 账号文件及其路径在检查、打开和读取期间保持同一普通文件身份
- **THEN** 按当前原生账号解析状态，不更改原生内容、目录或账号

### Requirement: 独占账号按账号排队
Pi/OMP 的 OAuth 账号由来源绑定的共享存储与 Host 租约独占。已入运行队列的一轮在进程启动前遇到占用时 SHALL 退回原队列位置且不占并发名额，在本 Host 中持有同一账号的任务结束后或定时重试时再次授权；检测到与入队授权不同的账号绑定时，SHALL 重新读取当前绑定并按当前账号复核原选型，通过后继续。停止排队任务 MUST 立即结束且不再尝试。

派遣检查遇到占用时 SHALL 只使用同一账号最近一次已验证的目录完成选型与入队。无可用目录缓存时，SHALL 在所属主对话登记可见、可取消且不占并发名额的账号等待，账号释放后继续查询目录及选型，等待不受原约 30 秒时限限制。账号目录等待期间检测到绑定变化 MUST 结束该次等待并报告账号已变更。发起者本轮自身正持有同一租约且无可用缓存时 MUST 立即拒绝等待。其他错误 MUST 照常报告。插件 MUST NOT 让同一 OAuth 账号同时运行多个进程。

#### Scenario: 并行派遣同一 OMP 账号
- **WHEN** 主 Agent 同时派遣多个使用同一 OAuth 账号的 OMP 任务
- **THEN** 所有派遣成功入队，任务逐个运行，等待中的任务显示排队，不出现「账号正被使用」失败

#### Scenario: 账号被占用时让出名额
- **WHEN** 一个 OMP 任务因账号被占用而等待
- **THEN** 其他 CLI 的任务可以使用空出的并发名额运行

#### Scenario: 等待中停止
- **WHEN** 用户停止正在等待账号的任务
- **THEN** 任务以用户停止结束，之后不再尝试授权或启动

#### Scenario: 等待期间换号
- **WHEN** 派遣检查正在等待被占用账号的目录，检测到绑定已变为其他账号
- **THEN** 结束该次账号等待，报告账号已变更，不使用旧目录或替换为新账号继续等待

#### Scenario: 无缓存且账号长期被占用
- **WHEN** Pi 或 OMP 账号被另一 Worker 占用 5 分钟且无有效目录缓存，主 Agent 发起新派遣
- **THEN** Worker 显示等待账号空闲，不因超过 30 秒失败；释放后继续选型或沿用有效设定，完成授权后启动

#### Scenario: 主 Agent 取消等待
- **WHEN** 用户或主 Agent 停止正在等待账号的派遣
- **THEN** 立即取消并移除该等待，不启动或残留该派遣的进程；账号释放后不再重试

#### Scenario: 运行队列中换号
- **WHEN** 已按账号 A 受理的任务在运行队列中等待，启动复核时当前账号已切到 B
- **THEN** 按 B 重新授权原模型与强度，确认仍可用后启动；无法授权时报告原因，不启动该轮

### Requirement: macOS Antigravity 账号读取系统钥匙串
在 macOS 上，Host SHALL 区分钥匙串条目缺失与读取失败来确定 Antigravity 登录状态与账号绑定：先读系统钥匙串中 service `gemini`、account `antigravity` 的条目（通过参数数组调用 `/usr/bin/security` 并在 Host 进程内解码）；只有钥匙串读取失败时，才读 `~/.gemini/jetski-standalone-oauth-token`。钥匙串正常读取时 MUST 以结果为准，不读文件；明确条目不存在时 MUST 视为未登录，即使旧令牌文件仍在。钥匙串读取失败且文件不存在或无法解析时 MUST 报告无法读取，不判为已登录或未登录。凭据、令牌与条目原文 MUST NOT 写入日志、事件、持久化文件或界面。同一账号的绑定版本 MUST NOT 因登录在钥匙串与文件之间切换而改变。

#### Scenario: 原生退出后
- **WHEN** 用户在 agy 中 `/logout` 后，钥匙串读取明确返回条目不存在，旧令牌文件仍存在（包括有效或损坏内容）
- **THEN** 设置页显示未登录；续聊拒绝启动并提示登录，原会话与绑定保留

#### Scenario: agy 回退到令牌文件
- **WHEN** 本次钥匙串读取失败或超时，且存在可解析的 agy 登录令牌文件
- **THEN** 设置页显示已登录及邮箱，模型目录与派遣可用，绑定与原钥匙串来源相同

#### Scenario: 重新登录原账号
- **WHEN** 用户重新登录同一 Antigravity 账号，钥匙串条目重新写入
- **THEN** 设置页显示已登录及邮箱；已有任务以原绑定原生续接，不追加改绑说明

#### Scenario: 在 agy 中换到另一账号
- **WHEN** 钥匙串条目对应另一账号，令牌文件仍属原账号
- **THEN** 绑定按钥匙串中的账号计算，与原账号不同，按换号处理

#### Scenario: 钥匙串不可读
- **WHEN** `/usr/bin/security` 以非「条目不存在」的状态失败、超时或输出无法解析，且没有可解析的令牌文件
- **THEN** 显示无法读取 macOS 钥匙串中的 Antigravity 账号，拒绝绑定，不启动任务

### Requirement: 元数据优化不复活账号
能力元数据缓存 SHALL 不保存或复活可执行认证；每次授权与任务边界 MUST 从当前原生自身来源重读账号和配置，换号、退出、撤销以及路由变化立即使旧绑定不可用。

#### Scenario: 缓存命中但账号退出
- **WHEN** MiMo 能力缓存仍有效而当前自身账号已删除或更换
- **THEN** 拒绝旧任务或要求重新选择，不从能力缓存恢复凭据，不跳过绑定与权限重检

#### Scenario: 并发取消与失败
- **WHEN** 重复查询中某一调用取消或能力查询失败
- **THEN** 取消自身等待和受管资源，失败不发布半成品目录，不影响其他请求的账号核对

### Requirement: Antigravity Windows 原生账号来源
Windows 上 Antigravity 账号核对 SHALL 使用交互式用户会话中原生 Credential Manager 的固定凭据目标，且只向插件返回状态、稳定主体摘要和安全账号标签。凭据正文 MUST 不进入 Gateway、日志或持久化缓存。

#### Scenario: 浏览器授权与终端兑换均已完成
- **WHEN** 用户在 Windows 原生终端完成 OAuth 兑换，账号保存在 Credential Manager 而无明文令牌文件
- **THEN** Desktop 能识别同一账号并绑定目录与任务；SSH 会话无法访问凭据时报告来源不可用，不误报桌面账号退出

#### Scenario: 原生凭据不可读或格式未知
- **WHEN** 原生账号存储不可访问、格式未知或当前主体已改变
- **THEN** 返回安全诊断并拒绝旧绑定，不输出凭据，不从其他账号来源补齐

### Requirement: Hermes 同源 OAuth 自动续期
macOS 与 Windows SHALL 共用 Hermes Nous 续期逻辑。有效短期访问令牌不触发刷新；同一明确账号的访问令牌临近过期或已过期且有原生刷新凭据时，插件 SHALL 在账号、目录及任务准入检查中允许一次有界非交互原生续期，随后重读原生状态。刷新 MUST 保持账号来源、主体、组织、客户端及路由，且不得登录另一账号、创建匿名身份、打开浏览器或调用模型。原生持久化接口 MUST 在轮换前确认可用，支持已核验的新旧续期契约，未知契约不得消耗刷新凭据。

#### Scenario: 短期令牌到期而登录仍可续期
- **WHEN** 自身 Nous 访问令牌已到期或低于原生可用 TTL，原生刷新凭据存在且来源及主体可确认
- **THEN** 在原生锁内刷新并立即保存轮换凭据，再核对同一主体，账号与模型检查可继续；令牌轮换不使原有同主体绑定失效

#### Scenario: 健康令牌与并发检查
- **WHEN** 令牌仍有足够有效期，或多个同账号状态/目录/派遣检查同时到达
- **THEN** 健康令牌仅做本地读取；需要续期时同目录不并发轮换，取消和账号操作等待进程范围清理，不在退出账号后写回旧登录

#### Scenario: 原生共享状态与凭据池
- **WHEN** 刷新涉及原生共享状态或既有同源凭据池行
- **THEN** 只接受同主体同路由的可核验原生状态并按原生锁序保持轮换一致；不同主体、来源不明、已删除账号或不支持契约明确拒绝，不导入外部凭据，不清除禁用、额度、冷却或用户元数据

#### Scenario: 临时失败与必须重登
- **WHEN** 原生续期遇到网络/超时/临时服务故障，或明确返回终止鉴权错误/缺失刷新凭据
- **THEN** 前者显示暂时无法续期并可重试，后者才要求重新登录；保留现有凭据，不泄露令牌、原始授权响应或 URL

#### Scenario: 原生升级要求显式续期语义
- **WHEN** 已核验的原生共享存储接口要求区分续期与重新登录
- **THEN** 以续期语义保存同主体状态并重读确认，不按重新登录覆盖身份；旧版单参数接口仍可正常续期

#### Scenario: 未知持久化契约
- **WHEN** 原生共享写入函数不能绑定到已核验的续期调用方式
- **THEN** 在请求刷新、修复共享镜像或写入凭据之前返回不支持安全续期，不以捕获调用错误后重试的方式猜测协议

### Requirement: Hermes 原生环境记录不阻断自身账号
Hermes 原生在 `gh` 已登录时会把无令牌的环境 Copilot 记录（`copilot`/`gh_cli`/`api_key`）写入插件自身账号目录。Host SHALL 在该记录未被 `auth.active_provider` 或 `config.yaml` 任何位置选择时，不把它视为外部账号来源，自身账号的登录终端、状态、续期与执行照常进行。Copilot 一旦被选择，该记录 MUST 仍按外部账号拒绝。守卫拒绝 MUST 以固定原因显示在账号终端、状态与续期结果中，MUST NOT 被改写为安装错误或“稍后刷新”。

#### Scenario: 原生选择器写入环境 Copilot 记录
- **WHEN** 插件 Hermes 账号目录的凭据池含未被选择的 `gh_cli` Copilot 记录，且 Nous 自身登录已过期但可续期
- **THEN** 账号终端可以打开，状态查询正常续期并显示已登录，不读取或复制 `gh` 凭据

#### Scenario: 已选择 Copilot
- **WHEN** 插件 Hermes 配置在 model、auxiliary、MoA 或 fallback 中选择了 Copilot，凭据池含 `gh_cli` 记录
- **THEN** 账号终端、状态与续期均拒绝，并显示「Hermes 含外部账号来源，请使用自身登录」，不启动原生续期

### Requirement: 换号后自动续接
全部 CLI 的已有任务续聊、排队续聊、分支及子对话换模型遇到账号绑定变化时，Host SHALL 在当前 CLI 已登录自身账号、且原模型与强度经当前账号目录授权后，自动把任务改绑到当前账号并继续，MUST 不弹出确认。改绑 MUST 静默完成：时间线、过程区和错误中都 MUST 不出现换号或改绑说明，也不含凭据或账号标识。读取旧版本写入的记录时，其中的换号说明 SHALL 不再显示，旧的改接说明 SHALL 改用不提账号的文案。运行中的进程 MUST 不因换号被改绑；换号后发送的运行中引导消息 SHALL 转为排队，在下一轮于当前账号下发送。

#### Scenario: 换到另一账号后续聊
- **WHEN** 任务原绑定账号 A，用户已在该 CLI 改登账号 B，B 下原模型与强度可用，用户发送续聊
- **THEN** 不提示用户，任务改绑 B 并续接；时间线不出现换号说明

#### Scenario: 读取旧版本记录
- **WHEN** 任务记录中有旧版本写入的「账号已变更，已改用当前账号继续」或提及当前账号的改接说明
- **THEN** 时间线不显示前者，后者改为「原会话无法续接，已在新会话中继续」等不提账号的文案，附带记录条数保留

#### Scenario: 同一账号凭据格式变化
- **WHEN** 同一账号的原生凭据改写为新格式，导致绑定版本变化
- **THEN** 与换号同样自动改绑续接，不提示用户

#### Scenario: 排队中的续聊遇到换号
- **WHEN** 续聊排队期间用户换号
- **THEN** 出队时按当前账号重新授权后改绑执行，不因原绑定失效而丢弃排队消息

#### Scenario: 运行中换号并发送引导
- **WHEN** 本轮进程仍在运行，用户换号后发送引导消息
- **THEN** 该消息转为排队，本轮进程不受影响；下一轮在当前账号下发送

#### Scenario: 新账号下原模型不可用
- **WHEN** 换号后原模型或强度不在当前账号的授权目录中
- **THEN** 不改绑、不发送 prompt，按现有选型提示要求重新选择模型

### Requirement: 原生续接失败时自动改接
改绑后，Host SHALL 按 CLI 的跨账号续接方式表决定先尝试原生续接或直接改接；已确认无法续接或本地预检确认原生会话不在当前账号的会话存储中时 SHALL 直接改接，MUST 不先发起注定失败的原生续接。原生续接在产生任何回复或工具事件前失败时，Host SHALL 在当前账号下为同一任务建立新的原生会话，以插件保存的此前公开记录作为有界上下文先行发送，再发送本次消息；上下文 MUST 标明来自插件历史且不是新指令，MUST 不额外调用模型生成摘要。已产生回复、工具事件或成功的最终结果后，或本轮已向原生进程提交引导后的失败 MUST 照常报告，不改接；用户停止时 MUST 不改接。

#### Scenario: 原生续接被拒
- **WHEN** 改绑后原生续接返回错误，且尚未产生回复或工具事件
- **THEN** 自动在当前账号建立新会话，附带此前记录并发送本次消息；任务保持为同一个，时间线以「原会话无法续接，已在新会话中继续」说明已改接及附带的记录条数，不提账号

#### Scenario: 换号后分支首轮被拒
- **WHEN** 分支子任务的原生分支在首轮才创建（如 Claude 延迟分支），改绑后这一轮在产生回复或工具事件前失败
- **THEN** 按原生续接被拒同样改接一次，新会话附带分支截点前的记录；改接也未建立新会话时恢复待分支状态

#### Scenario: 已知无法续接
- **WHEN** 跨账号续接方式表标记该 CLI 无法跨账号续接，或预检发现原生会话不在当前账号的会话存储中
- **THEN** 不尝试原生续接，直接改接

#### Scenario: 已开始执行后失败
- **WHEN** 原生续接已产生回复或工具事件后失败
- **THEN** 报告本轮失败，不自动改接或重试，避免重复执行写操作

#### Scenario: 用户停止
- **WHEN** 用户在原生续接过程中停止任务
- **THEN** 等待进程范围清理确认后报告停止，不改接

#### Scenario: 历史超出上下文预算
- **WHEN** 插件保存的此前记录超过改接上下文预算
- **THEN** 保留首轮用户需求和最近的完整轮次，省略部分明确标注被省略的条数；单条记录超过上限时标注已截断

#### Scenario: 引导已提交
- **WHEN** 改绑后的续接轮次已向原生进程提交引导消息，之后在产生回复前失败
- **THEN** 报告本轮失败，不改接，避免新会话缺少已被接收的引导

### Requirement: 改接后的会话状态
改接后的 Token 用量 SHALL 累加已取得的会话级回执。两份回执相加时，只有双方都报告的分项才计入。整份回执缺失时，SHALL 显示已有的会话级用量；两方均无可显示回执时不显示用量。新会话只有轮次级回执时，SHALL 单独显示该轮用量。上下文占用 SHALL 只显示新会话自身的数值。

Host SHALL 在私有账号绑定记录中分别保存最近一次启动所用的账号绑定，以及待重建的目标账号绑定与待续接的原生会话 ID。最近一次启动绑定可在续接失败时已更新。存在有效待重建标记时，当前账号与标记的目标账号一致才允许按跨账号规则改接。旧记录只有会话标记但没有匹配的私有账号标记时，SHALL 清除旧标记。切回原账号时 SHALL 尝试续接原会话，按普通失败规则处理。原生续接已观察到输出或工具事件、正常完成，或改接取得不同的新会话 ID 时，SHALL 清除标记。改接未建立新会话时，任务 SHALL 恢复原会话及之前的用量状态，并保留待重建标记。改接成功后，从改接之前的消息创建原生分支 MUST 明确拒绝，不得把旧会话的截点套到新会话。

#### Scenario: 改接后的用量统计
- **WHEN** 任务改接到新会话后，新会话报告了会话级 Token 用量
- **THEN** 任务显示的 Token 用量为此前各会话与新会话之和；上下文占用为新会话自身的数值；改接未建立新会话时恢复原会话及其原有用量，不重复计入

#### Scenario: 改接失败后重试
- **WHEN** 改绑后原生续接与改接都在建立新会话前失败，用户随后仍在同一重建来源账号下再次发送
- **THEN** 仍先尝试原生续接，失败后再次改接；不会因绑定已更新而直接报告失败

#### Scenario: 从改接前的消息分支
- **WHEN** 任务已改接到新会话，用户从改接之前的消息创建分支
- **THEN** 明确拒绝并提示从改接之后的消息分支

#### Scenario: 切回原账号后重试
- **WHEN** 账号 A 切到 B 后续聊在输出前失败，再切回 A 续聊又遇瞬态错误
- **THEN** 本轮沿用 A 的原生会话，若续接失败则按普通失败报告，不新建会话、不改用历史摘要

#### Scenario: 重建来源账号重试成功
- **WHEN** 在 B 下重试成功
- **THEN** 清除待重建标记

#### Scenario: 重建来源账号再次出错
- **WHEN** 当前账号 B 与待重建目标一致，续接再次在输出前失败
- **THEN** 按现有跨账号续接规则处理

#### Scenario: 整份用量回执缺失
- **WHEN** 改接后旧会话或新会话缺少会话级用量回执
- **THEN** 只有一方提供会话级用量时显示该方回执，新会话仅报告轮次级用量时单独显示该轮用量；无可显示回执时省略用量，上下文占用仍取新会话自身数值

### Requirement: Antigravity 仅含邮箱的原生凭据
Antigravity 原生凭据（Windows 凭据管理器 `gemini:antigravity` 或 `~/.gemini/jetski-standalone-oauth-token`）不含可用 `id_token` 主体但含 `id_token_email` 时，Host SHALL 在本地登录有效的前提下以该邮箱（经安全邮箱校验、小写）作为账号标签与绑定主体。存在可用 `id_token` 主体时 MUST 继续以其为准。邮箱缺失或不安全时 MUST 拒绝绑定，且凭据 blob、令牌 MUST NOT 越过帮助进程或进入投影。

#### Scenario: agy 1.4.x 新凭据格式
- **WHEN** 已登录的 Antigravity 凭据只有 `token` 与 `id_token_email`
- **THEN** 账号显示该邮箱，绑定成功，模型目录与派遣可用

#### Scenario: 同一邮箱续期与大小写
- **WHEN** 原生续期改写了访问或刷新令牌，或邮箱仅大小写不同
- **THEN** 绑定版本不变

#### Scenario: 换号
- **WHEN** `id_token_email` 改为另一邮箱，或凭据由仅邮箱格式变为含 `id_token` 主体
- **THEN** 绑定版本改变，原选型与续聊按账号改变处理

#### Scenario: 邮箱缺失、不安全或未登录
- **WHEN** 既无 `id_token` 主体也无安全邮箱，或本地登录已过期
- **THEN** 拒绝绑定并提示无法确认当前自身账号，不启动任务

### Requirement: Codex 自身自定义路由
Codex 自身配置（`CODEX_HOME/config.toml` 及项目各级 `.codex/config.toml`）启用自定义 provider、自定义地址或 profile 时，Host SHALL 把这条路线视为 Codex 的自身来源，不再因无法识别账号而拒绝。账号来源版本 SHALL 由该路线的配置文件内容、路由环境变量及配置 `env_key` 所指环境变量的值、`auth.json` 内容的 SHA-256 摘要组成，MUST 不保存、不返回或记录其原文。任一项变化 SHALL 视为换号，按「换号后自动续接」处理。插件 MUST 不解析或改写中转地址，派遣参数不追加 provider 覆盖，执行仍由 Codex 读取用户自身配置；启动 Codex 时 SHALL 只额外传入自身配置 `env_key` 所指、且宿主进程中存在的变量，不传其他继承凭据。

#### Scenario: 中转配置派遣
- **WHEN** Codex 配置 `model_provider` 指向自定义中转，且命令行直接运行 Codex 可正常使用
- **THEN** 插件派遣不再报「无法确认当前自身账号」，按 Codex 自身配置执行

#### Scenario: 中转密钥或配置变化
- **WHEN** 用户修改中转配置文件、`env_key` 所指环境变量或 `auth.json`
- **THEN** 账号来源版本改变，已有任务按换号后自动续接处理，不复用旧版本

#### Scenario: env_key 指定的密钥变量
- **WHEN** 中转配置以 `env_key` 指定密钥变量，且宿主进程中存在该变量
- **THEN** 派遣、续聊与分支启动的 Codex 进程获得该变量，其他未指定的继承凭据不传入

#### Scenario: 只有继承的路由环境变量
- **WHEN** Codex 自身配置未声明路由，只有宿主继承的 `OPENAI_API_KEY`、`OPENAI_BASE_URL` 等变量
- **THEN** 仍按继承凭据拒绝，不把它们当作 Codex 自身中转路线

#### Scenario: 官方账号路径不变
- **WHEN** Codex 未配置任何自定义路由
- **THEN** 仍只接受官方 API Key 或 ChatGPT 登录，绑定与原有实现相同

#### Scenario: 配置读取不安全或格式无效
- **WHEN** 适用的配置文件或 `auth.json` 为符号链接、多重硬链接、读取中被改动，或 `auth.json` 不是 JSON 对象
- **THEN** 仍报无法确认账号，不以部分内容生成来源版本

### Requirement: OpenCode 与 MiMo 不读入未核验配置及其他 CLI 数据
OpenCode 的模型发现、Worker 与插件内登录 SHALL 只合并插件私有配置目录、插件写入的配置和插件已核验的账号档案；用户主目录下的 `.opencode` 配置目录 MUST 不参与配置合并、命令/agent 加载或依赖安装。MiMo 的模型发现、Worker 与插件内登录 MUST 不把其他 CLI 的会话记录导入 MiMo 数据库。MiMo 自身的全局、主目录与项目配置 SHALL 保持为其账号和模型来源，不因本隔离改变。用户自己的 OpenCode 与 MiMo skill SHALL 仍可被 CLI 发现和使用。

#### Scenario: 主目录 .opencode 定义了 provider 或 MCP
- **WHEN** 用户主目录的 `.opencode/opencode.json` 为所选 provider 设置了其他 `apiKey` 或 `baseURL`，或定义了 MCP 服务器
- **THEN** OpenCode Worker 与模型发现仍按插件核验的账号档案执行，所选 provider 的地址与凭据不被覆盖，该 MCP 不被加载

#### Scenario: 主目录 .opencode 中的 skill
- **WHEN** 用户把 skill 放在主目录 `.opencode/skills` 或 `.opencode/skill`
- **THEN** 该 skill 仍出现在 OpenCode Worker 可用 skill 中，且 CLI 不在该目录写文件或安装依赖

#### Scenario: Claude Code 会话记录存在
- **WHEN** 用户主目录有 Claude Code 会话记录，插件为 MiMo 运行模型发现、派遣 Worker 或打开登录
- **THEN** MiMo 数据库不新增来自 Claude Code 的导入会话；此前已导入的会话保留不动

#### Scenario: MiMo 自身配置
- **WHEN** 用户的 MiMo 全局配置、`~/.mimocode` 或项目 `mimocode.json` 定义了 MiMo 自身 provider 与模型
- **THEN** 模型发现与 Worker 继续使用这些来源，已有的配置检查（外部引用、远程配置拒绝）照常生效

#### Scenario: Worker 中运行的命令
- **WHEN** OpenCode Worker 通过原生 shell 工具运行命令
- **THEN** 命令看到的仍是用户真实的 `HOME`，Git、SSH 等用户工具配置不受隔离影响

### Requirement: 账号终端启动前等待同一 CLI 的读取收尾
Host SHALL 在启动某 CLI 的账号终端前，等待该 CLI 已取消的账号查询与模型目录读取通道的进程范围全部退出，并复查清理隔离状态；终端占用期间 MUST NOT 启动该 CLI 新的展示查询或模型目录读取，终端清理成功后才恢复，清理未确认时保持拦截。

#### Scenario: 模型目录读取仍在进行时打开登录终端
- **WHEN** 用户在账号窗口选择服务商登录，而同一 CLI 的模型目录读取尚未结束
- **THEN** Host 先取消并等待该读取退出，再准备并启动账号终端，不因进程冲突启动失败

### Requirement: 登录结束后账号窗口立即显示新凭据
Host SHALL 在终端启动前读取登录基线，并在进程清理、运行目录释放与账号缓存作废之后才发布成功状态；Client SHALL 在登录结束、返回列表或保存服务商后，为打开中的账号窗口直接读取带操作句柄的新状态，迟到的旧窗口读取 MUST 被丢弃。

#### Scenario: 快速完成登录
- **WHEN** 用户在 OMP、Pi、OpenCode、Kimi、Hermes 或 ZCode 的账号窗口完成登录并返回列表
- **THEN** 列表与连接页摘要立即包含新凭据，不需要等待后台刷新

### Requirement: 原生模型配置文件中的服务商可删除
Pi 与 OMP 原生模型配置文件中的服务商 SHALL 在账号窗口提供「删除」，经内联确认后只移除该服务商；删除前 MUST 备份原文件到插件状态目录（0600），以原子替换保留其余内容、格式与文件权限，拒绝链接与无法安全编辑的结构，失败回滚，独立回读确认后才报成功。插件表单写入的服务商凭归属回执同样可删除；环境变量来源 SHALL 保持只读。

#### Scenario: 删除用户手写的 OMP 服务商
- **WHEN** 用户对「其他配置」中来自 `~/.omp/agent/models.yml` 的服务商点击「删除」并确认
- **THEN** 原文件先备份，仅该服务商从原生文件与一致的插件快照中移除，列表刷新后不再出现

#### Scenario: 环境变量来源
- **WHEN** 服务商仅来自环境变量
- **THEN** 账号窗口显示「在原配置中管理」，不提供删除

### Requirement: Pi 定向退出只核对所选来源
Pi 退出 SHALL 只读取并修改所选来源的 auth.json，以 Pi 原生 AuthStorage 删除该服务商并用新的存储实例回读确认；其他来源或无关模型配置的解析失败 MUST NOT 使退出判定为未确认。Pi 登录准备 SHALL 不依赖完整模型配置解析即可列出服务商。

#### Scenario: 无关模型配置损坏
- **WHEN** 另一来源的模型配置无法解析，用户退出所选 Pi 凭据
- **THEN** 退出在原生记录移除且进程清理完成后报告成功

### Requirement: 替换同服务商凭据后按凭据变化确认登录
对指定服务商的登录，Host SHALL 在新登录 ID 出现、同一 ID 的凭据发生变化或终端退出码为 0 时确认成功。凭据变化 MUST 通过只存在于 Host 进程内存的密钥派生指纹比较，指纹与凭据值 MUST NOT 写入磁盘、回执或日志。登录前基线不可读时，现存凭据 MUST NOT 被当作新登录；无法确认时 SHALL 向用户说明原因与退出码。

#### Scenario: 替换同一服务商的 API Key
- **WHEN** 用户在 OpenCode、Pi、OMP 或 Hermes 的账号窗口为已登录的服务商重新输入 Key，终端以非零退出码结束或退出后状态稍后才可读
- **THEN** 只要该服务商的凭据在确认时限内发生变化，就显示登录成功并刷新列表

#### Scenario: 基线不可读
- **WHEN** 登录前读取账号状态得到 unavailable 或 unknown
- **THEN** 已存在的登录行不作为新增确认依据，结果显示无法确认及原因

#### Scenario: 退出后持续读不到状态
- **WHEN** 非指定服务商的账号流程在终端退出后连续 3 次读到 unavailable 或 unknown
- **THEN** 停止重试并给出未确认结果，不耗尽整个确认时限

### Requirement: Windows Antigravity 凭据管理器无登录时读取令牌文件
在 Windows 上，Host SHALL 先通过固定帮助脚本读取凭据管理器目标 `gemini:antigravity`；该目标不存在或凭据管理器读取失败时，SHALL 在 Host 进程内有界读取 `%USERPROFILE%\.gemini\jetski-standalone-oauth-token`，按与帮助脚本相同的规则投影状态、邮箱与主体摘要。凭据管理器有登录（含已过期、格式未知）时 MUST 以其为准。文件来源 MUST 使用与凭据管理器相同的来源标识，同一账号的绑定版本不因存放位置变化而改变。凭据原文与令牌 MUST NOT 越过读取函数或进入投影。

#### Scenario: agy 已改用令牌文件
- **WHEN** 凭据管理器中没有 `gemini:antigravity`，令牌文件中是有效的 agy 1.5.x 登录（仅含 `id_token_email`）
- **THEN** 设置页显示已登录及邮箱，绑定成功，模型与强度可选

#### Scenario: 两处都没有登录
- **WHEN** 凭据管理器中没有该目标，令牌文件也不存在
- **THEN** 设置页显示未登录，派遣与续聊提示先登录 Antigravity

#### Scenario: 令牌文件损坏
- **WHEN** 凭据管理器中没有该目标，令牌文件无法解析
- **THEN** 显示登录状态读取失败，拒绝绑定，不显示文件内容

### Requirement: Linux Antigravity 按 CLI 文件存储读取登录
在 Linux 上，Host SHALL 先有界读取 agy 的 CLI 文件存储 `~/.gemini/antigravity-cli/antigravity-oauth-token`；该文件不存在时，SHALL 再读旧位置 `~/.gemini/jetski-standalone-oauth-token`。账号状态、账号绑定与模型目录前的登录检查 MUST 使用同一顺序。CLI 文件存在但无法解析、是链接或所在目录是链接时 MUST 报告读取失败，MUST NOT 改用旧文件。两处来源 MUST 使用同一来源标识 `~/.gemini`，凭据原文与令牌 MUST NOT 越过读取函数或进入投影。macOS 与 Windows 的读取顺序不受本要求影响。

#### Scenario: 只有 CLI 文件存储中有登录
- **WHEN** Linux 上 `~/.gemini/antigravity-cli/antigravity-oauth-token` 是有效的 agy 登录，旧文件不存在
- **THEN** 设置页显示已登录及邮箱，绑定成功，模型目录可读取

#### Scenario: 新旧两处都有登录
- **WHEN** 两处文件都存在且分属不同账号
- **THEN** 以 CLI 文件存储中的账号为准，旧文件不影响状态与绑定

#### Scenario: 只有旧文件
- **WHEN** CLI 文件存储不存在，旧文件是有效登录（旧版 agy）
- **THEN** 按旧文件显示已登录并绑定

#### Scenario: CLI 文件损坏
- **WHEN** CLI 文件存在但无法解析或是符号链接
- **THEN** 显示登录状态读取失败，拒绝绑定，不改读旧文件，不显示文件内容

### Requirement: 绑定不随 CLI 更新与存放位置变化
账号绑定 SHALL 只由账号主体（不提供主体的 CLI 用站点）和路由生成。CLI 版本、安装路径、配置目录、凭据文件的绝对路径及凭据存放方式（文件、钥匙串、自动）MUST NOT 参与绑定。WorkBuddy CN 与 WorkBuddy SHALL 以 CLI ID 加规范站点生成绑定；TRAE CN SHALL 以固定逻辑来源代替授权文件路径；Codex 的钥匙串与自动模式 MUST NOT 把存储方式算入绑定。未改变的既有来源（Codex 文件模式、Kimi 默认槽位、MiMo `xiaomi`、ZCode v1、Pi 带 Key 的凭据）绑定 MUST 与修改前逐字节一致。插件私有账号与 CLI 自身账号之间的来源区分 SHALL 保持不变。

#### Scenario: 桌面端内置 CLI 更新
- **WHEN** WorkBuddy 内置 CLI 版本或应用安装路径变化，站点不变
- **THEN** 绑定不变，执行前重检不报账号变化

#### Scenario: TRAE 登录目录改到 TRAECLI_HOME
- **WHEN** 同一份 TRAE 授权内容从 `~/.trae/cli` 移到 `TRAECLI_HOME` 指定目录
- **THEN** 插件从 `TRAECLI_HOME` 读取，绑定不变

#### Scenario: Codex 钥匙串与自动模式互换
- **WHEN** 同一账号的 `cli_auth_credentials_store` 在 keyring 与 auto 之间切换
- **THEN** 绑定不变；文件模式既有绑定不变

### Requirement: 按 CLI 原生顺序读取登录来源
插件 SHALL 按各 CLI 安装包中的读取顺序判断登录，只检查来源是否存在并读取身份字段，MUST NOT 执行凭据脚本、自行调用 OAuth 刷新接口，或写入、迁移 CLI 的凭据文件。读不懂的凭据格式 MUST NOT 当作明文。

#### Scenario: CodeBuddy 只配置环境令牌或 API Key
- **WHEN** 存在 `CODEBUDDY_AUTH_TOKEN`、settings 中的 `apiKeyHelper` 或 `CODEBUDDY_API_KEY`，且对应的 `*_DISABLED` 开关未打开，没有登录文件
- **THEN** 设置页显示已登录；settings 按用户、项目、项目本地合并，项目级站点覆盖用户级

#### Scenario: TRAE 设置了 TRAECLI_HOME
- **WHEN** `TRAECLI_HOME` 非空
- **THEN** 从其中的 `auth.json` 读取，否则用 `${TRAE_HOME:-~/.trae}/cli/auth.json`

#### Scenario: ZCode 凭据迁移到 v2
- **WHEN** 同一账号的凭据由 `enc:v1:` 迁移为 `enc:v2:env:` 且密钥可得
- **THEN** 登录状态与绑定都不变；无法解密时显示不可用

#### Scenario: ZCode OAuth 登录没有旧绑定 Key
- **WHEN** `auth-source` 为 oauth（或按原生规则推断为 oauth）
- **THEN** 不需要旧绑定 Key 即确认身份；同一身份已有绑定 Key 时继续用于模型目录与执行，没有时提示项目访问令牌查询尚未支持

#### Scenario: Hermes 共享文件含嵌套 renewal
- **WHEN** 顶层状态属于其他身份、嵌套 `renewal` 属于当前账号
- **THEN** 采用嵌套状态，并按 JWT `iat`、`obtained_at`、到期时间判断轮换先后

#### Scenario: 只登录 MiMo Token Plan
- **WHEN** auth.json 只有 `xiaomi-token-plan-sgp`
- **THEN** 显示已登录，模型目录使用新加坡集群地址

#### Scenario: Kimi 使用自定义槽位或令牌可续期
- **WHEN** Kimi 登录存放在非默认槽位，或访问令牌过期但有刷新令牌
- **THEN** 状态、凭据、文件指纹与绑定使用同一槽位；可续期时提示在原生终端执行 `/usage` 后重试，不显示未登录；撤销标记仍为未登录

#### Scenario: Codex 钥匙串模式的 API Key 登录
- **WHEN** 顶层 `cli_auth_credentials_store` 为 keyring 或 auto（含带引号键），账号以 API Key 登录
- **THEN** 经原生只读状态接口取得 Key 并立即摘要后绑定

#### Scenario: Pi 只带 env 的凭据
- **WHEN** Pi 1.5.2 的 API 凭据省略 `key` 只带 `env`，或 `key` 为 `${VAR}` 模板
- **THEN** 视为已配置，模板按凭据私有 env、进程 env 的顺序解析；引用变量缺失时显示未配置并说明原因

### Requirement: Claude 官方账号各操作使用同一原生存放位置
Claude 官方登录、退出、账号终端、状态查询、模型目录读取与 Worker 任务 SHALL 使用同一处原生账号存放位置，即 Claude Code 在当前 Host 环境下的默认位置，与用户在终端直接运行 `claude` 一致。插件 MUST NOT 通过 `--settings` 的 `env` 设置 `CLAUDE_CONFIG_DIR`；Host 自身环境设置了该变量时，子进程 SHALL 在启动时继承同一值。插件 MUST NOT 读取或输出凭据内容，也 MUST NOT 搬移或改写钥匙串条目。状态输出中新增的字段（如 `analyticsDisabled`、`projectsDirectory`、为空的 `orgId`／`orgName`）MUST NOT 影响登录判定。

#### Scenario: 插件内官方登录后立即确认
- **WHEN** 用户在插件「官方登录 / 切换账号」中完成 Claude Code 2.1.311 浏览器授权，账号终端结束
- **THEN** 插件的状态查询读到同一处凭据，登录窗口显示已登录，设置页显示官方账号并加载模型与强度

#### Scenario: 用户自行设置了 CLAUDE_CONFIG_DIR
- **WHEN** DSH 的运行环境中设置了 `CLAUDE_CONFIG_DIR`
- **THEN** 登录、状态查询与任务的 Claude 子进程都在启动时继承该值，状态中的 `configDirectory` 与选定目录一致

#### Scenario: 旧版插件登录写入的凭据
- **WHEN** 用户此前用旧版插件登录，凭据写在带目录哈希后缀的钥匙串条目中
- **THEN** 插件显示未登录并提示原生登录，不读取或迁移该条目；用户重新登录一次后恢复

### Requirement: Antigravity 按 agy 当前登录槽位读取账号

agy 1.6 起有旧登录与统一登录两个槽位。Host SHALL 按 agy 自己的标记文件选择槽位：标记存在且环境变量 `AGY_UNIFIED_LOGIN` 未显式关闭时为统一槽位，否则为旧槽位。两个槽位 MUST NOT 互相兜底。标记状态因「不存在」以外的原因无法确定时 MUST 报告读取失败，不判为已登录或未登录。来源标识 MUST 与旧槽位相同，同一账号的绑定版本不因槽位变化而改变。

#### Scenario: Windows 统一登录

- **WHEN** Windows 上主目录标记存在，凭据管理器有 `gemini:antigravity-unified`，没有 `gemini:antigravity`
- **THEN** 设置页显示已登录及邮箱，绑定成功，模型与强度可选

#### Scenario: macOS 统一登录

- **WHEN** macOS 上主目录标记存在，钥匙串有 `antigravity-unified` 条目
- **THEN** 按该条目显示已登录并绑定

#### Scenario: 统一槽位已退出而旧凭据残留

- **WHEN** 主目录标记存在，统一凭据与统一令牌文件都不存在，旧凭据仍在
- **THEN** 显示未登录，不使用旧凭据

#### Scenario: 未启用统一登录

- **WHEN** 没有任何标记，或 `AGY_UNIFIED_LOGIN` 显式关闭
- **THEN** 只读旧槽位，即使统一凭据存在也不使用

#### Scenario: 同一账号换到统一槽位

- **WHEN** 同一 Google 账号从旧槽位改为统一槽位登录
- **THEN** 绑定版本不变，已有任务按原会话续聊

#### Scenario: 标记不可读

- **WHEN** 检查标记文件时出现权限等「不存在」以外的错误
- **THEN** 显示登录状态读取失败，拒绝绑定，不启动任务

#### Scenario: 读取期间切换槽位

- **WHEN** 插件正在读取旧槽位凭据，agy 同时切换到统一槽位
- **THEN** 本次读取按失败处理，不用旧账号绑定或启动任务，重试后读取新槽位

### Requirement: Antigravity 统一槽位的读取位置

系统凭据 SHALL 只由主目录标记 `~/.gemini/antigravity-unified-session` 决定：统一槽位读 service `gemini`、account `antigravity-unified`（Windows 目标 `gemini:antigravity-unified`）。令牌文件 SHALL 由主目录标记或 `~/.gemini/antigravity-cli/antigravity-oauth-token-unified-session` 决定：任一存在时读 `~/.gemini/antigravity-cli/antigravity-oauth-token-unified`。旧槽位的读取位置，以及各平台何时读文件的规则不变。

#### Scenario: Linux 统一登录

- **WHEN** Linux 上任一标记存在，统一令牌文件是有效登录
- **THEN** 按该文件显示已登录并绑定，不读旧文件

#### Scenario: Windows 统一凭据缺失时读统一文件

- **WHEN** Windows 上任一标记存在，凭据管理器没有对应条目，统一令牌文件是有效登录，旧令牌文件属于另一账号
- **THEN** 按统一令牌文件显示已登录并绑定，不读旧文件
