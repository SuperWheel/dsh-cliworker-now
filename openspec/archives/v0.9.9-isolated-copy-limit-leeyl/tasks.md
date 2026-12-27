# Tasks

## 1. 副本创建与合并 〔后端｜4h〕

- [x] 1.1 `unlimited` 上限、磁盘空间核对与写满处理。
- [x] 1.2 复制期间的变化改为增量补齐，哈希与基线后置，复制与哈希并发。
- [x] 1.3 大文件复制与哈希可中断；合并扫描上限按清单放宽，超大文件流式写回并核对哈希。
  - v0.9.8 实测：合并 2.2 GiB 的新文件报 `File size … is greater than 2 GiB`；修复后写回一致。
- [x] 1.4 对应自动化用例。
  - `tests/isolated-workspace.test.ts`。暂存校验、写回不中断、目录移走又移回三条在修复前代码上失败，修复后通过。

## 2. 设置与界面 〔前端｜2h〕

- [x] 2.1 `unlimitedIsolatedCopies` 的保存、校验与两处建副本调用。
- [x] 2.2 「不限制副本大小」开关、中英文词条与错误翻译。
- [x] 2.3 对应自动化用例。
  - `tests/general-settings.test.ts`、`settings-dialog.test.tsx`、`client-i18n.test.tsx`、`isolated-runtime.test.ts`。

## 3. 验证 〔测试｜3h｜前置 1,2〕

- [x] 3.1 独立复核、typecheck、lint、格式、关联回归与 `build:preview`。
  - Codex 6.3 astra high 两轮独立复核各提 8 条。第一轮全部修复；第二轮修复 7 条，余下 1 条（目录移走换回后又改写时间戳）与普通原子保存无法区分，按 design.md 记为已知限制。第二轮修复后未再做独立复核。
  - 最终代码：关联回归 8 个文件 454 项通过；typecheck、`build:preview`、`pnpm spec:check` 37 项通过；lint 0 error、332 warning（与 main 相同）。`format:check` 仍列出改动前就未格式化的存量文件，未整文件重排。未跑全量 vitest，留待发布验收。
- [x] 3.2 大于 1 GiB、多于 20,000 个文件的合成项目实测创建、合并与停止。
  - 脚本与说明：`cliworker-now-test/test/2026-12-26-isolated-copy-limit/`（`accept.mjs`、`deep.mjs`、`bundle.sh`、`images.sh`）。数据全部为合成，直接调用打包后的 Host 模块，未经 CLI。
  - 1.2 GB、21,000 个文件，复制期间主目录写入 4 次：APFS 13.3 秒、HFS+（无写时复制）19.0 秒建成；大文件哈希一致，修改、新增、删除均正确写回。默认上限下同一项目仍被拒绝。
  - 复制 1.5 GB 文件时停止：39 毫秒内结束，无残留。400 MB 磁盘：按空间不足拒绝，无残留。
  - 19,000 个深层小文件：v0.9.8 为 7.9 秒，本次 4.7 秒（同机先后运行）。
- [x] 3.3 设置页实际渲染核对。
  - DSH 0.3.0-rc.5 隔离 Web 加预览包：新开关在「同目录写任务并行」之后，后者关闭时禁用；两者打开后 `general-settings.json` 为两个 `true`。
- [x] 3.4 Windows 实机核对普通复制与空间不足。
  - Windows 测试机 NTFS、Node 24.24.0，同一脚本：1.2 GB、21,000 个文件 88.4 秒建成并正确合并；停止 64 毫秒；60 GiB 稀疏文件按空间不足拒绝；2.2 GiB 文件合并一致。只验证 Host 模块，未装入 Windows Desktop。
- [x] 3.5 Mac Desktop 中两个真实 CLI 在大项目里同时写入并由主 Agent 合并。
  - 合并 `78b03d6d` 的正式构建，DSH 0.3.0-rc.5，工作区「CLI Worker Demo」加 1.2 GB、21,000 个合成文件，2026-12-26。
  - 开关关闭：豆包 CLI 运行时，TRAE CN 显示「项目文件总大小超过隔离副本上限（1024 MiB）；已改为排队」，豆包结束后才启动；TRAE CN 随后因「当前套餐不支持 CLI」失败，与本变更无关。
  - 开关打开：豆包 CLI 在主目录运行约 5 分钟期间，CodeBuddy 约 7 秒内建成副本并同时运行、先完成。主 Agent 合并返回 `merged`，写回 2 个、删除 1 个。磁盘核对：`shared.txt` 两边改动都在，24 行日志完整，1.2 GB 文件哈希未变，工作区其余 61 个文件未变，副本已删除。
  - Codex 与 Antigravity 在同一构建各完成一次写任务，但 Codex 首次启动报「当前账号暂无可确认模型」，重试成功，两者未重叠，不计入并行证据。该报错来自未改动的 `codex-models.ts`，本次出现多次，待另行排查。
  - 未在 Windows Desktop 上做真实 CLI 并行。测试后已恢复原设置（开关关闭）并删除合成数据。

## 4. 收尾 〔后端｜1h｜前置 3〕

- [x] 4.1 同步 README、设计文档、使用说明与设置页规范。
- [x] 4.2 发布时确定版本号，去掉文档中的「未发布」。
  - 用户定为 0.9.9；README 中英文与使用说明的「未发布」标记已在 `dd385b4c` 去掉。
