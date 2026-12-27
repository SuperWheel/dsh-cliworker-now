# DSH 0.4.0-rc.1 四包构建

在独立构建副本的 `.cache` 下准备干净的官方源码检出，保留标签 `dsh-v0.4.0-rc.1` 并固定到 `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`。使用 Node 24.22.3 或同主版本更新版、上游锁定的 pnpm 11.28.5 和构建工具，设置 `umask 022`。独立 npm 基线固定 Cordis 4.3.0 与 Schemastery 3.21.0。发布期限例外仅覆盖四个精确版本的界面包、这两个依赖和 Cosmokit 1.11.0。

```sh
T=host-extensions/dsh-0.4.0-rc.1
S=.cache/dsh-host-source-040rc1
B=.cache/dsh-host-build-deps-040rc1
(cd "$S" && CI=true corepack pnpm install --frozen-lockfile)
git -C "$S" apply --index "$PWD/$T/source.patch"
mkdir -p "$B"
cp "$T"/build-dependencies/* "$B/"
(cd "$B" && corepack pnpm install --frozen-lockfile --ignore-scripts)
node scripts/build-host-extension.mjs --target 0.4.0-rc.1 --prepare-links
node "$T/check-client-types.mjs"
(cd "$S" && corepack pnpm run build:check)
(cd "$S" && corepack pnpm exec tsdown --config-loader native --env.DSH_BUILD_FACE host)
node scripts/build-host-extension.mjs --target 0.4.0-rc.1
node scripts/build-host-extension.mjs --target 0.4.0-rc.1 --verify
```

沿用官方 `DSH_BUILD_FACE=client` 预设，从类型检查生成的 `lib/types/client/index.js` 构建。源码检出在其他目录时，给构建脚本传 `--source "$S"`，给类型检查脚本传位置参数 `"$S"`。更换源码或补丁后重新执行类型检查和 Host 构建。运行包从同版本官方 npm 包继承 Host、类型声明、许可、语言文件和资源，扩展接口由源码检查覆盖。

会话活动统计保留官方 `sessionStats` 投影，只有显式标记遥测未就绪或不可用的 Worker 才显示未知占位。命令入口沿用官方独立服务 `dsh-client-input-trigger`。回归时在原版和补丁版源码根目录分别执行以下命令，比较测试文件、用例名、重复次数和状态。

```sh
./node_modules/.bin/vitest run packages/client/ui-{session,conversation,subagent,chat}/
```

上游锁文件或依赖基线变化时运行 `node "$T/generate-dependency-links.mjs" "$S"` 并核对差异。审核构建结果后执行以下命令，整体更新 runtime-host 及其清单。

```sh
node scripts/vendor-host-extensions.mjs --from artifacts/dsh-host-extension-040rc1-data
node scripts/vendor-host-extensions.mjs
```

原语检查使用 `node scripts/check-browser-primitives.mjs --primitives <ui-primitives 的 lib/client.js>` 读取目标版本的动态注册。
