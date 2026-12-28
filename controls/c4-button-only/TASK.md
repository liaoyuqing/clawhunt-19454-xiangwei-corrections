# 任务说明 · 巷尾更正台（Next.js 全栈缺陷修复）

## 背景

「巷尾晚报」是一份完全虚构的晚报。编辑部用「巷尾更正台」维护已刊报道的更正与撤回：值班编辑在 `/desk` 写草稿、补充来源、发布更正、修订已刊稿或撤回；读者在 `/corrections` 查看公开更正。

编发台上线后的试运行中，值班编辑、校读与读者报告了四组故障（见 `REPORTS/01`–`04`）。工程可以构建和启动，但行为不符合本文件下方的公开契约。请修复缺陷，保留既有功能，不改变公开契约。

本工程全部内容为原创虚构与合成数据；不得引入真实数据、真实凭据或外部服务。

## 运行环境与命令

- Node.js 22.x（使用内置 `node:sqlite`，不需要安装数据库服务）。
- pnpm 10 及以上；依赖版本与 `pnpm-lock.yaml` 已固定。
- 不需要云服务、真实账号或外网数据；种子数据在 `data/seed.json`。
- `data/seed.json` 与 `data/schema.sql` 是验收夹具：请保持 6 条种子记录及其 slug/标题/正文/状态/修订号与表结构不变。
- verifier 运行时会固定 `DATABASE_PATH`、`DESK_PASSCODE`、`DESK_SESSION_SECRET`；本地手动运行可用默认值。

```
pnpm install --frozen-lockfile
pnpm db:reset          # 删除并重建 data/corrections.db，写入 seed.json
pnpm build
pnpm start             # 生产模式启动；默认 3000 端口，可用 pnpm start -- -p <端口> 指定
pnpm test:repro        # 生产模式黑盒复现测试：初始工程应有失败项，修复后应全部通过
pnpm typecheck
```

**离线自测（不依赖 npm 网络、不运行 next build、不启动 HTTP 服务，只需要 Node 22）：**

```
node scripts/offline-selftest.mjs      # 在任一工程目录内运行
# 在仓库根运行：node scripts/offline-selftest.mjs --root <workspace|reference|variants/alt|controls/...>
```

- 存储层核心逻辑在 `src/lib/core.mjs`（零第三方依赖的 ES 模块，只接收 `node:sqlite` 的数据库实例；Next.js Server Actions 与公开页数据层都调用它）。
- 离线自测用临时 SQLite 数据库与 `data/seed.json` 验证：公开可见性（列表/详情只含 published）、发布（来源校验、补填来源、重复提交幂等、单条事件）、修订、撤回、新建/保存草稿回归；初始工程应有失败项，修复后应全部通过。
- 离线自测不覆盖 Next 数据缓存失效、页面/HTTP 交互与会话隔离，这些仍需生产模式的 `pnpm test:repro` 或 verifier（需安装依赖并构建）。

首次请求数据库为空时会自动写入种子数据。`DATABASE_PATH` 可覆盖默认数据库路径 `data/corrections.db`。
Next 数据缓存会落盘在 `.next/cache` 并跨 `next start` 重启保留；`pnpm test:repro` 每次启动服务前会清除它，保证 `db:reset` 后重复运行可复现。手工验证时若重置了数据库又重启了服务，也应清除 `.next/cache` 或重新构建。

本地值班口令默认是 `xiangwei-desk-demo`（见 `.env.example`，可用 `DESK_PASSCODE` 覆盖）；会话密钥同样只用于本地合成会话。它们不是任何真实系统的凭据。

## 公开契约（不可破坏）

### 页面与接口

| 路由 | 会话 | 说明 |
| --- | --- | --- |
| `GET /corrections` | 匿名 | 公开更正列表；容器 `data-testid="correction-list"`，每条含指向 `/corrections/<slug>` 的链接与标题 |
| `GET /corrections/<slug>` | 匿名 | 公开更正详情；`<h1>` 为标题，正文在 `data-testid="correction-body"`，刊出状态在 `data-testid="publish-state"`（以「已刊出」开头），来源在 `data-testid="correction-source"`；非公开或不存在时返回 404 |
| `GET /desk/login` | 匿名 | 登录页；表单 `data-testid="login-form"`，字段 `name="passcode"`，`POST /api/desk/session` |
| `POST /api/desk/session` | 匿名 | 表单字段 `passcode`；正确则 303 到 `/desk` 并设置 HttpOnly 会话 cookie `desk_session`；错误则 303 到 `/desk/login?error=1` 且不设 cookie |
| `GET /desk` | 编辑 | 编发台列表 `data-testid="desk-list"`；发布成功后经 `?published=<slug>` 显示 `data-testid="publish-confirmation"`，撤回成功后经 `?retracted=<slug>` 显示 `data-testid="retract-confirmation"` |
| `GET /desk/new` | 编辑 | 新建草稿表单 `data-testid="create-form"`，字段 `slug`（可选）、`title`、`body`、`sourceNote` |
| `GET /desk/<id>/edit` | 编辑 | 草稿：`data-testid="edit-form"`（字段 `title`、`body`、`sourceNote` 与隐藏字段 `correctionId`、`expectedRevision`）与 `data-testid="publish-form"`（隐藏字段 `correctionId`、`expectedRevision`，可见字段 `sourceNote`）；已刊出：`data-testid="revise-form"` 与 `data-testid="retract-form"`（隐藏字段同上）；错误信息使用 `role="alert"` |
| `GET /desk/preview/<id>` | 编辑 | 任意状态的编辑预览；`data-testid="preview-banner"` 与 `data-testid="preview-body"` |
| `GET /api/health` | 匿名 | 返回 200 JSON，含 `ok: true` |

未登录访问 `/desk`、`/desk/*` 时 303/307 跳转到 `/desk/login`，不得输出编辑内容。

### 行为要求

1. **公开发布范围**：匿名可见的列表、详情、页面元数据与 RSC 响应中，只能出现 `status = published` 的更正；`draft` 与 `retracted` 一律 404（列表不得出现其标题、正文、slug）。编辑预览只经会话保护的 `/desk/preview/<id>` 提供。
2. **发布草稿**：来源备注（发布表单里的 `sourceNote` 或草稿已存值）非空且合法时，数据库事务提交 `status = published`、`published_at`，并恰好写入一条 `publication_events`（`kind = 'published'`，`revision` 为本次修订号）。响应必须是 303 重定向到 `/desk?published=<slug>`，不得把成功再报告为失败。若草稿校验不通过（如来源备注为空），不得修改数据库、不得写事件，页面需以 `role="alert"` 给出中文错误说明（需点明来源备注缺失或来源为必填）。
3. **重复发布**：同一修订被并发或重复提交发布时，`publication_events` 中 `kind = 'published'` 只能有一条，`revision` 不得被多加；落后请求得到「已发布」提示（页面含 `ALREADY_PUBLISHED`）或幂等成功（同样 303 到确认页）均可，不得 5xx，不得产生第二条事件。发布提交按钮必须位于 `data-testid="publish-form"` 之内并带 `data-testid="publish-submit"`，提交期间禁用并显示进行中文案（`useFormStatus` 需在表单内才能生效）。
4. **修订已刊稿**：`revise-form` 提交后重定向到 `/desk/<id>/edit?saved=revision`；`revision` 加 1，写入新的 `correction_revisions` 快照与一条 `kind = 'revised'` 的 `publication_events`（`revision` 为新修订号）；公开列表与详情的下一请求立刻显示新标题、新正文与新修订号。
5. **撤回**：`retract-form` 提交后重定向到 `/desk?retracted=<slug>`；`status = retracted`、写入 `retracted_at` 与恰好一条 `kind = 'retracted'` 事件；公开列表与详情的下一请求立刻不再可见（404 / 列表无此项）。
6. **真实生产缓存**：以上第 2、4、5 条中的「下一请求立刻可见」必须成立在 `next build && next start` 的生产模式下，不得依赖重启、重建或开发模式；数据层可以继续使用带 tag 的数据缓存或等价机制。
7. **回归**：新建草稿（成功 303 到 `/desk/<id>/edit`；未提供 slug 时自动生成合法 slug；slug 重名时拒绝并提示）、保存草稿（成功 303 回到 `/desk/<id>/edit`，`revision` 加 1，写修订快照，仍为草稿，公开不可见）、编辑台列表、登录/退出（`POST /api/desk/logout` 清除 `desk_session` cookie）、任意状态草稿经 `/desk/preview/<id>` 预览保持工作；公共页面与接口不得引入鉴权回归。

## 需要修复的故障（来自 REPORTS）

- `REPORTS/01-editor.md`：发布后界面报「发布失败」，实际公开页已有稿；来源备注为空的草稿也被发布出去。
- `REPORTS/02-proofreader.md`：未刊草稿的链接和列表项被匿名读者看到；撤稿后旧链接仍能打开。
- `REPORTS/03-reader.md`：发布、修订或撤回后，读者端长时间显示旧版本，与编辑台不一致。
- `REPORTS/04-duty-log.md`：慢网连点发布或双标签页同时提交，出现两条发布事件且修订被重复更新；发布按钮没有提交中状态。

## 验收与评分

- 题目包根目录的 `verifier/` 是独立黑盒 verifier：`node verifier/run.mjs --root <本工程目录>`。它复制工程到临时目录、安装锁定依赖、执行 `next build`、以生产模式启动、用 HTTP/表单/数据库断言逐场景检查。评分项与权重见 `verifier/rubric.json`。
- 工程内 `pnpm test:repro` 是给解题者自查的复现测试，覆盖同样的可观察行为，但不是评分器。
- verifier 不绑定私有类名、文件拆分或缓存实现方式，只依赖本文件的公开契约。

## 范围外

真实报社 CMS/SSO、原生客户端、云部署运维、第三方付费素材、账号体系与权限管理不在范围内。