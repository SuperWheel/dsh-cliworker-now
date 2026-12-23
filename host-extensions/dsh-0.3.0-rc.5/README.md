# DSH 0.3.0-rc.5 四包构建

在插件根目录的 `.cache` 下准备独立的官方源码检出，保留标签 `dsh-v0.3.0-rc.5` 并固定到 `42235f1263a2e7bd2e07617d27f498dcbb77a261`。使用 Node 24.22.3 或同主版本更新版、上游锁定的 pnpm 11.28.5 及构建工具。独立 npm 基线固定 Cordis 4.2.1 和 Schemastery 3.20.1，最短发布期限例外仅限四个 0.3.0-rc.5 界面包。

```sh
T=host-extensions/dsh-0.3.0-rc.5
S=.cache/dsh-host-source-030rc5
B=.cache/dsh-host-build-deps-030rc5
(cd "$S" && CI=true corepack pnpm install --frozen-lockfile)
git -C "$S" apply --index "$PWD/$T/source.patch"
mkdir -p "$B"
cp "$T"/build-dependencies/* "$B/"
(cd "$B" && corepack pnpm install --frozen-lockfile --ignore-scripts)
node scripts/build-host-extension.mjs --target 0.3.0-rc.5 --prepare-links
node "$T/check-client-types.mjs"
(cd "$S" && corepack pnpm run build:check)
(cd "$S" && corepack pnpm exec tsdown --config-loader native --env.DSH_BUILD_FACE host)
node scripts/build-host-extension.mjs --target 0.3.0-rc.5
node scripts/build-host-extension.mjs --target 0.3.0-rc.5 --verify
```

0.3.0 分支沿用官方 `DSH_BUILD_FACE=client`，从类型检查生成的 `lib/types/client/index.js` 构建。更换源码或补丁后重新执行类型检查和 Host 构建。运行包继承同版本官方 npm 包的 Host、类型声明、许可和资源。扩展接口由源码检查覆盖。

锁文件或依赖基线变化时运行 `node "$T/generate-dependency-links.mjs"` 并核对差异。审核构建结果后执行以下命令，整体更新 runtime-host 及其清单。

```sh
node scripts/vendor-host-extensions.mjs --from artifacts/dsh-host-extension-030rc5-data
node scripts/vendor-host-extensions.mjs
```

原语检查使用 `node scripts/check-browser-primitives.mjs --primitives <ui-primitives 的 lib/client.js>` 读取目标版本的动态注册。历史静态前端使用 `--frontend <frontend-dist>`。
