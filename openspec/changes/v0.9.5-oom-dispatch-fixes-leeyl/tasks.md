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

- [ ] 2.1 先写失败测试：真实 SlotCore 下两份客户端安装、第三方 `assistant-step` 条目、声明撤建与不同卸载顺序，限轮推进微任务，断言队列清空、注册次数有界、原生条目唯一、原生子槽仍在
- [ ] 2.2 删除 `assistant-step` 影子注册，限高滚动改在 `conversation.chat.reasoning.body` 固定优先级注册一次，只作用于已绑定 CLI 子会话，已有第三方定制时让位；标题用原生「思考」
- [ ] 2.3 客户端安装按窗口单例：新安装先释放旧代次的注册、订阅与注入
- [ ] 2.4 更新 `tests/client-registration.test.ts`、`tests/harness-reasoning-records.test.tsx`，并跑 `tests/panel.test.tsx`、`tests/panel-native-composer.test.tsx` 回归

## 3. 任务结果与同级派遣 〔后端｜5h｜前置 1〕

- [ ] 3.1 `jobs.start` 结果元数据先行，`response` 按 UTF-8 字节预算保留尾部并加省略说明，整体不超过 12000 字节；测试覆盖 50 KB 回复、手动停止、多字节边界
- [ ] 3.2 同级派遣上限按本轮发起者校验与计数，旧记录兼容；测试覆盖用户续聊、主 Agent 续聊不受限，子 Agent 仍受限
- [ ] 3.3 同级派遣审批在原询问位置不可用时回退主对话提问卡片并标明来源，主对话也不可用才拒绝并写入可见过程

## 4. 派遣启动与只读判定 〔后端｜4h｜前置 1〕

- [ ] 4.1 选型授权结果一次性交给启动阶段，不询问时目录探测 2 轮降为 1 轮、询问时 3 轮降为不超过 2 轮；账号或项目变化时仍完整重授权
- [ ] 4.2 只读能力判定前置并与 `submit` 共用：Kimi（非原生桥）、Qoder、Qoder CN、豆包 CLI 只读派遣零弹窗、零写入
- [ ] 4.3 Pi / OMP 账号忙且无目录缓存时进入可见、可取消的账号等待，不再约 30 秒后报错

## 5. 运行时并发边界 〔后端｜6h｜前置 1〕

- [ ] 5.1 按 runId 有界保留已结束轮次终态，原生显示子会话挂接较早轮次时直接收尾
- [ ] 5.2 `assertManagedIdle` 与调度共用占用判断，队首派发凭认领标识放行
- [ ] 5.3 隔离副本按最终可写性调度；复制后校验主目录指纹并重试或排队；已绑定副本续聊的启动前授权使用副本目录
- [ ] 5.4 跨账号续接标记记录所属账号，旧标记清除；测试覆盖 A→B 失败→A 再遇瞬态错误

## 6. 文档与规格 〔产品｜2h｜前置 2〕

- [ ] 6.1 更新 `doc/design.md` 思考记录条目（追加 2026-12 的决定）、README 与 `doc/feature-details.md` 中思考记录的描述，中英文同步
- [ ] 6.2 归档前核对规格增量与实现一致

## 7. 验收与发布 〔测试｜6h｜前置 2,3,4,5,6〕

- [ ] 7.1 自动检查：关联测试、`pnpm typecheck`、`pnpm lint`（0 error）、变更文件 `pnpm format:check`、`pnpm build:preview`
- [ ] 7.2 Windows 实机（192.168.1.148）：冷启动 Desktop 打开含 CLI Worker 子会话的会话，每 2 秒采样渲染进程内存 60 秒，峰值不超过 1050 MB；热启用、停用、再启用后各窗口只有一个客户端实例
- [ ] 7.3 macOS Desktop 回归：思考过程显示与限高滚动、同级派遣审批回退、只读派遣拒绝、长回复结果；真实 CLI 只测改动涉及的 Qoder、豆包只读拒绝与 Pi 账号忙排队，未执行的写明
- [ ] 7.4 发布 v0.9.5（GitHub 提交与发布须用户当轮批准）

## 跟进

- 发布后在 issue #20 回复各条处理结果、修复版本，并说明逐个子 Agent 选择模型和强度的现有用法
- 邮件告知 OOM 报告人修复版本，请其在原环境复测
- 复盘截止：2026-12-12，回填报告环境峰值内存
