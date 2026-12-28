# 巷尾更正台（初始工程）

Next.js 15 App Router + React 19 + TypeScript + Node 内置 SQLite（`node:sqlite`）的虚构更正编发台，作为一道「全栈缺陷修复」题目的初始 workspace。

> 全部报道、机构、人物与数据均为原创虚构与合成内容。

## 快速开始

```
pnpm install --frozen-lockfile
pnpm db:reset
pnpm build
pnpm start -- -p 4310
pnpm test:repro
node scripts/offline-selftest.mjs   # 离线自测：仅 Node 22 内置模块，无需 npm 网络/构建/HTTP 服务
```

- 公开栏：`/corrections`、`/corrections/<slug>`
- 编发台：`/desk`（演示口令 `xiangwei-desk-demo`，本地合成会话）
- 健康检查：`/api/health`

## 目录

- `src/app/` 页面与路由：公开栏、编发台、预览、会话与健康接口。
- `src/actions/corrections.ts` Server Actions：新建草稿、保存草稿、发布、修订、撤回。
- `src/lib/` 数据层、会话、校验、公开缓存与种子数据读取。
- `data/schema.sql`、`data/seed.json`：SQLite 结构与合成种子。
- `scripts/db-reset.mjs`：重建数据库。
- `tests/repro.mjs`：生产模式黑盒复现测试（需依赖与构建）。
- `src/lib/core.mjs`：零第三方依赖的存储层核心（公开查询、发布/修订/撤回、新建/保存草稿），Server Actions 与离线自测共用。
- `scripts/offline-selftest.mjs`：离线自测（Node 22 内置模块直接加载 `core.mjs` 与 `node:sqlite`，不访问 npm 网络、不构建、不启动服务）；初始工程预期失败，参考解全部通过。
- `TASK.md`：任务说明与公开契约；`REPORTS/`：四份缺陷反馈。

## 说明

- 数据库文件 `data/corrections.db` 不随仓库提交，`db:reset` 或首次请求会自动生成并写入种子。
- Next 的数据缓存落盘在 `.next/cache`、跨重启保留；`pnpm test:repro` 启动前会清除它，因此重复运行结果稳定。手工 `db:reset` 后重启服务时请同样清除 `.next/cache`。
- Node 22 的 `node:sqlite` 仍带实验性提示（stderr 的 ExperimentalWarning），不影响功能。
- 本目录是初始（带缺陷）版本；修复参考见同级 `reference/`。