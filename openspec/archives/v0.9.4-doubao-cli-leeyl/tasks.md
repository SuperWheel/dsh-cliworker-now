## 1. 调研、探测与 OpenSpec 〔产品｜8h〕

- [x] 1.1 社区方案调研：dsh-doubao-painter、Fullstop000/doubao-cli、ai4j
  - 2026-11-22 Fable（顾问）与 Opus 子 agent 只读调研，指挥抽查源码行号。结论：三者都不作接入通道。证据：`/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-11-22-doubao-painter-research/结论.md`，克隆分别为 `repo/`（0846702）、`fullstop-doubao-cli/`（62dd0ac）、`ai4j/`（a48b30c）
- [x] 1.2 官方 CLI 个人账号门槛与参数（macOS）
  - 2026-11-22：2.31.3 `auth status --verify` 退出码 4，提示需要企业账号；经用户授权 `npm i -g @bytedance/doubao-cli@2.37.2` 原地升级后，同一个人账号退出码 0。`--help` 确认有 stream-json、`model list`、`--effort`、三种权限模式、`-C`；`model list --json` 返回 13 个模型（`official-model-list.json`）
  - 注意：用户本机官方 CLI 已从 2.31.3 升到 2.37.2
- [x] 1.3 真实对话探测 3 次（Auto 默认模型，用户授权消耗免费额度，工作区为上述目录下的 `ws/`）
  - 只读（ask_risky、非终端）：退出码 0，19 行 JSONL，Glob/Read/Bash，未改文件（`probe/p1.jsonl`）
  - 续聊（`--resume <id>`）：同一会话 ID；Edit 修好 `calc.py`，Bash 运行 python 自测；非终端下没有请求审批（`probe/p2.jsonl`）
  - 生图：读取 `seedream-55` 技能，云端生图，Bash `curl` 下载到工作区（PNG 1773×1330）；image_gen 不在事件流中（`probe/p3.jsonl`）
  - 探测后 `pgrep -f doubao_cli` 为 0
- [x] 1.4 创建本变更（proposal、specs/doubao-cli、design、tasks）
  - 2026-11-22 `corepack pnpm spec new change --version next --topic doubao-cli …` 生成 `vnext-doubao-cli-leeyl`，正文按上述调研与探测编写
  - 2026-11-22 用户确定目标版本 0.9.4：`pmspec change rename … --version 0.9.4` 改名为 `v0.9.4-doubao-cli-leeyl`；PRD 草稿 `doc/prd/2026-11-22-v0.9.4-doubao-cli-PRD.json`（`prd/validate` 无错误）提交到面板需求 REQ-0141，生成飞书 PRD 并回读确认目标版本 0.9.4、PRD 链接已写入
- [x] 1.5 补充探测（实现前必做，结果写回 design 与协议文档）
  - 2026-11-24 用户「开始做吧」授权实施，macOS 豆包 2.37.2、个人账号，直接执行主程序，非终端；原始事件流在 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-11-24-doubao-probe/out/`
  - 停止：SIGINT 退出码 130、约 0 秒；SIGTERM 退出码 143、约 1 秒；两者终态都是 `result`（`error_during_execution`、`error.code: cancelled`）；`sleep 60` 子进程 2 秒内消失，`doubao --type=service` 15 秒内退出，`done.txt` 未生成（`stop-INT.jsonl`、`stop-TERM.jsonl`）。服务端是否停止无法从客户端观察
  - ask_always：工作区外写入与 `curl` 联网均被拒绝（后经 7.1 验收更正：`curl` 被拒是因为模型主动申请了越出沙箱，默认沙箱允许联网），工具结果 `is_error: true`（"User rejected sandbox escalation"），终态带 `permission_denials`，目标目录为空（`ask.jsonl`）；工作区内 Write 与 `python3` 运行直接放行（`ask2.jsonl`）→ 第一项定为「仅工作区」，不叫「询问」
  - always_allow：工作区外写入成功、`curl` 返回 200（`allow.jsonl`）
  - `--model person-deepseek-v4-1-flash-261017 --effort low`：退出码 0；非法模型、模型不支持的强度均以 `invalid_arguments` 终态拒绝，退出码 2；init 与 stderr 都不回报模型，无原生回读；事件流没有 thinking 块（`model.jsonl`、`badmodel.jsonl`、`badeffort.jsonl`）
  - 不存在的续聊 ID：`internal_error`「数据不存在（错误码 712017001）」，退出码 1（`badresume.jsonl`）
  - 启动器 `scripts/run.cjs` 只做更新检查并以相同参数启动主程序，转发 SIGINT/SIGTERM：两者等价；`doubao-cli-pc-login/generation` 在 2.37.2 仍存在
  - 今天 `model list` 为 14 个模型（新增 Doubao 2.1 Turbo），印证不写死模型 ID
  - 长命令会进入后台任务，再经 `TaskOutput` 工具等待（`stop-INT.jsonl`）
- [x] 1.6 `pnpm spec validate v0.9.4-doubao-cli-leeyl --strict` 与 `pnpm spec:check`
  - 2026-11-22 shell 中没有 pnpm，改用 `corepack pnpm spec validate vnext-doubao-cli-leeyl --strict --no-interactive`：通过；等价全量 `corepack pnpm spec validate --all --strict --no-interactive`：38/38 通过
- [ ] 1.7 未实测的边界：未登录、额度耗尽、限流时的报错形态（未执行：额度耗尽与限流无法人为触发；未登录需退出用户账号，未经授权不做）。完全权限与自动审批的对比已在 7.1 实测

## 2. 注册身份与能力声明 〔后端｜8h｜前置 1〕

- [x] 2.1 `src/shared/types.ts`：`CLI_IDS`、`CLI_LABELS`（豆包 CLI）、短名 `doubao`
  - 已实现，验证见 2.9 下的证据（同一批类型检查与测试）
- [x] 2.2 `src/shared/worker-permissions.ts`：档位与豆包专属文案；`workerPlanSupported` 返回 false
  - 已实现，验证见 2.9 下的证据（同一批类型检查与测试）
- [x] 2.3 `src/shared/conversation-features.ts`：不支持分支与运行中引导，写明理由；`expectedTransport`
  - 已实现，验证见 2.9 下的证据（同一批类型检查与测试）
- [x] 2.4 `src/shared/account-links.ts`：单账号
  - 已实现，验证见 2.9 下的证据（同一批类型检查与测试）
- [x] 2.5 `src/host/routing.ts`：中英文别名
  - 已实现，验证见 2.9 下的证据（同一批类型检查与测试）
- [x] 2.6 `src/host/index.ts`、`process.ts`：`doubaoExecutable`
  - 已实现，验证见 2.9 下的证据（同一批类型检查与测试）
- [x] 2.7 `src/host/native-worker.ts`、`native-bridge.mjs`：`doubao-stream-v1` 与 runner 映射
  - 已实现，验证见 2.9 下的证据（同一批类型检查与测试）
- [x] 2.8 `cli-native-capabilities.mjs`：原生能力类别
  - 已实现，验证见 2.9 下的证据（同一批类型检查与测试）
- [x] 2.9 `scripts/build.mjs`：运行资源清单
  - 2026-11-24 Codex（gpt-6.2-sol high）实现，指挥核验：`corepack pnpm typecheck` 通过（新 worktree 需先把 `build:preview` 生成的 `typert.remote-client.*` 放进被忽略的 `lib/`）；改动涉及的 16 个测试文件 528 条通过（含新增 `tests/doubao-integration.test.ts`）；`corepack pnpm lint` 0 错误、334 警告与 main 相同
  - 权限三档：「仅工作区」→ ask_always、「自动审批」→ always_allow、「完全权限」→ 绕过参数；`runsUnderViewOnly` 对豆包返回 false，`workerPlanSupported` 返回 false；`native-doubao.mjs` 此时为占位实现（任务 4 替换）

## 3. 发现、账号与目录 〔后端｜16h｜前置 2〕

- [x] 3.1 `adapters.ts`：启动器归一、包名核对（排除社区 `doubao-cli`）、版本不低于 2.37.2、`DOUBAO_CLI_NO_UPDATE_CHECK=1`
  - 已实现，验证见 3.5 下的证据（同一批类型检查与测试）
- [x] 3.2 Windows 发现线索（`%LOCALAPPDATA%\doubao_cli\app`、npm `.cmd` shim）
  - 代码与模拟夹具单测：`%LOCALAPPDATA%\doubao_cli\app\current\doubao.exe` 与 npm `.cmd`；Windows 实机见 7.3（插件运行时真实用例已通过）
- [x] 3.3 `accounts.ts`：`auth status --verify` 解析，原生终端登录与退出；不解析、不保存用户 ID 和设备 ID
  - 已实现，验证见 3.5 下的证据（同一批类型检查与测试）
- [x] 3.4 账号绑定指纹（只用文件元数据）
  - 已实现，验证见 3.5 下的证据（同一批类型检查与测试）
- [x] 3.5 `model list --json` 目录与强度发布
  - 发现：手动路径 → 部署配置 → 自动候选（`/opt/homebrew/bin/doubao` 等与 `<appRoot>/current/doubao`），核对启动器包名、`--version` 格式与不低于 2.37.2；账号只读 stderr 与退出码，成功输出含个人编号，整段丢弃；指纹只取 `generation` 的 mtime、size、inode；目录由 `doubao-catalog.ts` 解析，不写死模型。上述均为模拟夹具单测，真实账号与目录在 7.1 核对
- [x] 3.6 CLI 更新页：原地更新 npm 启动器与主程序
  - 原地更新：核对 npm 前缀后经包的 postinstall 更新，回读启动器与主程序版本；无法确认 npm 归属的直接主程序提示手动更新；模拟更新后账号与模型缓存版本不变。真实更新未执行（会改动用户安装，留到 7.1 视情况进行）

## 4. stream-json runner 与停止 〔后端｜24h｜前置 1,2〕

- [x] 4.1 `native-doubao.mjs`：argv 生成与校验
  - 2026-11-24 Codex（gpt-6.2-astra high）实现 `src/host/native-doubao.mjs`，指挥审阅并复跑：`tests/native-doubao.test.ts`（24 条模拟）、`tests/native-doubao-stop.test.ts`（6 条进程级模拟）与运行时、停止、其他 runner 关联测试共 11 个文件 152 条通过。argv 按 design：`-C` 在 `-p` 前，强度等于目录默认值时省略，续聊 ID 校验，stdin 关闭
- [x] 4.2 事件映射：init、tool_use、tool_result、text_delta、assistant 文本、result；终态后再有输出判为错误
  - 事件映射与终态后输出判错由模拟测试覆盖；真实事件流在 7.1 核对
- [x] 4.3 续聊会话 ID 一致性校验
  - 续聊 ID 不一致判失败（模拟测试）
- [x] 4.4 停止与进程范围确认（按 1.5 的实测结果）
  - SIGINT 停止；只有 `cancelled` 终态、退出码 130 且本次进程组清空才报告成功，否则「停止未经豆包确认」。豆包改为不经终端桥、在独立进程组运行，共享服务不计入也不终止；runtime 对豆包等待最多 7 秒读取终态。模拟测试覆盖确认与未确认；真实停止在 7.1 复核
- [x] 4.5 错误映射：未登录、切换中、参数错误、额度与限流（按实测）
  - `invalid_arguments`、`internal_error` 与未知错误码显示 `errors[]` 原文；无终态的非零退出附截断 stderr（去掉 `[cli-chat]` 行）。额度与限流见 1.7（未实测）
- [x] 4.6 云端工具限制说明，不合成步骤
  - 不合成云端工具步骤；`permission_denials` 在终态末尾列出（最多 8 项），`tool_calls_truncated` 时提示

## 5. 图标、设置页与文案 〔前端｜8h｜前置 2〕

- [x] 5.1 图标：取 `/Applications/Doubao.app` 官方图标，素材目录、运行图、明暗核对
  - 2026-11-24 Codex（gpt-6.2-sol high）实现，指挥核验：图标取自官方豆包 App 2.32.6 的 `app.icns`（`iconutil` 解出、`sips` 缩到 256×256），运行资源 `src/client/assets/doubao.png` 与 `doc/assets/cli-icons/v6-doubao/doubao.png` 字节一致；`preview.png` 明暗背景 20–40px 对照 CodeBuddy、Qoder，可辨无裁切。Desktop 内目视见 7.2
- [x] 5.2 设置页条目与限制说明（先读 `doc/settings-ui-design.md`）
  - 设置页豆包条目：安装状态与最近检查版本、账号状态与原生错误；限制说明（云端工具过程不可见；不支持规划、分支、运行中引导；第一档「仅工作区」越界拒绝不询问；模型与强度无原生回读）；没有「账号终端」，登录、退出直接开原生终端扫码。Worker 卡片显示云端工具说明。改动的 4 个界面测试文件 562 条通过
- [x] 5.3 i18n 中英文案
  - 新增文案均有中英文；上一提交的 22 条英文已补齐。`corepack pnpm typecheck` 通过、`corepack pnpm lint` 0 错误且改动文件无新增警告、`build:preview` 通过（Codex 报告，指挥复跑界面测试）

## 6. 自动化测试 〔测试｜16h｜前置 3,4〕

- [x] 6.1 runner 单元测试（模拟 CLI，夹具标注模拟）：成功、工具成败、续聊不一致、缺少 init、终态后仍有输出、非零退出、截断
  - `tests/native-doubao.test.ts`：工具成对、正文增量与完成文本、前言与工具后分段、完成文本与增量不一致不判失败、每轮前置工作目录说明、被拒工具与 `permission_denials`、`tool_calls_truncated`、行长上限、未知类型与 thinking 只记诊断、续聊 ID 校验与不一致、缺少 init／result、终态后输出、第二个终态、未识别终态、非零退出；夹具拒绝 socket stdin（去掉 `stdin: 'ignore'` 修复时 17 例失败）；审查修复后新增段首换行与缩进、同消息工具与正文、正文不一致另起一段、经 `foldEvents` 显示终态正文与被拒清单、重复消息去重与同 ID 不同内容照常显示等用例（临时退回修复时其中 3 例失败），豆包三个测试文件 61 例通过
- [x] 6.2 发现与版本：启动器归一、社区同名包被拒、旧版本被拒
  - `tests/doubao-integration.test.ts`（模拟）：官方 npm 启动器归一到原安装前缀、手动入口优先、社区同名包在版本探测前被拒、2.31.3 提示「请更新到 2.37.2」、Windows 运行时与 npm shim 提示
- [x] 6.3 账号与目录解析；权限与规划拒绝；停止确认与未确认
  - `tests/doubao-integration.test.ts`（模拟）：账号 stdout 只排空不投影、stdin 接 `/dev/null`、取消的账号探测等待进程范围退出、目录信封与模型默认值、目录绑定 generation 元数据；三档映射与规划、继承只读、分支、引导的拒绝
  - `tests/native-doubao-stop.test.ts`（模拟）：confirmed、missing、wrong-exit、ignore、forced-range、unknown-range 六种停止结果，未确认时报「停止未经豆包确认」
- [x] 6.4 关联回归、`pnpm typecheck`、`pnpm lint`、`pnpm build:preview`
  - 2026-11-24 worktree 分支 `v0.9.4-doubao-cli`：`corepack pnpm typecheck` 通过；`corepack pnpm lint` 0 错误、334 条警告（与改动前持平）；`corepack pnpm build:preview` 通过（隔离包 `.cache/preview-package`，`lib/native-doubao.mjs` 与源码一致）
  - 全量 `corepack pnpm test`：375 个文件、9158 例，9142 通过、15 跳过、1 失败。失败的是 `tests/cli-management-download.test.ts`「模拟：持续有真实字节仍受两小时总预算约束」（假计时器下 `Controller is already closed`），本分支没有改动下载代码，单独重跑两次均 18/18 通过，判为全量并发下的计时偶发失败
  - 审查修复后关联回归（`tests/native-*`、豆包、权限、遥测共 56 个文件）1321 例通过、3 例跳过，`corepack pnpm typecheck` 通过
  - 豆包三个测试文件 56 例通过（审查修复后 61 例）；`corepack pnpm format:check` 剩余警告均为 main 上本就未按 Prettier 排版的存量文件，本次新增文件和 main 上原本干净的两个文件已格式化

## 7. 真实验收 〔测试｜8h｜前置 6〕

- [x] 7.1 macOS 隔离包：派遣、实时过程、续聊、停止、模型与强度、各档位、生图落盘，检查事件、退出码与产物
  - 2026-11-24 新增 `scripts/smoke-doubao.ts` 与 `pnpm smoke:doubao`。按用例保存 Worker 历史并从磁盘回读；默认执行除生图外的用例。带提示词的用例和隔离包复核留待指挥执行，7.1 保持未勾选。
  - `corepack pnpm smoke:doubao --catalog-only` 实测账号通过验证、目录 14 个模型、模型轮次 0。回读证据 `.test-data/doubao-smoke/run-4aWd2E/report.json`（worktree 移除前已复制到 `cliworker-now-test/test/2026-11-24-doubao-acceptance/source-run-4aWd2E/`），运行目录 0700、报告 0600。
  - `corepack pnpm typecheck`、`corepack pnpm lint`、`corepack pnpm exec prettier --check scripts/smoke-doubao.ts` 与 `corepack pnpm smoke:doubao --help` 均通过。Lint 0 错误、334 条存量警告，新脚本无警告。
  - 2026-11-24 真实模型冒烟（macOS、豆包 2.37.2、个人账号、免费额度；证据副本在 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-11-24-doubao-acceptance/`，目录 0700，已核对不含用户 ID 与设备 ID）。前两轮暴露并修复三处问题：豆包拒绝 socket 形式的 stdin（改接 `/dev/null`）；完成消息去掉开头空行后与增量对不上被判失败（改为诊断）；只传 `-C` 时模型把文件写进豆包自己的会话目录（提示词前加工作目录说明）
  - 源码运行 `run-9bSvHR`：账号已验证、目录 14 个模型；marker（默认模型、仅工作区）SUCCESS，续聊沿用同一会话 ID SUCCESS；artifact（自动审批）工作区内 `out.txt` 落盘且内容为随机标记；model-effort 选豆包 2.1 Lite（`seed-lite-7b`）、强度 low，回读到实际参数 `--model seed-lite-7b --effort low`，SUCCESS
  - 同轮 workspace-only 的断言失败：工作区外写入被拒（工具 FAILED、"User rejected sandbox escalation"、目标目录为空），但 `curl` 在默认沙箱内成功。据此更正规格、设计、文案与文档（默认沙箱允许联网），冒烟断言改为只要求越界写入被拒、`curl` 结果记作证据
  - 源码运行 `run-jrPbtr`：workspace-only 越界写入被拒且目标目录为空，终态「被豆包拒绝的操作」列出 `outside.txt`；auto-outside（自动审批）工作区外 `outside.txt` 落盘、`curl` 成功；stop 状态 interrupted、`remainingPids` 为空、`done.txt` 未生成；image 生成 `image.png`（PNG 256×256，44 KB）SUCCESS。脚本把 `curl` 状态只记到 RUNNING，原因是完成事件不带命令，改为按调用 ID 归并后，`run-r9is8Z` 记到 RUNNING→COMPLETED
  - 隔离包：`corepack pnpm build:preview` 后在 `.cache/preview-package` 内运行同一脚本，`run-5fMD79` 中 catalog、marker、followup、workspace-only（`curl` RUNNING→COMPLETED）、stop（`remainingPids` 为空）全部通过，模型轮次 4
  - Codex 只读审查（gpt-6.2-sol high）提出 1 个 P2、3 个 P3，均已修复：正文对不上时完成文本另起一段显示（不再只留流式文本）；段首只去换行、保留缩进；工具调用不关闭同一消息稍后完成的正文块；冒烟要求 `curl` 有终态。改后重建隔离包重跑 `run-uD2gVk`：catalog、marker、followup 通过，workspace-only 断言失败。原因是模型先直接写越界路径，被沙箱以 `Operation not permitted` 拦下，再申请越界又被拒；目标目录为空，行为正确，但旧断言只认第一次调用的 "rejected"。同一记录还暴露：有前言时结论正文显示两遍（该运行目录在下一次 `build:preview` 时随 `.cache` 一并清除，未留副本；分析当时直接读取了其事件历史）
  - 直接运行豆包抓取原始事件流（`raw-probe/raw2.jsonl`，无前言的 `raw.jsonl` 作对照）：有前言时最终 `assistant` 消息被原样发送两次，`message.id` 与内容都相同；早先 `run-9bSvHR`、`run-jrPbtr`、`run-r9is8Z` 的历史里也有同样的重复段。runner 改为跳过同一 ID、同一内容的重复消息，用 raw2 离线回放后不再重复、没有诊断。冒烟断言改为越界写入的每次尝试都失败、无一成功，只有出现越界申请被拒时才要求终态汇总列出被拒操作
  - 再次重建隔离包重跑 `run-E9fwCz`：catalog、marker、followup、workspace-only（越界申请被拒、`curl` RUNNING→COMPLETED）、auto-outside（越界写入落盘、`curl` 完成）、stop（`remainingPids` 为空）全部通过，模型轮次 5；四个 Worker 历史中没有重复正文段和诊断，其中 workspace-only 的 Worker 走了「前言→两个工具→结论」结构
  - 完全权限档：用户要求补测，`scripts/smoke-doubao.ts` 新增需显式指定的 `full-outside` 用例（同 auto-outside，档位为完全权限，并要求在进程参数中看到 `--dangerously-bypass-approvals-and-sandbox`）。`corepack pnpm smoke:doubao --case full-outside` 的 `run-kBPeWr` 通过：状态提示「本轮权限：完全权限」，进程参数含该开关，工作区外 `outside.txt` 落盘且内容为随机标记，`curl` RUNNING→COMPLETED，SUCCESS；证据副本 `cliworker-now-test/test/2026-11-24-doubao-acceptance/source-run-kBPeWr/`
  - 与自动审批对比：完全权限下模型直接执行越界写入，没有申请越界；自动审批下同类写入有时先申请越界（`sandbox_permissions: require_escalated`）再被自动放行，有时直接执行成功。两档最终都放行越界写入和联网，这几次运行看不出更细的差异
- [x] 7.2 Desktop 正式构建后复核（无活动任务时）
  - 2026-11-24 用户「合并并复核」：分支 `v0.9.4-doubao-cli` 以 `a777438` 合入 main（无冲突）；合并后的 main 上 `corepack pnpm typecheck` 通过，关联测试（native、豆包、权限、CLI 管理、设置页，99 个文件）3083 例通过、3 例跳过，`build:preview` 通过；确认没有运行中的 Worker、Host 无子进程后执行 `corepack pnpm build`，退出并重启 Desktop，用内置浏览器连 Host Web UI 复核
  - 设置页：「豆包 CLI」条目有图标、已启用、已登录，三条限制说明齐全；默认模型下拉共 14 个模型；「更新 CLI」页识别为「2.37.2 · npm 全局安装」且已是最新，检查后设置页显示「最近检查版本 2.37.2」（首次检查完成前显示「版本未知」）；Worker 输入框的档位菜单有仅工作区、自动审批、完全权限三档
  - 派遣：在 `ws` 工作区（`cliworker-now-test/test/2026-11-19-v092-desktop-acceptance/ws`）请主 Agent 派豆包 Worker 写 `doubao-desktop-check.txt`。主对话依次弹出模型、强度、角色问题卡片，选豆包 2.1 Lite、Low、不使用角色；Worker `doubao-1` 以 `doubao-stream-v1` 协议、seed-lite-7b／low、「自动审批」（跟随主对话「工作区内修改」）运行，Write→Read→Bash→正文→SUCCESS，文件内容为 `DESKTOP_7c41e9\n`，主 Agent 读回核验后汇报
  - 续聊：在 Worker 窗口续聊改为 `DESKTOP_7c41e9_FOLLOWUP`，沿用同一会话 ID，第一次 Write 因未先读被豆包判失败并如实显示，随后 Read、Write、Bash 完成，文件内容已更新
  - 停止：切到「仅工作区」后发 `sleep 90 && echo done > doubao-stop-check.txt`，进程参数含 `--permission-mode ask_always`；sleep 运行中点停止，界面「已停止」，Worker 状态 interrupted，没有残留的豆包或 sleep 进程，目标文件未生成；主 Agent 识别为手动停止，只读核查后未续派
  - 证据：`/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-11-24-doubao-acceptance/desktop-main-a777438/`（Worker 记录、事件、原始帧与产物，已核对不含用户 ID 与设备 ID）；验收后退出 Desktop 并用 `open -a` 正常重新打开
- [x] 7.3 Windows（插件运行时真实用例、「询问」档与 Windows Desktop 均已验收；停止按规格报告「停止未经豆包确认」）
  - 2026-11-24 环境：Win11 测试机，豆包 2.37.2 按用户要求装在 D 盘（本体 `D:\Software\doubao-cli\doubao_cli`，C 盘 `%LOCALAPPDATA%\doubao_cli` 为指向它的目录联接；npm 启动器 `--prefix D:\Software\doubao-cli\npm`）。Windows 直连 CDN 13 分钟卡在 126MB，改在 Mac 断点续传下载官方 win-x64 包，sha256 与 artifacts.json 一致（76f4ee62…），放进 `app\downloads\<sha256>` 由安装脚本校验后使用。用户本人扫码登录（`doubao login --qr=png`），首次二维码过期，第二次成功。
  - 运行方式：仓库源码（HEAD + 本次冒烟脚本改动）传到 Windows，冻结安装依赖后用 tsx 跑 `scripts/smoke-doubao.ts`，走真实 WorkerRuntime、原生桥与 dsh-subprocess-local；非 Desktop 网关。
  - 通过：目录读取 14 个模型（run-OUAkuA、run-FIRfff）；标记、续聊同会话（run-OCVY9V）；写文件并用 `node -e` 读回、模型/强度 argv、自动审批越界写入与联网、完全权限越界写入与联网、停止（run-K11kXL，5 次模型调用，全部通过）。
  - 停止：Windows 上 Node 的 SIGINT 等于终止进程，豆包给不出 cancelled 终态，Worker 按规格报告「停止未经豆包确认」（failed）；进程树确已结束、60 秒命令未产出 done.txt（停止后 2 分钟复查仍不存在）、无残留进程（run-pc5RpB、run-ypgZ4c）。
  - 发现 1：豆包 2.37.2 在 Windows 拒绝 `--permission-mode ask_always`（无 system/init，result `invalid_arguments`，退出 2，「所选权限模式不可用」），插件的「仅工作区」档在 Windows 无法运行（run-8c692G）。`ask_risky` 在 Windows 没有工作区沙箱：越界写入与 curl 直接成功、permission_denials 为空（直接探测，未经插件）。顾问（Fable）建议 Windows 上不提供该档、已存该档的 Worker 启动前拒绝并提示改选、`invalid_arguments` 兜底改写报错；待用户确认后实施。
  - 发现 2：豆包的 Bash 工具在 Windows 执行 PowerShell；冒烟脚本按平台改用 `curl.exe`、`Set-Content`、`Start-Sleep`、`node -e`，进程检查改用 CIM（命令行含提示词换行，需替换成空格）。
  - 其他：登录后约 1 分钟内的第一次目录读取失败一次（run-6QYpUT，脚本只记阶段 `model list --json`，未复现）；一次写文件用例因模型把 `</content>` 写进文件而失败（run-OCVY9V，模型输出问题，重跑通过）。从 SSH 会话直接运行豆包会报 `overlapped stdin handles are not supported`，插件以 Node 拉起（stdin ignore 或 pipe）不受影响。
  - 2.38.1 复测（用户要求，同日）：npmmirror 未同步 2.38.1，Windows npm 会把官方地址改写到镜像，改为传入 Mac 从官方源取得的 npm 包（sha512 与 registry 一致）和官方 win-x64 包（sha256 e906cae4… 与清单一致），`--prefix D:\Software\doubao-cli\npm` 原地更新，仍在 D 盘。直接探测：`ask_always` 仍 `invalid_arguments` 退出 2；`ask_risky` 仍无沙箱（越界写、联网成功）；`always_allow`、完全权限正常。插件冒烟一次跑通全部 9 项（run-3h4UM5，7 次模型调用）。另清理了首次中断安装在 C 盘 `%APPDATA%\npm` 留下的 2.37.2 启动器（29KB）和一个空暂存目录。Mac 仍为 2.37.2，未更新。
  - 证据：`/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-11-24-doubao-windows/`（doubao-smoke/run-*、win-smoke-*.log）；官方包备份 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/backup/2026-11-24-doubao-cli-win/`。
  - 2026-12-01 Windows Desktop（DSH 0.2.2-rc.5，豆包 2.38.1，原生安装器装入 v0.9.4 发布包 `fbe187ae…`）：在 `live-codex` 工作区主对话派遣豆包，问题卡片列出原生目录模型，选「豆包 2.1 Lite」、Low、不用角色预设；Worker `doubao-1` 卡片显示豆包图标与 `seed-lite-7b · Low`、无说明行，按主对话预设以「自动审批」运行，Write、Bash 两步 COMPLETED 后 SUCCESS；Worker 框续聊沿用同一原生会话 `38457588…`（两轮原始帧首行相同），Bash 追加第二行后 SUCCESS。Windows 上读回文件 31 字节、内容为两行随机标记，结束后无残留豆包进程；项目偏好写入 `seed-lite-7b` / `low`。派遣提交到 CLI 连接约 28 秒（登录与目录探测）。证据：`cliworker-now-test/test/2026-12-01-v0.9.4-release-acceptance/windows-desktop/`（`worker.events.jsonl`、`nonce.txt`、`update-cli.jpg`）
  - 同日插件运行时冒烟（43e361d）：`run-24W7yG` 默认 9 个用例全部通过（9 次模型调用），`stop` 仍为「停止未经豆包确认」、进程全部结束
- [ ] 7.4 Linux（未执行：本项目暂无 Linux 实机验收环境）

## 8. 文档同步与归档 〔产品｜4h｜前置 7,9〕

- [x] 8.1 `doc/protocols/doubao-protocol.md`、README、`doc/usage-details*.md`、`doc/design.md`、AGENTS.md 支持列表
  - 2026-11-24 新增 `doc/protocols/doubao-protocol.md`（启动器、argv、stdin 接 `/dev/null`、提示词前置工作目录、事件映射与正文分段、错误、三档权限与默认沙箱联网、SIGINT 停止确认、隐私边界），`doc/protocols/native-protocols.md` 与 `doc/README.md` 加入索引；README 中英文、`doc/usage-details.md` 与英文版、`doc/design.md`、AGENTS.md 支持列表加入豆包 CLI
- [x] 8.2 接入流程 1.5 节示例与 1.4 节豆包条目更新为 2.37.2 的现状
  - `doc/knowledge/cli-integration/new-cli-onboarding.md`：首次应用改为「豆包 CLI 当时暂缓」；1.4 节写明 `DOUBAO_CLI_NO_UPDATE_CHECK=1`、npm 启动器指向主程序、2.37.2 个人账号与 `stream-json` 重新取证；1.5 节纯文本阻断条件注明 2.31.3 当时暂缓、2.37.2 已满足
- [x] 8.3 附录 B 逐项核对，`pnpm spec:check`，归档
  - 2026-12-01 Codex（gpt-6.2-sol high，只读）按接入流程附录 B 核对 15 项：满足 6 项、不适用 1 项（图形化登录，豆包用原生扫码终端）、部分满足 8 项。发布前须补齐的 3 项已处理：工具缺少结果仍报成功（9.8 修复并补用例）；规格与提案的形态判定、能力边界及过时的实测状态（9.8 同步）；Desktop 三处图标明暗核对（设置列表与标题、Worker 卡片已在 macOS Desktop 明暗两种主题下截图，选择器图标由 `tests/panel.test.tsx` 覆盖，截图在 `2026-12-01-v0.9.4-release-acceptance/mac-desktop/`）
  - 保留未验证：1.7 的报错形态、7.4 的 Linux 实机；经插件退出与换号的真实回读未做（会退出用户账号，未经授权）；仓库内 PRD 草稿保留立项时的界面方案，界面要求以规格为准
  - 全量严格校验与归档结果见第 10 节

## 9. 「询问」档：拒后询问 〔后端｜8h｜前置 7〕

- [x] 9.1 档位与参数：第一档改名「询问」并改写说明；macOS/Linux 用 `ask_always`，Windows 用 `ask_risky`；`invalid_arguments` 缺 init 时报「此平台的豆包 CLI 不支持所选权限档」；仅可查看拒绝派遣的文案与设置页副标题、i18n 同步
  - 2026-11-24 用户确认方案（推荐的三档）；依据：Mac `ask_always`/`ask_risky`/`always_allow` 对越界写、危险操作的实测（`deny-then-ask/e3-*.log`、`mode-probe-mac/probe.log`），Windows 2.37.2/2.38.1 `ask_always` 被拒、`ask_risky` 拒绝危险操作（`deny-then-ask/e3-win.log`）
  - 模拟三平台参数映射、无 init 参数错误、继承仅可查看时拒绝派遣、设置页中英文检查通过。
- [x] 9.2 runner 拒后询问：汇总终态 `permission_denials` 与被拒工具结果，经 `io.approval` 问一次；允许则同会话 `--resume … --permission-mode always_allow` 重做一轮并以其结果为准；拒绝/无人应答/停止按原结果结束；等待回答时停止报告用户停止
  - 2026-11-24 Mac 原生实测：拒后同会话换 `always_allow` 重做成功、会话 ID 不变（`deny-then-ask/e1.log`）
  - 模拟 CLI 经真实 bridge 与审批邮箱验证首轮正常退出后询问、同 ID 重做、跨轮工具步骤编号、无回复和无效决定收尾。等待时停止保留原结果，Host 仅在收到停止证据且自然清理进程范围后记录用户停止。
- [x] 9.3 测试与冒烟：runner 单测覆盖允许、拒绝、无人应答、等待时停止、重做轮不再询问、Windows 参数；冒烟新增询问用例（自动应答允许与拒绝）
  - `ask-allow`、`ask-deny` 随所有平台默认用例运行；Windows 改为删除夹具目录，macOS/Linux 设 `DOUBAO_SMOKE_ASK_DELETE=1` 可跑同一删除变体。使用 `WorkerRuntime.setApprovalHandler` 应答；仅在冒烟 bridge 预加载 Node 进程观察器，记录实际子进程的权限参数与恢复 ID。macOS 使用模拟可执行文件单独跑通脚本：允许 1 次审批、2 个进程、同会话、目标文件内容正确；拒绝 1 次审批、1 个进程、文件不存在、结果含清单；两个 Worker 均为 completed。
  - 本 worktree 验证：`corepack pnpm exec vitest run tests/native-doubao.test.ts` 41 条通过；连同停止、目录集成、设置页、权限、i18n、审批转交与 bridge 时限共 8 个测试文件 499 条通过。`corepack pnpm build:preview` 通过；将隔离包的 Typert 声明复制到本 worktree 被忽略的 `lib/` 后，`corepack pnpm typecheck` 通过。`corepack pnpm lint` 为 0 错误、334 条既有警告，逐文件比对未新增。`corepack pnpm smoke:doubao --help`、OpenSpec 严格校验通过。23 个改动文件的 Prettier 检查有 10 个存量不通过，文件名单与修改前一致，其余 13 个通过。
- [x] 9.4 真实验收：macOS 越界写入与危险操作的允许/拒绝；Windows 危险操作的允许/拒绝；Desktop 提问卡片与子会话审批面板各一次
  - 2026-11-24 macOS（豆包 2.37.2）真实冒烟，越界写入：`ask-allow`、`ask-deny` 通过（`cliworker-now-test/test/2026-11-24-doubao-acceptance/ask-level/run-rOHzvX`）。允许时首轮 `ask_always`、第二个进程 `--resume <同一会话> --permission-mode always_allow`，工作区外文件内容正确；拒绝时只有 1 个进程、文件不存在、结果附被拒清单。
  - 同日 macOS 危险操作（`DOUBAO_SMOKE_ASK_DELETE=1`，`rm -rf junk`）：`ask-allow`、`ask-deny` 通过（同目录 `run-aA8klK`、`mac-ask-delete.log`）。允许后同会话重做删除，拒绝后 `junk` 保留。豆包对同一危险操作有时给出两条不带调用 ID 的拒绝说明（一条带工具名、一条不带），无法可靠合并，此时审批摘要计为 2 项。
  - 首次真实冒烟发现越界写入被拒时，同一操作的被拒命令与豆包拒绝说明各列一行、计为 2 项；已改为分「被拒命令」「豆包的拒绝说明」两组列出，项数取两组较大者，带调用 ID 的说明并入对应命令，补单测。
  - 同日 Windows（豆包 2.38.1，装在 D 盘）经插件运行时真实冒烟：`marker`、`ask-allow`、`ask-deny`、`stop` 通过（`cliworker-now-test/test/2026-11-24-doubao-windows/doubao-smoke-ask/run-htZymf`、`win-smoke-ask.log`）。首轮 `ask_risky` 拒绝删除 `junk`，允许后同会话 `always_allow` 重做删除，拒绝后目录保留；停止仍按 7.3 记为「停止未经豆包确认」。
  - Codex（gpt-6.2-sol high）审查提出 4 项并已修复：获批重做被停止时保留首轮正文与清单、仅终态给出的重做答复另起一段、同一命令多个调用 ID 合并计数、审批帧与结果帧按 `maxLineBytes` 裁剪清单。修复后 9 个关联测试文件 504 条通过、lint 0 错误；macOS 越界写入 `ask-allow`、`ask-deny` 重跑通过，审批摘要计为 1 项（`ask-level/run-oEYd0w`、`mac-ask-fixed.log`）。
  - 2026-11-25 Desktop（main `e74240f` 正式构建，工作区 `ws`）：新派遣的豆包 Worker 跟随主对话「工作区内修改」以 `always_allow` 运行，不触发询问；在 Worker 框把档位改为「询问」后，主 Agent 续派删除 `junk2`：进程为 `--resume <同一会话> --permission-mode ask_always`，主页面出现提问卡片「doubao-1（豆包 CLI）请求授权…1 项操作被拒」，选「允许一次」后同会话 `always_allow` 重做、目录已删、无残留进程。Worker 框续聊写工作区外文件：子会话出现「等待审批」面板，选「拒绝」后文件未写入、结果附被拒清单、Worker 完成。证据：`cliworker-now-test/test/2026-11-24-doubao-acceptance/ask-level/desktop/`。
  - 同次发现：「询问」档 Worker 框续聊 4 次中 3 次在排队后约 16 秒报 `TimeoutError`，豆包任务进程尚未启动；同期豆包原生日志 3 次均为启动前目录探测（`auth status --verify` 后紧接 `model list --json`）的新前端被上一探测留下的服务进程拒绝（`not a trusted mojo endpoint`），直到 15 秒探测超时。「自动审批」续聊 1 次、主 Agent 续派 1 次正常。Codex 只读排查认为探测参数与档位无关，属于连续探测与豆包共享服务进程的竞态，是否只在「询问」档出现未确认；见 9.6。
  - Linux 实机见 7.4。
- [x] 9.5 文档：`doc/protocols/doubao-protocol.md`、README、`doc/usage-details*.md` 的第一档说明改为「询问」
  - 中英文 README、使用细节、协议第 4 节及设计说明已更新。早期探测和验收段落保留当时的档位名。
- [x] 9.6 Worker 框续聊启动前探测偶发超时：查明豆包连续探测被共享服务拒绝的条件，修复（如等待上一探测的服务进程退出、探测失败重试一次、减少重复探测）并补回归测试与 Desktop 复测
  - 2026-11-25 只读复核 `ask-level/desktop/` 下 `followup-probe-argv.txt`、`native-ipc-excerpt.log`、`worker.events.jsonl`。三次原生拒绝时相邻前端启动间隔约 0.76–0.82 秒。约 1.92 秒间隔的目录探测启动了新服务。Worker 框续聊经 `service-launch` 调用 `authorizeChoice`，排队启动后 `runtime` 再调用 `authorizeSelection`，两处原先各运行一次登录和目录探测。
  - 用户复核记录：Desktop 外经插件连续探测 4 轮均通过，直接连续探测及两条运行时间重叠的目录探测也成功。Desktop 的退出窗口竞态仍需在 Desktop 上复验。
  - 修订后探测共用 Host 门控，Worker 只独占到首段 stdout 或启动约 3 秒。运行中的 Worker 与探测、其他目录的 Worker 可并行。macOS／Linux 依据进程关系及 PID／起始时间区分 Worker 服务，只等待已退出调用留下的服务。已识别的服务等至 5 秒仍未退出时记诊断并继续。不可识别时最多等 2 秒，探测在门控上的等待另设 6.5 秒上限。
  - 已启动的探测仅在无输出超时时重试一次，取消时停止。只有同一次续聊可复用 5 秒内的受理结果，仍核对程序入口与账号标记。停止仍按进程范围退出及已识别服务的退出证据判断。
  - 上轮 macOS `doubao --version` 回读 2.37.2。本轮真实 `ps` 核对模拟进程的桥接祖先、脱离后的重新挂靠及服务退出。
  - 修订后执行 `corepack pnpm test --maxWorkers=6 <关联文件>`，75 个文件通过，2580 条通过、1 条跳过。包含并发 Worker、运行中探测、等待上限、超限继续、多个已退出调用、单次重试及账号回读的模拟回归，以及两组 `native-doubao`、Harness Service、adapters、授权目录等关联测试。命令与结果见 worktree 内 `.test-data/doubao-9-6-revision-vitest.log`。
  - 最后复跑豆包、停止、Worker 目标及 Harness Service 重点用例，6 个文件 124 条通过。记录见 `.test-data/doubao-9-6-revision-focused.log`。
  - `corepack pnpm build:preview`、`corepack pnpm typecheck`、本变更的 OpenSpec 严格校验通过。`corepack pnpm lint` 为 0 错误、334 条存量警告，改动源码无新增警告。仅检查改动文件的 `corepack pnpm exec prettier --check` 返回 1，7 个文件在 HEAD 已有格式告警，保留无关段落原格式。
  - 合入 main（3b624d0）后正式构建，重启 Desktop 复测（2026-11-25 09:15–09:19，豆包 2.37.2，Worker `doubao-1` 保持「询问」档）。Worker 框连续 4 次续聊（只回复 R1–R4-OK）全部完成，用时 9–14 秒，无 `TimeoutError`。随后 1 次越界写入经子会话审批面板「允许一次」，同会话重做成功，`../dsh-ask-allow3.txt` 内容为 `dsh-ask-allow3`。同期豆包原生日志 0 次 `not a trusted mojo endpoint`；每次续聊的豆包前端由原先 5 次（登录、目录各两次加任务）降为 3 次。结束后无残留豆包或桥接进程。证据：`cliworker-now-test/test/2026-11-24-doubao-acceptance/ask-level/desktop-9.6/`（`native-ipc-0915.log`、`worker.events-0915.jsonl`，已核对不含用户或设备 ID）。上文 worktree 内 `.test-data/` 日志随 worktree 删除，不再保留。
  - 2026-11-25 Windows 复测（豆包 2.38.1，D 盘；main `e620afc` 的改动文件覆盖到远程测试树，哈希与本地一致）：经插件探测代码连续跑登录检查与模型目录 4 轮共 16 次，0 失败，结束后无残留豆包进程（`win-race.log`）。Windows 无 `ps` 观测，走 2 秒兜底；直接运行 `doubao.exe` 单次登录检查 6.1–7.0 秒、目录 7.1 秒，与经插件的 5.9–7.7 秒相当，未见明显额外耗时（`win-raw2.log`）。插件冒烟 `marker`、`followup`、`ask-allow`、`ask-deny`、`stop` 全部通过（`run-I8emK7`，6 次模型调用）：续聊同会话 ID 返回同一 nonce；`ask-allow` 首轮 `ask_risky`、批准后 `always_allow` 以同一 resume ID 重做并删除 `junk`；`ask-deny` 保留 `junk/marker.txt`；`stop` 仍报「停止未经豆包确认」但 `done.txt` 未生成、无残留 PID，与修复前一致。证据：`cliworker-now-test/test/2026-11-24-doubao-windows/doubao-smoke-9.6/`，已核对不含用户或设备 ID；远程临时复测脚本已删除。
  - 未执行：Linux 实机复测、Windows Desktop 界面复测。Desktop 外（macOS、Windows）均未复现原竞态，修复按防御性设计验证。
- [x] 9.7 设置页模型目录报错与多余说明文字：豆包目录结果自 3b624d0 起多带私有启动凭证 `doubao`，写入模型目录缓存时被严格校验拒绝，设置页显示 `unrecognized_keys` 原文、模型列表为空；按 2026-12-01 用户要求删去设置页与 Worker 卡片上为豆包另加的说明文字
  - 修复：`src/host/settings-catalog-cache.ts` 的 `remember` 只缓存 `catalog` 与 `binding`。新增模拟回归用例（`tests/settings-catalog-cache.test.ts`），修复前复现同一 `unrecognized_keys` 报错，修复后 18 条通过
  - 删去：Worker 卡片的「云端工具…只显示本地步骤」；设置页副标题的三条限制说明（改用通用的「管理账号与模型偏好」）；「已安装 · 版本未知／最近检查版本」状态行（版本在「更新 CLI」页显示，未安装时的安装提示保留）；思考强度下的「所选模型与强度没有原生回读」。对应 i18n 条目与 `.cwn-worker-note` 样式一并删除；规格「豆包云端工具的如实展示」「豆包设置页、图标与更新」同步改为设置页与卡片不另加说明
  - 验证：`tests/panel.test.tsx`、`tests/settings-dialog.test.tsx`、`tests/settings-catalog-cache.test.ts` 共 451 条通过；`corepack pnpm typecheck` 通过；`corepack pnpm lint` 0 错误、334 条存量警告；`format:check` 报的 7 个文件在改动前已不合规，未整体格式化；`corepack pnpm build:preview` 与 `corepack pnpm build` 通过（日志 `.test-data/doubao-fix-build*.log`）
  - Desktop 实机（2026-12-01，macOS，豆包 2.37.2，重启 Desktop 后经内置浏览器直连 Host Web UI）：豆包设置页副标题为「管理账号与模型偏好」，无版本状态行与限制说明；默认模型下拉 16 项，与 `doubao model list --json` 一致；强度改为 Medium 再改回 Low 均保存成功、无报错；Worker 卡片 `doubao-1` 无说明行
  - 用户随后要求（2026-12-01）：所有 CLI 设置页思考强度下的「仅提供当前模型支持的选项」一并删除（含英文译文；`doc/usage-details.md` 的功能描述保留）。`tests/settings-dialog.test.tsx`、`tests/panel.test.tsx`、`tests/client-i18n.test.tsx` 共 454 条通过，typecheck、lint（0 错误）、`corepack pnpm build` 通过；这一项未在 Desktop 实机复看，需重启 Desktop 后生效
  - Windows Desktop（2026-12-01，Windows IP 已由 172.22.84.183 改为 192.168.1.148，按原主机密钥核对为同一台机器，`.test-data/windows-remote/config*.json` 已更新）：由 main `71289bb` 打测试包 `dsh-cliworker-now-71289bb7.tgz`（SHA-256 `851739bf…5ebe8c`，1,403 个文件），上传到 `%LOCALAPPDATA%\cliworker-now-remote\2026-12-01-doubao-windows-desktop\` 后哈希一致；原 0.9.3 profile 备份在同目录 `profile-before\`（1,397 个文件）；Desktop 自带 `dsh.cmd plugin --profile desktop add --save-exact` 安装完成，已装 1,403 个文件，构建标记哈希 `eb0060d2…0f657b2` 与 Mac 相同，`client.js` 不含已删文字
  - Windows 实机（SSH 转发 Host Web UI，内置浏览器）：豆包设置页副标题为「管理账号与模型偏好」、已登录，模型下拉 16 项、无报错，设置项说明只剩「新对话沿用的默认模型」，提示区为空；截图 `cliworker-now-test/test/2026-12-01-doubao-windows-desktop/windows-doubao-settings.jpg`。该项目原无豆包偏好，未做保存测试以免新增设置（保存路径已在 Mac 实测）；Windows 上没有豆包 Worker 卡片可看，卡片改动由单测与 Mac 覆盖
  - 未执行：全量 vitest；Linux
- [x] 9.8 发布验收补漏：成功终态仍有未配对工具时不得报告成功；Windows 安装识别测试的路径分隔符
  - 2026-12-01 附录 B 核对（Codex gpt-6.2-sol high，只读）指出 `src/host/native-doubao.mjs` 在 `result` 到达时不检查未收到 `tool_result` 的调用，可直接报告成功，与接入流程 8.3 节「缺少工具终态时不能报告成功」冲突。已照 Claude runner 的做法，成功终态时仍有未配对工具即判失败「原生任务结束时仍有未完成工具」；`tests/native-doubao.test.ts` 新增模拟用例，修复前失败、修复后通过；豆包 4 个测试文件 98 条通过
  - 续聊历史重放：2026-11-22 原生续聊流 `probe/p2.jsonl` 从新的 `system/init` 开始，只含新一轮的 Edit、Bash 与正文，不重放历史；写入协议文档与规格
  - v0.9.4 Windows 远程隔离检查（run `93bfe5e9`）中 `tests/doubao-integration.test.ts` 1 条失败：`classifyInstallation` 在所有平台以 `/` 返回 npm prefix，测试按 `\` 期望。生产代码经 `samePath`、`win32.join` 比较，不受影响；测试改按现有约定比较，macOS 24 条通过
  - 规格补「豆包能力边界」（不注入 DSH 工具桥、不传附件、原生技能／记忆／子任务由豆包管理）及工具缺少结果的场景；提案形态判定改为不涉及国内版与国际版；设计、协议、中英文使用说明的「询问」实测状态与 Desktop 复测状态同步

## 10. v0.9.4 发布验收 〔测试｜6h｜前置 7,8,9〕

- [x] 10.1 自动检查与 Windows 远程隔离检查
  - 版本号 0.9.4（`521bb87c`）。macOS 全量 vitest（521bb87c）9,181 通过、5 失败、15 跳过，运行时与 Windows 远程检查的构建并行；4 个失败文件单独重跑后豆包停止、WorkBuddy、ZCode 通过，下载总时限用例空闲时单独重跑两次 18/18 通过。`corepack pnpm typecheck`、OpenSpec 全量严格校验 36/36、`git diff --check origin/main...HEAD`、lint（0 错误、334 条存量警告）通过；格式检查报的文件在 main 上已不合规，本版未新增
  - Windows 远程 `93bfe5e9`（521bb87c）仅 `tests/doubao-integration.test.ts` 1 条失败，见 9.8；修复后 `8f19e74f`（43e361d）全部通过：冻结依赖、安装包解包、契约类型、类型检查、32 个 Windows CI 文件 1,059 通过 8 跳过、安装包 Host 加载
  - 日志：仓库内 `.test-data/release-v0.9.4/`
- [x] 10.2 正式构建、安装包与隔离安装
  - 退出 Mac Desktop 后 `corepack pnpm build`；与远程检查的隔离预览包比对，`lib` 1,179 个、`runtime-host` 218 个文件一致，仅 `lib/client.js(.map)` 的打包器 `//#region` 路径注释不同。`artifacts/dsh-cliworker-now-0.9.4-verification.json` 记录比对与界面核对，`scripts/package-release.mjs` 生成公开包，`npm pack` 得 `dsh-cliworker-now-0.9.4.tgz`：1,403 个文件，SHA-256 `fbe187ae27b96528d34b4baea7d5aaaa969064cd6e65e31bb5f411af92e13739`
  - 包内容扫描：无 `.env`、日志、密钥文件，无私人路径、邮箱、内网地址或令牌形态字符串；公开 `package.json` 的 repository、homepage、bugs 指向 `SuperWheel/dsh-cliworker-now`，无 scripts
  - 官方 dsh 0.2.2-rc.5 在全新隔离 HOME/DSH_HOME 的 web profile 安装：退出 0，版本 0.9.4，1,403 个文件与包内逐字节一致，`lib` 与 `runtime-host` 1,397 个文件与正式构建一致；临时 profile 已删除，日志 `2026-12-01-v0.9.4-release-acceptance/isolated-install/install.log`
- [x] 10.3 macOS 与 Windows Desktop
  - macOS（正式构建链接，经内置浏览器直连 Host Web UI 只读核对）：插件 v0.9.4、6/6 组件运行中，输入栏可编辑，18 个 CLI 设置页均显示状态，思考强度下无提示文字，「更新 CLI」检查完成（14 个可更新、3 个最新、1 个未安装）
  - Windows（原生安装器装入发布包，原 profile 备份 1,408 个文件在 `%LOCALAPPDATA%\cliworker-now-remote\2026-12-01-v0.9.4-release\profile-before\`）：1,403 个文件，Host、Client 与构建标记哈希与 macOS 正式构建相同；插件 v0.9.4、6/6 组件运行中，18 个 CLI 设置页显示状态，「更新 CLI」检查完成（17 个可更新、豆包归入「由原渠道管理」：这台机器的豆包装在 D 盘并经联接挂到 C 盘，插件不识别为 npm 安装）。豆包派遣与续聊见 7.3
- [x] 10.4 豆包真实冒烟（发布候选源码 43e361d）
  - macOS 豆包 2.37.2：`run-lPPtau` 中 catalog（16 个模型）、marker、followup、artifact、model-effort、ask-allow、ask-deny 通过；`run-BT4PCm` 补跑 auto-outside、stop 通过
  - Windows 豆包 2.38.1：`run-24W7yG` 默认 9 个用例全部通过
  - 首轮及一次重跑共 3 次失败，均为豆包进程退出码 3、`auth_unavailable: 无法连接身份验证服务`（Windows 03:57:16 followup、macOS 03:57:47 ask-allow 获批后的重做轮、macOS 04:00:36 auto-outside，UTC）。3 次都发生在两台设备同时使用同一豆包账号期间，单独运行时未出现；原因未确认，记入协议文档。证据：`2026-12-01-v0.9.4-release-acceptance/mac-smoke/`、`windows-smoke/` 与 `smoke-doubao-*.log`
- [x] 10.5 推送、GitHub Release、npm 发布与回读
  - 2026-12-01 用户批准后推送 main 与标签 `v0.9.4`（`3f8af841`）；GitHub Release「dsh-cliworker-now v0.9.4」附安装包与 `SHA256SUMS.txt`，附件下载回读 SHA-256 `fbe187ae…e13739` 与本地一致；npm 经网页二次确认发布 `dsh-cliworker-now@0.9.4`（发布输出 `+ dsh-cliworker-now@0.9.4`，shasum `386cba6d…3acf34b` 与本地安装包 SHA-1 一致）。按用户要求未轮询 registry 回读固定版本元数据
  - GitHub CI：Windows native runtime 通过（run 46574286164）；Linux checks 59 项失败（run 46574286189；v0.9.3 为 56 项），差异为 Hermes 接管计时用例波动，加 1 项新失败：`tests/cli-account-binding.test.ts` 的豆包「未登录应拒绝」用例，测试只模拟了 `homedir()`，Linux 上豆包登录标记取 `$HOME/.local/share`，前一条用例把标记写进了运行机真实 HOME。属测试隔离问题，产品代码不受影响
