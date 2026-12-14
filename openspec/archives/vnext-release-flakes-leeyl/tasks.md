# Tasks

## 1. 复现并修复发布回归 〔后端｜2h〕

- [x] 1.1 在基线复现并确认计时及清理顺序。
  - 工作树 `test/worktrees/2026-12-14-release-flakes`，基线 `12c900d6`，Node 24.24.0。日志与外部时序探针位于 `/Users/leeyl/AI-Project/DeepSeekHarness/cliworker-now-test/test/2026-12-14-release-flakes/`。
  - 两文件一次、并行定向 16 轮均通过。延后真实写入和请求目录删除回调后，两问题各 4/4 轮复现。第 1798 字节后流在 7200000 ms 取消，末次写入距取消 2920–3135 ms。单独用已开始的夹具删除在目录枚举后移除 catalog，Pi 4/4 轮发生未处理拒绝。见 before-1、before-target、before-delay、before-catalog 日志。
  - 基线全量一次，两项均通过。另有 Hermes 模拟用例失败，因当时把 Command Line Tools 放在原 PATH 之前，使 Python 3.9.6 解析带 Z 的 ISO 时间失败。还原原 PATH，仅前置指定 Node 和 pnpm 后，Python 3.12.13 可解析，单项通过。见 before-full.log、toolchain.log 和 path-check.log。
- [x] 1.2 按实际写入推进测试时钟，验证超时边界。
  - 只改下载测试。用流初始化和写入后的进度事件等待真实 I/O。每 4 秒写入一个字节，逐次核对共 1799 字节。7199999 ms 尚未取消，7200000 ms 触发 DOWNLOAD_TIMEOUT，全程一次请求。见 final-delay-1.log。
- [x] 1.3 等待夹具清理，验证目录消失后仍收紧同级文件权限。
  - Pi/OMP 用例等待清理后再拆除夹具。Host 原有分支准备和运行收尾都等待并处理异常。逐项跳过 ENOENT，保留硬链接和替换保护。根目录消失、检查和打开之间文件消失两个新增用例在原实现均失败，修改后通过。见 before-seal.log、final-delay-1.log。
- [x] 1.4 压测、全量 Vitest 与静态检查。
  - 最终代码 `428fd282`。对三个文件中的 7 项相关用例，带两种外部时序探针独立运行 30 轮，210 项通过。全量 `pnpm exec vitest run` 连续三轮各 378 文件通过、4 跳过，9380 项通过、17 跳过，0 失败、0 未处理错误。见 final-delay-\*.log、full-3.log 至 full-5.log 和 results.log。早期两轮全量通过，因测试随后改用 ES2023 兼容的 Promise 写法，单独保留。
  - 新工作树初次类型检查缺少生成的 Remote 声明。`pnpm build:preview` 通过，在工作树运行 `node scripts/build.mjs --host-only` 后 `pnpm typecheck` 通过。`pnpm lint` 0 错误，332 条警告与基线一致。`pnpm format:check` 通过，原有排版差异独立提交，见 format-equivalence.log。
  - 提示项 `pnpm typecheck:tests` 报 980 项错误。独立用 TypeScript 编译器 API 对比基线与最终版，含声明诊断各 983 项，忽略行列号后完全一致。见 tests-types-comparison.log。

## 跟进

- 本次为 macOS 模拟测试，未验证真实账号、模型、Desktop 或 Windows。没有分别切换 Node 和 SDK 比较发生率。
