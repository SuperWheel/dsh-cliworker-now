## 1. 需求、PRD 与 OpenSpec 〔产品｜3h〕

- [x] 1.1 核对 issue #18、#19 根因并写 PRD
  - 2026-11-24 在 main `2e41cfc` 上逐条核对两份 issue 的源码定位，与描述一致；补充发现安装后复核（`cli-management/install.ts:78`）同用一套判定，以及未识别安装、ZCode 插件私有 runtime、macOS Codex.app 内置 CLI、`NO_RELEASE_SOURCE` 同样未比较版本即进入「需要手动更新」
  - 用户选定：#19 组合修复；两个 issue 合成一条需求
  - PRD 草稿 `doc/prd/2026-11-24-v0.9.4-cli-update-windows-misreport-PRD.json`（同名 `.md`），面板 `prd/validate` 0 个错误
- [x] 1.2 面板登记与排期
  - `POST prd` 返回 201，需求 REQ-0142（`reczz28dTyTRETa2`），飞书 PRD 文档已生成
  - `PATCH requirements/reczz28dTyTRETa2`：已排期、P1、R1500/I1/C0.8/E0.5、负责人 Leeyl、目标版本 0.9.4，返回 200
  - 用户确定 0.9.4 计划开始 2026-11-24、计划上线 2026-12-01：`PATCH versions/reczz28caQLBwzFi` 返回 200
- [x] 1.3 建变更并写 proposal、specs/cli-update、design、tasks
  - `corepack pnpm exec pmspec new change --version 0.9.4 --topic cli-update-windows-misreport …` 生成本变更；需求快照 `doc/prd/2026-11-24-v0.9.4-REQ-0142.md`（面板评论读取不可用，快照已注明）
  - `pmspec validate … --strict` 通过；全量 `pmspec validate --all --strict` 37/37 通过
  - 首次同步：`tasks/sync?dryRun=1` 预演新建 6、更新 0、缺失 0、冲突 0；正式写入返回 201，新建 6 条任务（开始 11-24，截止 12-01）

## 2. Windows 未安装判定 〔后端｜3h｜前置 1〕

- [ ] 2.1 `WindowsCliNotFoundError` 增加 `reason: 'not-installed'`，支持 `traecn`；`adapters.ts` TRAE CN 缺失分支改抛该错误
- [ ] 2.2 检查服务与安装后复核补 `instanceof WindowsCliNotFoundError` 判定
- [ ] 2.3 回归测试：四个 CLI 缺失归未安装；Qoder 跨变体、TRAE CN 读版本失败、OpenCode 桌面端入口无法确认、Hermes 目录存在无入口仍为检查失败；账号页未安装判定不变

## 3. 安装来源与更新分组 〔后端｜6h｜前置 1〕

- [ ] 3.1 `classifyInstallation`：`/windowsapps/` 归 `desktop-app`，`/microsoft/winget/` 仍归 winget
- [ ] 3.2 共享协议新增分组 `channel` 与标签「由原渠道管理」；`updateProblem` 对无自动方法的桌面应用内置 CLI 返回「随 <应用名> 更新」
- [ ] 3.3 `remote()`：没有比较版本的情况发布 `channel`（应用内置 CLI 用 `APP_MANAGED`）；`manual` 只保留确认有新版本与需要修复两类
- [ ] 3.4 pnpm、bun 以 npm 发布源比较版本，有更高兼容版本进 `manual`，否则 `latest`
- [ ] 3.5 缓存加载时迁移 0.9.3 的 `manual` 旧记录
- [ ] 3.6 单元测试：identity 分类、planner、service 分组与原因、pnpm/bun 比较、旧缓存迁移

## 4. 设置页分组、播报与文案 〔前端｜4h｜前置 3〕

- [ ] 4.1 `cli-update-layout.ts`：分区顺序加入「由原渠道管理」；播报分别统计；徽标只计「可更新」
- [ ] 4.2 `cli-update-page.tsx`：`channel` 行显示本地版本与原渠道说明，展开给出说明与官方链接，无「需要更新」字样、箭头和「更新」按钮
- [ ] 4.3 `i18n-messages.ts` 中英文文案；布局与播报单元测试

## 5. 文档与规格 〔产品｜2h｜前置 4〕

- [ ] 5.1 README、`doc/feature-details.md`、`doc/design.md` 中关于手动更新分组的描述同步
- [ ] 5.2 `corepack pnpm spec validate v0.9.4-cli-update-windows-misreport-leeyl --strict` 与 `corepack pnpm spec:check`

## 6. 验收 〔测试｜4h｜前置 4〕

- [ ] 6.1 自动检查：关联单元测试、`pnpm typecheck`、`pnpm lint`（error 为 0、无新增 warning）、`pnpm format:check`、`pnpm build:preview`
- [ ] 6.2 Windows 实机：OpenCode、Qoder、Qoder CN、TRAE CN 未安装时进入「未安装」；MSIX 版 Codex 进入「由原渠道管理」并显示「随 Codex 应用更新」；缓存记录与界面一致
- [ ] 6.3 macOS 回归：「更新 CLI」页分组与播报正常，npm、Homebrew、自带更新的 CLI 行为不变

## 跟进

- 随 v0.9.4 发布后，在 issue #18、#19 回复修复版本与验证结果，经用户同意后关闭
