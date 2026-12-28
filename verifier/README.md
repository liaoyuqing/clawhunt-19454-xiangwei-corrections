# 巷尾更正台 · 独立 verifier

本目录是《巷尾更正台》题包（ClawHunt 19454）的独立黑盒验收器。它只依据 `workspace/TASK.md` 的公开契约（路由、`data-testid`、表单字段、状态机与 `publication_events` 语义）工作，不读取源码实现细节，不绑定私有类名、文件拆分或缓存实现方式。

## 运行

需要 Node.js 22.x（内置 `node:sqlite`）与 pnpm 10+。

```
# 对任一工程目录（如 reference、variants/alt、controls/* 或解题者提交）执行
node verifier/run.mjs --root <工程目录>

# 如已有共享的 node_modules（同一锁文件）可复用，跳过安装
node verifier/run.mjs --root reference --deps-dir workspace/node_modules

# 保存机器可读报告
node verifier/run.mjs --root reference --json evidence/verifier-reference.json

# 一次跑完反规避矩阵（workspace / reference / variants/alt / controls/c1..c4）
node verifier/run-matrix.mjs --deps-dir workspace/node_modules --out-dir evidence/matrix
```

选项：`--root`（必填）、`--deps-dir`（现成的 `node_modules` 目录，Windows 下以 junction 复用）、`--json`（报告路径）、`--port`（固定端口，默认自动选空闲端口）、`--passcode`（默认合成口令 `xiangwei-desk-demo`）、`--keep-temp`（保留临时工程目录便于排查）、`--help`。
矩阵脚本选项：`--deps-dir`、`--out-dir`（默认 `evidence/matrix`）、`--only <子串>`。

## 它做什么

1. 把 `--root` 复制到系统临时目录（跳过 `node_modules`、`.next`、数据库与日志）；
2. 没有 `--deps-dir` 时执行 `pnpm install --frozen-lockfile --prefer-offline`；
3. `pnpm run build`（Next.js 生产构建，类型检查随构建进行）；
4. `pnpm run db:reset` 重建并写入合成种子；
5. `pnpm run start` 以**生产模式**启动（端口经 `PORT` 环境变量传入），轮询 `/api/health` 就绪；
6. 用 HTTP 客户端模拟浏览器：GET 页面、解析并提交渐进增强表单（含 Server Action 隐藏字段 `$ACTION_*`/`$ACTION_ID_*`）、维护签名会话 cookie；
7. 用 Node 内置 `node:sqlite` 只读查询最终数据库状态（状态、修订号、事件数、修订快照数）；
8. 按 `rubric.json` 计分并输出结论；全部场景通过才退出 0。

## 离线自测（补充，不参与 rubric；不依赖 npm 网络/构建/HTTP 服务）

题包另有零依赖的离线自测（只用 Node 22 内置模块 `node:sqlite` / `node:fs` / `node:path` / `node:os` / `node:url`），直接加载被验收工程的 `src/lib/core.mjs`——也就是 Next.js Server Actions 与公开页数据层调用的同一份存储层核心——在临时 SQLite 数据库上断言存储层行为：

```text
node <工程目录>/scripts/offline-selftest.mjs             # 在工程目录内运行
node scripts/offline-selftest.mjs --root workspace       # 从仓库根对指定工程运行
node scripts/offline-matrix.mjs                          # 7 个工程的离线矩阵，日志在 evidence/offline/
```

覆盖：公开可见性（列表/详情只含 published）、发布（来源校验、补填来源、重复提交幂等、单条事件、失败完整回滚）、修订已刊稿、撤回、新建/保存草稿回归。**不覆盖** Next 数据缓存失效、页面/HTTP 交互、会话隔离——这些仍由本 verifier 的 V1–V9（生产模式）负责，离线自测不能替代 rubric。

离线矩阵期望与实际（`evidence/offline/summary.json`）：workspace exit=1（15 项检查失败）、controls/c3 exit=1（7 项）、controls/c4 exit=1（1 项）必须失败；reference、variants/alt、controls/c1、controls/c2 的存储层 exit=0 通过（c1/c2 的缺陷只在 Next 缓存/redirect 层，由 V3/V4/V6/V7 抓出）。

## 场景 × 评分项

| 场景 | 覆盖内容 | 评分项 |
| --- | --- | --- |
| V1-build-and-boot | 生产构建退出 0、健康检查、种子 6 条 | R1 |
| V2-anonymous-visibility | 匿名列表/详情/元数据/RSC 不泄漏草稿与撤稿；已刊稿可见 | R2 |
| V3-publish-flow | 按钮在表单内；发布 303 确认；公开下一请求生效；重复提交幂等/ALREADY_PUBLISHED 且不新增事件 | R3 |
| V4-double-submit | 两个并发发布 POST：恰好一条 published 事件、修订号不变、无 5xx | R4 |
| V5-validation-rollback | 来源备注为空：role=alert、库仍草稿、revision/updated_at/快照/事件全部不变；补填来源后发布成功 | R5 |
| V6-retract-flow | 撤回 303、确认页提示、retracted_at、一条事件、公开下一请求 404、列表移除 | R6 |
| V7-revise-flow | 修订 303 回编辑页、revision=3、revised 事件、快照 3 条、公开下一请求更新（h1/状态/正文/来源断言） | R7 |
| V8-session-and-preview | 匿名 /desk、/desk/new、/desk/<id>/edit、预览均跳登录；伪造 cookie；匿名提交被拦截；错误口令不发 cookie；登录后预览草稿/已撤稿；退出清 cookie | R8 |
| V9-regression-create-save | 新建草稿（显式/自动 slug、重名拦截）、保存草稿（revision=2、快照 2 条）仍为草稿且公开不可见 | R9 |

权重与 `passThreshold` 见 `rubric.json`：R1 10、R2 15、R3 15、R4 15、R5 10、R6 10、R7 10、R8 8、R9 7，合计 100，全部 mustPass；任何场景失败则整体不通过。

## 兼容性约定（避免过拟合参考解）

- 发布/修订/撤回成功必须是 303 且跳转到 TASK 约定的确认地址；校验失败可以是 200 页面回显 `role="alert"`，也可以是 303 回到编辑页后回显（verifier 会跟随）。
- 重复/并发发布的落后请求接受契约允许的所有非 5xx 形态：幂等 303 到确认页；或 303/302/307 跳转后的落地页含 `ALREADY_PUBLISHED`；或 200/422 等非 5xx 页面直接含 `ALREADY_PUBLISHED`。至少一个请求必须到达确认页，且事件数恒为 1。
- 对 RSC 请求的 notFound，Next 可能返回 404 或 200 的 RSC 错误载荷；verifier 以「响应体不含草稿正文与标题」为泄漏判据，不强制状态码。
- 公开缓存可用按 slug 的 tag、共享 tag 或等价失效机制；verifier 只观察下一次请求的结果。
- 新建/保存草稿的重定向只要求 303 回到 `/desk/<id>/edit`（不强制 `saved=` 查询标记）；重名 slug 只要求被拒绝并提示且不新增记录。
- 来源校验失败文案只要求含 `role="alert"` 且出现“来源”或“必填”之一，不绑定完整文案。
- verifier 启动服务前固定 `DATABASE_PATH`、`DESK_PASSCODE`、`DESK_SESSION_SECRET` 与实例号 `XIANGWEI_RUN_ID`（`/api/health` 回显 runId，只有自己启动的实例才算就绪），避免宿主环境或多实例串台。
- 数据库断言只涉及 TASK 公开的表/字段语义（`corrections` 的 `status/revision/published_at/retracted_at`、`publication_events`、`correction_revisions`）。
- 种子 slug/标题/正文是 TASK 声明的验收夹具（TASK 已注明保持 `data/seed.json` 不变）。

## 已知局限（如实披露）

- 未驱动真实浏览器：交互层以「按钮位于 `publish-form` 内且为提交按钮 + 并发表单提交的服务端约束」验证，未断言按钮的实时禁用样式、“正在发布”中文文案或 `useFormStatus` 运行时行为；服务端单事件保证已覆盖。这是相对 REPORT 04 后半要求的已知缺口，已在正文与 REVIEW 中披露。
- 并发用两个同时在途的表单 POST 模拟，不构成多进程/极窄竞态窗口的压测；初始缺陷工程的漏检结果已由矩阵实跑证明。
- 公开列表不要求显示修订号（TASK 只要求详情显示），因此修订号断言在详情与数据库。
- 不设毫秒级性能阈值；缓存行为以生产模式下的下一请求结果判定。
- 只验证 TASK 契约内的行为，不评价代码风格或额外功能。
- 独立复核见 `INDEPENDENT_REVIEW.md`：由独立上下文子代理依据 TASK 与 verifier 完成静态复核，不是人类工程师签核，也未实跑。

## 期望矩阵

见 `EXPECTED_MATRIX.md`；实跑结果与 JSON 在 `evidence/matrix/`。