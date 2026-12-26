# Proposal

## Why

2026-12-26 在 Mac Desktop 实测时，Codex 派遣和设置页多次报「Codex 当前账号暂无可确认模型，请刷新」，刷新或重试后恢复。账号与订阅正常，直接运行 Codex 能列出模型。

用插件自身代码核对真实账号 20 次，复现 1 次。原因：

- 核对依次请求模型列表和用量，共用 8 秒，平时就要 3～5.5 秒。复现的那次，模型列表 2 秒返回响应头，正文卡住直到超时。
- 经系统代理时没有声明接受压缩，模型列表每次传 900 KB，压缩后为 192 KB。
- 首次请求可占满全部预算，卡住后没有时间重试；用量请求从不重试。
- `codex-models.ts` 忽略「暂时失败」的原因，按没有模型报错。

## What Changes

- 经系统代理的账号目录请求接受 gzip 并解压。
- Codex 的模型列表与用量同时请求，各可重试一次。
- Codex CLI 核对的总预算改为 10 秒，单次请求最多 5 秒，卡住后留有重试时间。
- 仍无法确认且属于暂时性失败时，提示「Codex 暂时无法确认当前账号的模型目录（服务商超时或繁忙），请稍后重试」。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `cli-model-discovery`：新增 Codex 账号核对的时限、重试与提示。

## Impact

`src/host/account-models.mjs`、`host-fetch.mjs`、`codex-models.ts`、`catalog-notice.ts` 及测试。Pi / OMP 使用 Codex 登录时走同一核对，总预算仍为 8 秒、重试上限 2 秒。

不变：未确认就不启动任务，不使用旧目录，不更换账号；额度耗尽与认证被拒的提示不变。

范围外：Antigravity 首次派遣偶发超时。
