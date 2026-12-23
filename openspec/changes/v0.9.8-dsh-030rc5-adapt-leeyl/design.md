# Design

## 依赖

`@deepseek-ai/dsh*` 精确锁定 0.3.0-rc.5。rc.3 起宿主包要求 Cordis 4.2.1、cordis-plugin-group/include/loader 1.2.1、cordis-plugin-timer 1.3.1、schemastery 3.20.1、cosmokit 1.10.1，开发依赖随之升级，不用 `overrides` 压制 peer 冲突。这七个包在新旧版本间只有 `package.json` 变化。插件自身的 Cordis peer 仍为 `~4.2.0`，已包含 4.2.1，没有新增用户侧约束。

## 随包四包

上游四包从 rc.2 到 rc.5 只有版本号变化，沿用 rc.2 的源码补丁（SHA-256 相同），在官方 tag `dsh-v0.3.0-rc.5` 上重建。旧目标目录保留。

## 宿主限制

rc.3 起内置 Chat 预设只允许 `web_search` 与 `web_fetch`，`cliworker_*` 工具不会出现。这是宿主的产品决定，插件不绕过；标准模式不受影响。

## agy 1.6.3

升级不迁移凭据。Mac 的统一登录由 Antigravity 桌面应用写入，Windows 仍为旧登录位置；两种位置由 `v0.9.8-issue-fixes-leeyl` 的读取规则覆盖，不需要额外代码。
