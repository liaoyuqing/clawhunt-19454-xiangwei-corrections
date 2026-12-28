# 第三方依赖与许可

本仓库**不包含**第三方依赖源码或二进制；依赖由 `pnpm-lock.yaml` 锁定，在 `pnpm install --frozen-lockfile` 时从 npm registry 获取。
下表的包名、版本与许可字段读取自本次实装环境（Node 22.22.2、pnpm 11.28.5、Windows x64）的 `node_modules` 中各包 `package.json`（由交付代理用脚本采集，采集脚本不入库）。

- 直接依赖：`next@15.5.31`（MIT）、`react@19.1.10`（MIT）、`react-dom@19.1.10`（MIT）、`typescript@5.9.3`（Apache-2.0）、`@types/node@22.20.8`（MIT）、`@types/react@19.3.4`（MIT）、`@types/react-dom@19.3.0`（MIT）。
- 平台相关可选依赖随平台变化：例如 Windows x64 安装 `@next/swc-win32-x64-msvc`、`@img/sharp-win32-x64`；其他平台会解析为对应平台包。
- 数据库使用 Node 22 内置 `node:sqlite`，没有额外原生数据库依赖。

| 包 | 版本 | 许可字段（package.json） | 仓库 |
| --- | --- | --- | --- |
| @img/colour | 1.1.0 | MIT | git+https://github.com/lovell/colour.git |
| @img/sharp-win32-x64 | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later | git+https://github.com/lovell/sharp.git |
| @next/env | 15.5.31 | MIT | https://github.com/vercel/next.js |
| @next/swc-win32-x64-msvc | 15.5.31 | MIT | https://github.com/vercel/next.js |
| @swc/helpers | 0.5.15 | Apache-2.0 | git+https://github.com/swc-project/swc.git |
| @types/node | 22.20.8 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git |
| @types/react | 19.3.4 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git |
| @types/react-dom | 19.3.0 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git |
| caniuse-lite | 1.0.30001835 | CC-BY-4.0 | browserslist/caniuse-lite |
| client-only | 0.0.1 | MIT |  |
| csstype | 3.2.4 | MIT | https://github.com/frenic/csstype |
| detect-libc | 2.1.2 | Apache-2.0 | git://github.com/lovell/detect-libc.git |
| nanoid | 3.3.20 | MIT | ai/nanoid |
| next | 15.5.31 | MIT | vercel/next.js |
| picocolors | 1.1.1 | ISC | alexeyraspopov/picocolors |
| postcss | 8.4.31 | MIT | postcss/postcss |
| react | 19.1.10 | MIT | https://github.com/react/react.git |
| react-dom | 19.1.10 | MIT | https://github.com/react/react.git |
| scheduler | 0.26.0 | MIT | https://github.com/facebook/react.git |
| semver | 7.8.6 | ISC | git+https://github.com/npm/node-semver.git |
| sharp | 0.35.6 | Apache-2.0 | git+https://github.com/lovell/sharp.git |
| source-map-js | 1.3.0 | BSD-3-Clause | 7rulnik/source-map-js |
| styled-jsx | 5.1.6 | MIT | vercel/styled-jsx |
| tslib | 2.9.1 | 0BSD | https://github.com/Microsoft/tslib.git |
| typescript | 5.9.3 | Apache-2.0 | https://github.com/microsoft/TypeScript.git |
| undici-types | 6.21.0 | MIT | git+https://github.com/nodejs/undici.git |

## 特别说明

- `@img/sharp-win32-x64` 的许可字段为 `Apache-2.0 AND LGPL-3.0-or-later`：其内含的 libvips 二进制按 LGPL-3.0-or-later 提供。本仓库未修改、未内嵌该组件，仅经 npm 依赖解析安装；如需再分发安装产物，请保留其许可文本并提供可重新链接的途径。
- `caniuse-lite` 的数据按 CC-BY-4.0 提供（构建期浏览器兼容数据）。
- 上述依赖仅用于构建/运行本题包，传递依赖的完整版本清单以 `pnpm-lock.yaml` 为准；各包的 LICENSE 文本随包附带于安装目录。
