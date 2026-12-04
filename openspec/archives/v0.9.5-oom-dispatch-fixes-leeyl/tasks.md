## 1. 需求、PRD 与 OpenSpec 〔产品｜3h〕

- [x] 1.1 核实 OOM 报告与 issue #20 并写 PRD
  - 2026-12-02 由 Codex gpt-6.2-astra 对 main `5fbea2db`（v0.9.4）与 DSH 0.2.2-rc.5 只读核实：issue #20 共 9 条，其中 5 条确认、4 条部分成立；OOM 用真实 SlotCore 探针复现双实例无界注册（六轮微任务注册 14 次未收敛）；主会话复核关键行
  - 用户确认：思考标题改回原生「思考」；issue #20 的功能请求现有能力已满足，不做
  - PRD `doc/prd/2026-12-02-v0.9.5-oom-dispatch-fixes-PRD.json`（同名 `.md`），面板 `prd/validate` 返回 0 个错误
- [x] 1.2 面板登记与排期
  - 新建版本 0.9.5（`reczz28givI5QF62`，热修复）；`POST prd` 返回 201，需求 REQ-0143（`reczz28givojXpGC`），飞书 PRD 文档已生成
  - `PATCH requirements/reczz28givojXpGC`：已排期、P0、R2000/I2/C0.8/E0.6、负责人 Leeyl、目标版本 0.9.5，返回 200；R 取 npm 近 30 天下载 3763（2026-11-03 至 2026-12-02）的约一半
  - 用户要求两天后发版：`PATCH versions/reczz28givI5QF62` 开发中、计划开始 2026-12-03、计划上线 2026-12-05，返回 200
- [x] 1.3 建变更并写 proposal、specs、design、tasks，严格校验后首次同步面板
  - `corepack pnpm exec pmspec new change --version 0.9.5 --topic oom-dispatch-fixes …` 生成本变更；需求快照 `doc/prd/2026-12-03-v0.9.5-REQ-0143.md`（面板评论读取不可用，快照已注明）
  - 规格增量由 Codex gpt-6.2-astra 起草、主会话核对：6 个能力域，11 条 MODIFIED、3 条 ADDED，保留原有 48 个场景
  - `pmspec validate v0.9.5-oom-dispatch-fixes-leeyl --strict` 通过；全量 `pmspec validate --all --strict` 37/37 通过
  - 首次同步：`tasks/sync?dryRun=1` 预演新建 7、更新 0、缺失 0、冲突 0；正式写入返回 201，新建 7 条任务（开始 12-03，截止 12-05）

## 2. 思考区与客户端单实例（OOM） 〔前端｜6h｜前置 1〕

- [x] 2.1 先写失败测试：真实 SlotCore 下两份客户端安装、第三方 `assistant-step` 条目、声明撤建与不同卸载顺序，限轮推进微任务，断言队列清空、注册次数有界、原生条目唯一、原生子槽仍在
  - `tests/harness-reasoning-records.test.tsx`、`tests/client-registration.test.ts` 新增 8 例，旧实现 8 例全部失败（例：推进 8 轮后已注册 18 次、仍余 1 个回调），新实现全部通过
  - 由 Codex gpt-6.2-astra 在 worktree `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/worktrees/2026-12-03-v095-client`（分支 `v0.9.5-client`，已并入 main 后删除）实现，提交 `98c72b84`
- [x] 2.2 删除 `assistant-step` 影子注册，限高滚动改在 `conversation.chat.reasoning.body` 固定优先级注册一次，只作用于已绑定 CLI 子会话，已有第三方定制时让位；标题用原生「思考」
  - `src/client/harness-reasoning-records.tsx`：优先级 99，委托原生 `conversation.chat.reasoning.content`；`src/client/i18n-messages.ts` 删除闲置的「思考记录」译项
  - 审查后补：订阅正文条目变化，第三方卸载后恢复限高（排除自身条目，双实例仍有界收敛），提交 `e5f70061`
- [x] 2.3 客户端安装按窗口单例：新安装先释放旧代次的注册、订阅与注入
  - `src/client/index.tsx`：`Symbol.for('dsh-cliworker-now.client.installation')` 登记代次；新代次等待旧 Cordis 作用域释放，过期卸载不清除新代次；用例覆盖两种卸载顺序与三代异步释放
  - 未执行：Desktop 热启用、停用、原地重挂的实机验证，见 7.2、7.3；自动测试 `tests/root-recovery.test.ts` 等通过
- [x] 2.4 更新 `tests/client-registration.test.ts`、`tests/harness-reasoning-records.test.tsx`，并跑 `tests/panel.test.tsx`、`tests/panel-native-composer.test.tsx` 回归
  - 4 个指定文件 180 例通过；另跑 root-recovery 与 client-i18n 2 个文件 52 例通过

## 3. 任务结果与同级派遣 〔后端｜5h｜前置 1〕

- [x] 3.1 `jobs.start` 结果元数据先行，`response` 按 UTF-8 字节预算保留尾部并加省略说明，整体不超过 12000 字节；测试覆盖 50 KB 回复、手动停止、多字节边界
  - 新增 `src/host/worker-job-result.ts`、`tests/worker-job-result.test.ts`；为 DSH 追加的状态行预留字节
  - 审查后补：元数据放得下时一律完整，只在总量超 12000 且元数据超 3000 字节时缩短说明文字，路径类字段不截；补完整路径只剩 8 字节正文的边界用例
- [x] 3.2 同级派遣上限按本轮发起者校验与计数，旧记录兼容；测试覆盖用户续聊、主 Agent 续聊不受限，子 Agent 仍受限
  - Worker 持久化本轮 `runInitiator`，缺字段视为非子 Agent；`initiator` 保留显示；`tests/sibling-dispatch.test.ts` 覆盖
- [x] 3.3 同级派遣审批在原询问位置不可用时回退主对话提问卡片并标明来源，主对话也不可用才拒绝并写入可见过程
  - `service-permissions.ts`、`service-dispatch.ts`；`tests/native-approval-relay.test.ts` 覆盖回退、原窗口可用不变、两处均不可用拒绝且过程显示「原审批窗口不可用，已拒绝」
  - 审查后补：只在确认送达前失败时回退，送达后的错误（含审计写入失败）按拒绝记录，用户已拒绝不重问
  - 3、4 与 5.3(c) 由 Codex gpt-6.2-astra 在 worktree `…/2026-12-03-v095-dispatch`（分支 `v0.9.5-dispatch`，已删除）实现，提交 `fea56901`；旧实现 21 例预期失败，13 个关联文件 474 例通过

## 4. 派遣启动与只读判定 〔后端｜4h｜前置 1〕

- [x] 4.1 选型授权结果一次性交给启动阶段，不询问时目录探测 2 轮降为 1 轮、询问时 3 轮降为不超过 2 轮；账号或项目变化时仍完整重授权
  - `service-dispatch.ts`、`service-launch.ts`、`service-context.ts`：凭据只存内存，核对项目、CLI、绑定、来源与选型；`tests/dispatch-flow.test.ts` 断言探测次数
  - 未执行：真实 CLI 的启动耗时对比
- [x] 4.2 只读能力判定前置并与 `submit` 共用：Kimi（非原生桥）、Qoder、Qoder CN、豆包 CLI 只读派遣零弹窗、零写入
  - 新增 `src/host/read-only-dispatch.ts`，入口与 `runtime.submit` 共用，文案不变；测试确认零弹窗、偏好文件不变，TRAE CN 照常
- [x] 4.3 Pi / OMP 账号忙且无目录缓存时进入可见、可取消的账号等待，不再约 30 秒后报错
  - `service-models.ts`、`own-account-lease.mjs`：登记主对话可见、可取消的后台等待；模拟占用 5 分钟后释放可继续，换号拒绝，取消无重试；`tests/busy-account-catalog.test.ts`
  - 审查后补：调用者自身持有同一账号租约时立即报错（防死锁）；等待从首次读取起合并 Host 停用信号
- [x] 4.4 Pi / OMP 目录暂时性失败不误报登录：`/models` 超时、网络异常、429、5xx 归为暂时性并有一次有界重试，零模型时提示暂时无法确认、请重试；仅认证拒绝提示登录（2026-12-03 实机验收发现，v0.9.4 起既有）
  - 工作树 `test/worktrees/2026-12-03-v095-pi-catalog-unknown`，基线 `511cffb3`。修改 `src/host/account-models.{mjs,d.mts}`、`pi-native-catalog.mjs`、`pi-omp-bridge.mjs`、`pi-omp-adapter.ts`、`catalog-notice.ts`、`adapters.ts`。首轮默认 8 秒，暂时失败最多再试一次，等待默认 500 毫秒，按 Retry-After 最多等 2 秒，重试有独立的最多 2 秒预算。
  - 先扩充 `tests/{account-models,pi-account-availability,pi-omp-adapter,pi-omp-windows-directories}.test.ts`。旧实现定向 17 项中 12 失败、5 通过；沙箱外的模拟 Pi、OMP 桥接均丢失 503 原因。加强取消断言后，用基线源码单独复跑，确认旧探测在应等待时已返回。修复后验证了 429 恢复、连续 503、自身超时、长 Retry-After、等待中取消、401、成功空列表，以及 31 个候选按两条路由筛选和下次查询恢复；设置目录和派遣准备都区分三种空目录提示。
  - `pnpm exec vitest run` 分两组通过 15 个文件、548 项（359 + 189）。含环回 HTTP 的 11 个文件在沙箱外复跑通过。工作树内 `pnpm build`、`pnpm typecheck` 通过；`pnpm lint` 0 错误、332 个警告，7 个改动源码文件对照基线无新增警告。日志在工作树 `.test-data/4.4/`。本次使用模拟账号、服务商和原生 CLI，未进行真实账号、模型或 Desktop 验收。
  - Codex gpt-6.2-astra 实现，提交 `a1fbedce`，合并为 `7344f230`，工作树与分支已删除。
  - Mac 实机复测发现首版问题：首次 `/models` 超时（8 秒）后仍再试一次，Pi 目录读取子进程超过 Host 的 15 秒限时被终止，报成「无法读取 Pi/OMP 原生模型目录，请检查本机配置」（pi-1，排队到失败 16.4 秒）。改为整次探测共用原 8 秒时限，剩余不足「等待 + 1 秒」时不重试，超时不再重试；`tests/account-models.test.ts` 的超时用例改为只请求 1 次，并新增剩余时限不足时不重试的用例。规格与 design 决定 13 同步。
  - 修正后自动检查：沙箱外全量 `vitest run` 374 个文件、9269 例通过、15 例跳过（修正前第一次全量有 2 例失败，当时构建与 Desktop 启动并行，重跑未复现，按偶发记录）；`pnpm typecheck` 通过；`pnpm lint` 0 error、332 warning；`pnpm build:preview` 与正式构建成功。
  - Mac Desktop 复测（正式构建，重启后加载）：同一会话新派 pi-2，排队到失败 11.0 秒，提示「Pi 暂时无法确认当前账号的模型目录（服务商超时或繁忙），请稍后重试」，页面上没有「请登录或刷新」。证据 `mac/pi-catalog-fix-events.txt`。
  - 根因环境核实：本机 Pi 使用插件代管配置中的 magpie 网关（API Key）。用 Desktop 自带 Electron（Node 24.21.0）经系统代理调用插件的 `hostFetch` 请求 `/models`（只读元数据，未调用模型），10 次都返回 200，耗时 2.7–8.9 秒，其中 1 次超过 8 秒时限；另一轮 3 次中有 1 次 5 秒时 TLS 连接被重置（ECONNRESET）。直连 curl 为 2.8–3.6 秒。说明暂时性失败来自经代理访问该网关时慢且偶尔断开，分类无误。证据 `mac/pi-magpie-models-latency.txt`。
  - 未执行：本机网关慢时 Pi 仍无法启动（按规格不放行未确认模型）；OMP 与 Windows 未做真实复测。
  - 决定（2026-12-03 用户）：探测时限先保持 8 秒，不提到 10 秒（10 秒离 Host 15 秒进程上限只剩约 2 秒，Windows bridge 启动更慢）。

## 5. 运行时并发边界 〔后端｜6h｜前置 1〕

- [x] 5.1 按 runId 有界保留已结束轮次终态，原生显示子会话挂接较早轮次时直接收尾
  - 新增 `src/host/completed-runs.ts`（每 Worker 最近 4 轮、10 分钟、消费或 dispose 释放）与 `tests/completed-runs.test.ts`；`tests/harness-conversation.test.ts` 覆盖 R2 运行时挂接 R1、未知或已消费轮次仍报错、无重放
  - 审查后补：缓存失效后，身份匹配的已持久化当前轮终态仍可修复显示
  - 5.1、5.2、5.3(a)(b)、5.4 由 Codex gpt-6.2-astra 在 worktree `…/2026-12-03-v095-runtime`（分支 `v0.9.5-runtime`，已删除）实现，提交 `cb6e3078`；旧实现 9 例失败，关联 334 例通过
- [x] 5.2 `assertManagedIdle` 与调度共用占用判断，队首派发凭认领标识放行
  - `runtime.ts` 新增 `occupied()`；`tests/followup-queue.test.ts` 覆盖队首等待父会话时手动续聊、删除被提示等待，队首自身可发，迟到失败只暂停对应代次
- [x] 5.3 隔离副本按最终可写性调度；复制后校验主目录指纹并重试或排队；已绑定副本续聊的启动前授权使用副本目录
  - (a) 调度与启动共用原生模式判定；审查后改为按本轮实际启动模式判定，两个 Kimi「仅工作区编辑」仍互斥，宿主只读降级为规划的任务不互斥不复制；启动 CLI 前复读权限快照，变化即拒绝
  - (b) `isolated-workspace.ts` 复制前后比较路径、大小、mtime，审查后加 ctime 与权限位；变化一次重复制，连续两次排队
  - (c) 新增 `src/host/followup-directory.ts`，副本续聊读取副本配置授权；审查后补：未获准时删除本次重建的副本并恢复 released
  - `tests/isolated-runtime.test.ts`、`tests/isolated-workspace.test.ts` 覆盖；未覆盖：保留 mtime 且同大小同 ctime 的内容替换（未加内容哈希，成本高）
- [x] 5.4 跨账号续接标记记录所属账号，旧标记清除；测试覆盖 A→B 失败→A 再遇瞬态错误
  - `runtime.ts`、`storage.ts` 在私有账号绑定文件记录重建目标账号与会话 ID；`tests/cross-account-continuation.test.ts` 覆盖 A 沿用原会话、旧标记清除、B 在 Host 重启后续接成功清标

## 6. 文档与规格 〔产品｜2h｜前置 2〕

- [x] 6.1 更新 `doc/design.md` 思考记录条目（追加 2026-12 的决定）、README 与 `doc/feature-details.md` 中思考记录的描述，中英文同步
  - `doc/design.md` 新增「2026-12-03：CLI 思考正文与客户端单实例（v0.9.5）」；`README.md`、`README.en.md`、`doc/feature-details.md`、`doc/feature-details.en.md` 改为原生「思考」与限高滚动，提交 `98c72b84`
- [x] 6.2 归档前核对规格增量与实现一致
  - 2026-12-03 Codex gpt-6.2-sol 只读核对 HEAD `7afd7b64`（7 个能力域、15 条需求、93 个场景）：11 条 MODIFIED 完整保留基础规格的 48 个场景。最终答案中间约 13 KB 在 Codex 日志里即被截断，cli-model-discovery、isolated-workspace、native-cli-conversations、worker-conversation-interaction 的逐条表格缺失，8 条修正项完整
  - ① 已对齐：`specs/worker-run-outcomes/spec.md`「任务结果在输出预算内保持完整」及「元数据单独超限」，`design.md` 决定 3。按 `worker-job-result.ts` 记录宿主状态行、说明字段缩减条件、保留路径及正文标记的预算边界。
  - ② 已对齐：`specs/cli-account-isolation/spec.md`「独占账号按账号排队」下「等待期间换号」「运行队列中换号」，`specs/worker-dispatch/spec.md`「同次派遣复用目录授权」下「询问期间换号」，以及 `design.md` 决定 6、11。目录等待换号失败，已入运行队列的轮次和已作答的选型分别按新账号复核。
  - ③ 已对齐：`specs/worker-dispatch/spec.md`「同级派遣的选型、档位与审批位置」下「原窗口关闭后向主对话询问」「两个位置都不可用」「原生审批已送达后出错」，以及 `design.md` 决定 5。记录投递边界、两种标题和失败提示所在过程。
  - ④ 已对齐：`specs/worker-dispatch/spec.md`「同目录写任务调度」下「跟随只读不互斥」，`specs/isolated-workspace/spec.md`「副本创建与上限」下「复制期间主目录变化」，以及 `design.md` 决定 10。按实际 `plan` 模式判定只读，复制前后比较源树元数据指纹，检测到变化后重复制一次。
  - ⑤ 已对齐：`specs/cli-account-isolation/spec.md`「改接后的会话状态」下「切回原账号后重试」「重建来源账号重试成功」「重建来源账号再次出错」「整份用量回执缺失」，以及 `design.md` 决定 12 和迁移说明。记录最近启动绑定、待重建目标标记、清标条件及整份用量缺失时的显示。
  - ⑥ 已对齐：`specs/worker-dispatch/spec.md`「子 Agent 发起派遣的上限」下「超出发起上限」及「选型和宿主权限保持」下「无整进程只读模式的 CLI」，以及 `design.md` 决定 4、9。计数包含停止中，未选档的豆包 CLI 在主对话仅可查看时拒绝派遣。
  - ⑦ 已对齐：`specs/cli-model-discovery/spec.md`「账号模型目录暂时无法确认时如实提示」下「剩余时限不足时不重试」「服务商要求等待超过 2 秒」，`specs/native-cli-conversations/spec.md`「CLI 生成与唯一执行」下「终态等待超时」「缓存失效后修复当前轮显示」，以及 `design.md` 决定 7、13。记录探测 8 秒、每次捕获 15 秒、重试条件和每 Worker 4 轮、10 分钟的终态缓存。重试等待后重算请求定时器，下限为 1 毫秒，未再次判断是否可以发起重试。
  - ⑧ 已对齐：`specs/worker-conversation-interaction/spec.md`「每轮持久思考记录」下「Windows 冷启动内存」，以及 `design.md` 决定 1。1050 MB 来自报告环境约 750 MB 加 300 MB，任务 7.2 的 Windows 验收机未测同条件停用插件的冷启动基线。
  - 规格核验：11 条 MODIFIED 需求保留主规格的 48 个场景。`corepack pnpm spec validate v0.9.5-oom-dispatch-fixes-leeyl --strict` 通过，`corepack pnpm spec:check` 使用临时 Corepack 转发入口通过（37 项通过，0 项失败），`git diff --check` 通过。行为依据为 v0.9.5 源码、既有测试及任务 7.2 的采样记录。
  - 2026-12-04 主会话复核：src/、tests/ 与标签 v0.9.5 一致，本次只改规格文本。⑤「切回原账号后重试」由「按普通瞬态错误重试」改为「按普通失败报告」：Host 没有同账号瞬态错误自动重试，`tests/cross-account-continuation.test.ts`「keeps transient errors on the original session」确认失败轮只启动一次、沿用原会话，下一轮续聊成功，属措辞修正而非缺陷。①「元数据单独超限」末句对应 `worker-job-result.ts` 不再压缩固定字段；固定字段合计远小于 12000 字节，实际输出不超限。⑦ 重试等待后请求定时器取剩余时限与 2 秒的较小值（下限 1 毫秒），不会越过原 8 秒截止时间
  - 2026-12-04 归档（7.3 阻塞项保留未勾，`pmspec archive --yes`）：合并 4 条新增、11 条修改需求。合并后 `pnpm spec:check` 报主规格 isolated-workspace「副本创建与上限」、worker-dispatch「选型和宿主权限保持」「同级派遣的选型、档位与审批位置」正文超过 500 字；把已由场景覆盖的细节（指纹字段清单、只读支持 CLI 继续选型、审批失败记录位置、档位来源）压缩为概括写法，规则不变，复跑 36/36 通过

## 7. 验收与发布 〔测试｜6h｜前置 2,3,4,5,6〕

- [x] 7.1 自动检查：关联测试、`pnpm typecheck`、`pnpm lint`（0 error）、变更文件 `pnpm format:check`、`pnpm build:preview`
  - 合并后 main（`afe6c084`）沙箱外 `vitest run`：374 个文件、9255 例通过、15 例跳过；合并三个分支时第一次全量有 1 例失败，输出被截断未能定位，后续三次全量均未复现，按偶发记录
  - `pnpm typecheck` 通过（DSH 0.2.2-rc.5）；`pnpm lint` 0 error、332 warning（基线 334）
  - Prettier：本次新增 6 个文件全部通过；改动的 29 个存量文件仍有原有格式告警，改动行未引入新问题，按「不整文件重排存量文件」未处理
  - `pnpm build:preview` 成功，隔离包 `.cache/preview-package`
  - 合并后由 Codex gpt-6.2-astra reviewer 审查 `af25f208..afe6c084` 前的合并结果，报 11 条（P1 3、P2 7、P3 1）；修复 10 条（worktree `…/2026-12-03-v095-review-fixes`，提交 `e5f70061`，均先在旧代码红测复现），「CLI Worker 看不到 `cliworker_followup` 入口」属既有路由设计、范围外未改
- [x] 7.2 Windows 实机（192.168.1.148）：冷启动 Desktop 打开含 CLI Worker 子会话的会话，每 2 秒采样渲染进程内存 60 秒，峰值不超过 1050 MB；热启用、停用、再启用后各窗口只有一个客户端实例
  - 2026-12-03 环境：DSH Desktop 0.2.2-rc.5。测试包取自 `03784678`（包内版本号仍为 0.9.4），SHA256 `84780b2b…`，用原生安装器装入；1415 个文件逐个核对 SHA256 一致，profile 已备份到远端 `profile-before\`。Desktop 都通过「应用→退出」的 UIA 菜单正常退出，没有强杀进程。
  - 渲染进程峰值（WS / 私有）：
    - 0.9.4 旧版：冷启动 292 / 231 MB，两轮热切换 298 / 233 MB。
    - 0.9.5：冷启动 279 / 219 MB，两轮热切换 301 / 235 MB；打开豆包 Worker 子会话时 242 / 173 MB；冷启动直接恢复到该子会话时 255 / 191 MB。
    - 全部低于 1050 MB。旧版在本机同样没有复现 OOM，所以这些数据只说明没有退化，报告人原环境的复测留到跟进。
  - 单实例：Web UI 里窗口登记 `Symbol.for('dsh-cliworker-now.client.installation')` 只有 1 份，`cwn-reasoning-records-body` 样式也只有 1 份。两轮热切换中，停用后两者都是 0，原地启用后都是 1。停用时网页会自动刷新并白屏，这是 DSH 热切换后刷新带旧注入的已知问题，旧版一样；重新打开地址即可恢复。stdout、stderr 中没有 error、oom 或 `useConversation`。
  - 证据：`cliworker-now-test/test/2026-12-03-v0.9.5-acceptance/windows/`（`*/memory*.json`、`install-plugin-result.json`）与同目录 `README.md`
- [ ] 7.3 macOS Desktop 回归：思考过程显示与限高滚动、同级派遣审批回退、只读派遣拒绝、长回复结果；真实 CLI 只测改动涉及的 Qoder、豆包只读拒绝与 Pi 账号忙排队，未执行的写明
  - 2026-12-03 已完成（正式构建已链接 Desktop，重启后加载）：
    - 冷启动渲染进程 phys_footprint 峰值 241 MB；热切换期间在 218–256 MB 之间。窗口登记与样式各 1 份，热切换后同样各 1 份。
    - OpenCode Worker 子会话中，行标题为原生「思考」，页面上没有「思考记录」。展开后正文包在 `.cwn-reasoning-records-body` 里（max-height 384px、overflow auto）。主对话展开思考后没有这层容器。原地热启用后，子会话中容器仍然生效。
    - 只读派遣：主 Agent 以 `read_only=true` 派遣通称 `qoder` 和 `doubao`，两次都在选版本、选模型之前报错，分别是「Qoder 当前 ACP 未公开只读规划模式，无法安全执行规划任务」和「豆包 CLI 不支持规划模式」；没有出现问题卡片。`~/.dsh/cliworker-now` 前后快照一致，没有新写入，没有调用 CLI 模型。
  - 2026-12-03 补测（用户批准真实 CLI 调用）：
    - 长回复结果预算：主 Agent 派 Pi Worker pi-2，先 `sleep 90`，再输出 1–3000，最终回复 13892 字节。主 Agent 用 `job_output` 读到 11980 字节（≤12000），是合法 JSON；元数据 `cli`、`workerId`、`agentName`、`runId`、`task`、`status`、`permission`、`permissionSummary` 都完整。`response` 以「（前 4463 字节已省略，完整回复见 Worker 记录）」开头，省略的 4463 字节加保留的 9429 字节正好等于原文，尾部与原文逐字一致，末行为 3000。证据 `mac/pi-2-job-output.json`
    - 同级派遣审批回退：在 MiMo Worker mimo-1 的 Worker 框续聊（用户发起），让它调用 `cliworker_start` 派同级 OpenCode。该会话没有确认过 OpenCode 设定，所以会弹问题。卡片没有出现在 Worker 框里，而是落在主对话，标题为「来自 mimo-1：是否沿用 workbuddy-ai/glm-5.3-flash · 默认 · 不使用角色预设？」；「来自 …：」前缀只在回退分支加。点「跳过」后，结果回到 mimo-1 的工具调用，为「请选择沿用或重新选择；任务尚未启动」，没有创建 OpenCode Worker。另外，Pi 发起者 pi-2 在本会话已确认过 Pi，所以同级派遣不弹问题、直接派出 pi-3（隔离副本运行，SUCCESS）。证据 `mac/sibling-mimo-1-events.txt`
  - 阻塞：Pi/OMP 账号忙时排队无法在 Mac 实机触发。该路径只在插件代管 OAuth 刷新的共享租约下出现；本机 Pi 用 API 配置（`~/.pi/agent/auth.json` 为空），OMP 的两个 OAuth 凭据都已停用。在 `~/Documents` 这个没有 Pi 缓存的工作区实测，pi-2 运行期间派 Pi，11 秒直接出现选型卡片，没有进入等待。要做这项需用户登录可续期的 Pi/OMP OAuth 账号，目前只有单元测试覆盖。
  - 新发现（既有问题，非 v0.9.5 回归）：Pi 启动前的实时选型授权 3 次报「Pi 当前账号暂无可用模型，请登录或刷新」，分别是 pi-1 首次启动、pi-2 续聊、mimo-1 派同级 Pi；单独重派可以成功。Codex gpt-6.2-astra 只读排查结论：服务商 `/models` 探测超时、429/5xx 或网络异常时，统一记为 unknown，结果为零模型，被误报成登录问题（`src/host/account-models.mjs:163,219,298`、`pi-native-catalog.mjs:443,465`、`pi-omp-bridge.mjs:422`、`adapters.ts:398`）。v0.9.4 起就是这样；没有证据表明跨目录覆盖或与 v0.9.5 改动有关。建议改正错误分类（区分暂时无法确认与认证拒绝），加有界重试，并补脱敏诊断字段；尚未修复。
  - 新发现的误报已并入本次修复，见 4.4（Mac 复测提示正确）。
  - 证据：`cliworker-now-test/test/2026-12-03-v0.9.5-acceptance/mac/` 与 `README.md`
- [x] 7.4 发布 v0.9.5（GitHub 提交与发布须用户当轮批准）
  - 2026-12-03 用户批准发布。改号提交 `7afd7b64`（package.json、README 备用安装包链接与 5 处协议客户端版本）
  - Mac 自动检查（7afd7b64）：全量 vitest 374 个文件、9269 通过、15 跳过、0 失败；`pnpm typecheck` 通过；OpenSpec 全量严格校验 37/37；`git diff --check origin/main...HEAD` 通过；lint 0 error、332 warning。日志 `.test-data/release-v0.9.5/`
  - Windows 远程隔离检查 run `97ca7ad1`（7afd7b64）：冻结依赖、安装包列表与解包、契约类型、类型检查、32 个 Windows CI 文件 1067 项（1059 通过、8 跳过、0 失败）、安装包 Host 加载全部通过。第一次尝试因 Mac PATH 上没有 `pnpm` 在开始前失败，改用 corepack 转发脚本后重跑
  - 正式构建与隔离预览包比对：`lib` 1191/1191、`runtime-host` 218/218 一致，仅 `lib/client.js(.map)` 的打包器 `//#region` 路径注释不同。`artifacts/dsh-cliworker-now-0.9.5-verification.json` 记录比对与界面核对；`scripts/package-release.mjs` 生成公开包，`npm pack` 得 `dsh-cliworker-now-0.9.5.tgz`：1415 个文件，SHA-256 `3b715308782c635284044941281877937b637d9268a4fc0e4c4ff38b21bd78dd`，SHA-1 `fb253895630ce6e50fc3bf44117cefd2666470ca`
  - 包内容扫描：无 `.env`、日志、密钥文件，无私人路径、邮箱、内网地址或令牌形态字符串；公开 `package.json` 的 repository、homepage、bugs 指向 `SuperWheel/dsh-cliworker-now`，无 scripts
  - 官方 dsh 0.2.2-rc.5（项目锁定版本，pnpm 用 Desktop 自带的 11.25.0；新 HOME 下 corepack 下载 pnpm 卡住，改用自带版本）在全新隔离 HOME/DSH_HOME 的 web profile 安装：退出 0，版本 0.9.5，1415 个文件与包内逐字节一致，`lib` 与 `runtime-host` 1409 个文件与正式构建一致；临时 profile 已删除，日志 `cliworker-now-test/test/2026-12-03-v0.9.5-acceptance/isolated-install/install.log`
  - macOS Desktop（正式构建链接，经内置浏览器直连 Host Web UI 只读核对）：插件 v0.9.5 已启用、6/6 组件运行中，CLI Worker 面板正常，18 个 CLI 设置项均显示状态（Qoder「账号状态暂不可用」、WorkBuddy「未安装」），Pi 设置页列出默认模型
  - Windows Desktop（原生安装器装入发布包，原 profile 备份在 `%LOCALAPPDATA%\cliworker-now-remote\2026-12-03-v0.9.5-release\profile-before\`）：1415 个文件逐个核对 SHA-256 一致，Host 哈希与 macOS 正式构建相同；插件 v0.9.5 已启用、6/6 组件运行中，18 个 CLI 设置项均显示状态（Hermes 登录已失效、Qoder 两版原生账号未认证，均为该机账号状态）；经「应用→退出」UIA 菜单正常退出。证据 `cliworker-now-test/test/2026-12-03-v0.9.5-acceptance/windows-release/`
  - 2026-12-03 推送 main 与标签 `v0.9.5`（`1c48f0ef`）；GitHub Release「dsh-cliworker-now v0.9.5」附安装包与 `SHA256SUMS.txt`，附件下载回读 SHA-256 `3b715308…bd78dd` 与本地一致
  - GitHub CI：Windows native runtime 通过（run 47137590237）；Linux checks 58 项失败（run 47137590080；v0.9.4 为 59 项），集中在 workbuddy-registration、cli-management-*、build-client-remote-info 等已知 Linux 平台用例，本版改动文件中无失败
  - 2026-12-03 用户登录 npm 并发布 `dsh-cliworker-now@0.9.5`；固定版本元数据回读：version 0.9.5，shasum `fb253895630ce6e50fc3bf44117cefd2666470ca` 与本地包一致，integrity `sha512-mpV7YhQM…TiX9og==`，dist-tags latest 为 0.9.5
  - 真实 CLI：本版改动涉及的 Pi（目录误报修复）、Qoder 与豆包只读拒绝、MiMo/OpenCode 同级派遣回退、Pi 长回复已在 7.3 用同源构建实测；Pi/OMP 账号忙排队仍阻塞（需可续期 OAuth 账号）

## 跟进

- 发布后在 issue #20 回复各条处理结果、修复版本，并说明逐个子 Agent 选择模型和强度的现有用法
  - 2026-12-04 用户批准后已回复：https://github.com/SuperWheel/dsh-cliworker-now/issues/20#issuecomment-7397804150（9 条处理结果、修复版本 v0.9.5、模型与强度的三种用法）；issue 保持打开，关闭待用户同意
- 邮件告知 OOM 报告人修复版本，请其在原环境复测
- 复盘截止：2026-12-12，回填报告环境峰值内存
