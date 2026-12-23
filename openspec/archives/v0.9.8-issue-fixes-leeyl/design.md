# Design

## Context：agy 1.6.1 的登录槽位（2026-12-23 本机核实）

来源：本机 agy 1.6.1（darwin arm64）函数表与反汇编（`codeassistclient.slottedTokenStorage`、`auth.newUnifiedCLITokenStorage`、`auth.newSlottedTokenStorage`），并用隔离 `HOME`、假令牌、`AGY_CLI_FORCE_FILE_TOKEN_STORAGE=true` 实际运行 `agy login --status` 验证文件模式。

| 项                           | 旧槽位                                              | 统一槽位                                                    |
| ---------------------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| 系统凭据（service `gemini`） | `antigravity`                                       | `antigravity-unified`                                       |
| CLI 令牌文件                 | `~/.gemini/antigravity-cli/antigravity-oauth-token` | `~/.gemini/antigravity-cli/antigravity-oauth-token-unified` |

- 选择：对标记文件 `os.Stat`。存在用统一槽位；`ENOENT` 用旧槽位；其他错误直接报错。
- 标记文件：系统凭据可用时是 `~/.gemini/antigravity-unified-session`；两个槽位都处于文件模式时是 `~/.gemini/antigravity-cli/antigravity-oauth-token-unified-session`。
- 环境变量 `AGY_UNIFIED_LOGIN` 为空时默认开，去空白转小写后只有 `1`、`true`、`on` 算开，其他值都算关，只用旧槽位。
- 统一登录保存成功后先写标记再删旧槽位；退出时先删标记再删统一凭据。
- 实测：标记存在、统一文件缺失、旧文件仍在 → `not signed in`，不回退旧槽位。标记不存在、统一文件存在 → `not signed in`。
- 统一凭据的 JSON 结构不变，`auth_method` 仍为 `consumer`；其他值 agy 报 `unrecognized saved credential format`。
- 本机 agy 1.6.1 仍在旧槽位（未重新登录），说明升级本身不迁移凭据，不能按版本号判断。

Windows 实机（192.168.1.148，交互会话，官方 agy 1.6.3 独立目录运行，隔离 `USERPROFILE`，假统一凭据用后删除）`login --status` 结果：

| 主目录标记 | 旧凭据 | 统一凭据 | agy 1.6.3                    |
| ---------- | ------ | -------- | ---------------------------- |
| 无         | 有     | 无       | 已登录                       |
| 有         | 有     | 无       | 未登录                       |
| 有         | 有     | 假令牌   | 读取统一凭据，报已过期或撤销 |
| 无         | 有     | 假令牌   | 已登录（仍用旧凭据）         |

issue #22 建议「先试新名再退旧名」。不采用：有残留凭据时会与 agy 判断相反，把已退出判成已登录，或绑到另一账号。

## Decisions

1. **槽位判断放在 Host 的 TypeScript 中**，三平台共用一个函数；Windows 帮助脚本用固定参数接收槽位（只接受 `legacy`、`unified`），不接收任意凭据名。
2. **系统凭据平台**：主目录标记决定读哪个凭据名。Windows 凭据缺失或读取失败、macOS 钥匙串读取失败时才读文件；此时任一标记存在就读统一文件，否则读原有的旧文件。macOS「钥匙串明确无条目即未登录」不变。
3. **Linux**：任一标记存在就只读统一文件，否则按原顺序读两处旧文件。
4. **来源标识不变**（Windows `windows-credential:gemini:antigravity`，其余 `~/.gemini`）：槽位是同一登录的存放位置，不是账号变化。
5. **标记状态不可读**（非 `ENOENT`）时报告读取失败，不猜槽位。
6. **模型座位按需代理**：`dsh-claude-style` 0.23.5 只看 `entriesOfSlot('conversation.input.model')[0].options.priority !== 0`，自己不登记座位而是直接改 DOM。所以 Worker 会话里必须保留非 0 优先级，否则主题会用 DSH 模型按钮盖住 CLI 模型控件；普通会话里则不能登记。规划与权限座位的守卫在每个输入区都会挂载（宿主 `InputBar.tsx:535-547` 三个座位同条件渲染），由它们识别绑定会话并持有引用计数，计数非 0 时登记模型代理。
7. 规划与权限座位仍常驻代理：主题不按优先级判断它们，且需要它们充当识别点。两个原生插件都被停用时没有识别点，模型座位退回常驻代理，保证 Worker 会话仍能选择 CLI 模型。
8. **面板收起即释放**：DockKit 收起右侧栏后仍挂载选中的标签页，只把 `visible` 置为 false。Worker 面板通过 React context 传入可见性，不可见时不持有引用，展开后重新持有。
9. **读完复核槽位**：钥匙串或 PowerShell 读取较慢，期间 agy 可能切换槽位。读取结束后再核对一次标记，变化时按读取失败处理，不把旧账号当作当前账号。

## Risks / Trade-offs

- 座位登记是全窗口的，不能按会话区分。主对话与停靠的 Worker 面板同时显示时，主对话的模型选择器在此期间仍是宿主原生样式，关闭或收起面板后恢复。
- 首次挂载 Worker 会话时先提交一次原生控件，再在绘制前（layout effect）换成代理。
