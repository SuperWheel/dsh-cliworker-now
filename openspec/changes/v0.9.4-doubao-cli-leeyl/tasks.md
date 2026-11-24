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
  - ask_always：工作区外写入与 `curl` 联网均被拒绝，工具结果 `is_error: true`（"User rejected sandbox escalation"），终态带 `permission_denials`，目标目录为空（`ask.jsonl`）；工作区内 Write 与 `python3` 运行直接放行（`ask2.jsonl`）→ 第一项定为「仅工作区」，不叫「询问」
  - always_allow：工作区外写入成功、`curl` 返回 200（`allow.jsonl`）
  - `--model person-deepseek-v4-1-flash-261017 --effort low`：退出码 0；非法模型、模型不支持的强度均以 `invalid_arguments` 终态拒绝，退出码 2；init 与 stderr 都不回报模型，无原生回读；事件流没有 thinking 块（`model.jsonl`、`badmodel.jsonl`、`badeffort.jsonl`）
  - 不存在的续聊 ID：`internal_error`「数据不存在（错误码 712017001）」，退出码 1（`badresume.jsonl`）
  - 启动器 `scripts/run.cjs` 只做更新检查并以相同参数启动主程序，转发 SIGINT/SIGTERM：两者等价；`doubao-cli-pc-login/generation` 在 2.37.2 仍存在
  - 今天 `model list` 为 14 个模型（新增 Doubao 2.1 Turbo），印证不写死模型 ID
  - 长命令会进入后台任务，再经 `TaskOutput` 工具等待（`stop-INT.jsonl`）
- [x] 1.6 `pnpm spec validate v0.9.4-doubao-cli-leeyl --strict` 与 `pnpm spec:check`
  - 2026-11-22 shell 中没有 pnpm，改用 `corepack pnpm spec validate vnext-doubao-cli-leeyl --strict --no-interactive`：通过；等价全量 `corepack pnpm spec validate --all --strict --no-interactive`：38/38 通过
- [ ] 1.7 未实测的边界：完全权限与自动审批的实际差异；未登录、额度耗尽、限流时的报错形态（未执行：always_allow 已放行越界写入和联网，差异只能看 `--help`；额度耗尽无法人为触发；未登录需退出用户账号，未经授权不做）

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
  - 代码与模拟夹具单测：`%LOCALAPPDATA%\doubao_cli\app\current\doubao.exe` 与 npm `.cmd`；Windows 实机见 7.3（未执行）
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

- [ ] 6.1 runner 单元测试（模拟 CLI，夹具标注模拟）：成功、工具成败、续聊不一致、缺少 init、终态后仍有输出、非零退出、截断
- [ ] 6.2 发现与版本：启动器归一、社区同名包被拒、旧版本被拒
- [ ] 6.3 账号与目录解析；权限与规划拒绝；停止确认与未确认
- [ ] 6.4 关联回归、`pnpm typecheck`、`pnpm lint`、`pnpm build:preview`

## 7. 真实验收 〔测试｜8h｜前置 6〕

- [ ] 7.1 macOS 隔离包：派遣、实时过程、续聊、停止、模型与强度、各档位、生图落盘，检查事件、退出码与产物
  - 2026-11-24 新增 `scripts/smoke-doubao.ts` 与 `pnpm smoke:doubao`。按用例保存 Worker 历史并从磁盘回读；默认执行除生图外的用例。带提示词的用例和隔离包复核留待指挥执行，7.1 保持未勾选。
  - `corepack pnpm smoke:doubao --catalog-only` 实测账号通过验证、目录 14 个模型、模型轮次 0。回读证据 `.test-data/doubao-smoke/run-4aWd2E/report.json`，运行目录 0700、报告 0600。
  - `corepack pnpm typecheck`、`corepack pnpm lint`、`corepack pnpm exec prettier --check scripts/smoke-doubao.ts` 与 `corepack pnpm smoke:doubao --help` 均通过。Lint 0 错误、334 条存量警告，新脚本无警告。
- [ ] 7.2 Desktop 正式构建后复核（无活动任务时）
- [ ] 7.3 Windows（未执行：待安排远程环境）
- [ ] 7.4 Linux（未执行：本项目暂无 Linux 实机验收环境）

## 8. 文档同步与归档 〔产品｜4h｜前置 7〕

- [ ] 8.1 `doc/protocols/doubao-protocol.md`、README、`doc/usage-details*.md`、`doc/design.md`、AGENTS.md 支持列表
- [ ] 8.2 接入流程 1.5 节示例与 1.4 节豆包条目更新为 2.37.2 的现状
- [ ] 8.3 附录 B 逐项核对，`pnpm spec:check`，归档
