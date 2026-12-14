# Proposal

## Why

下载测试用 `vi.waitFor` 等磁盘写入，每轮轮询额外推进假时钟。Pi/OMP 夹具未等待 `extendedLaunch.cleanup()`，删除状态树时可能与权限收紧并发。Host 已等待清理，但 `sealPrivateTree` 会因已消失的条目中断，遗漏后续条目。

## What Changes

- 用写入进度驱动下载测试，保留两小时上限和单次请求。
- Pi/OMP 测试等待清理。Host 遍历时跳过已消失的路径，保留其他错误和链接检查。

## Capabilities

### Modified Capabilities

- `host-lifecycle-durability` 规定 Worker 退出后收紧权限时如何处理并发删除。

## Impact

仅涉及 Host 私有目录清理和模拟测试。下载器、Client、协议、安装流程和版本不变。
