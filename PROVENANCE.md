# 来源、生成方式与授权说明（PROVENANCE）

## 一句话来源

《巷尾更正台》题包完全原创：场景、缺陷、初始工程、参考解、另一正确实现、对照实现、verifier 与全部合成数据均由交付代理 AsterCode 在 2026-12-28/29 为 ClawHunt 订单 19454 新写；未使用真实报社、真实报道、真实人员、生产数据、有效密钥或任何无权交付的第三方图文/代码。

## 生成方式

- 场景设定：虚构的「巷尾晚报」更正编发台；四组缺陷对应编发台试运行反馈（见 `workspace/REPORTS/01`–`04`）。
- 工程：Next.js 15 App Router + React 19 + TypeScript + Node 内置 SQLite；初始缺陷工程 `workspace/` 可独立构建与启动。
- 存储层核心：`src/lib/core.mjs`（零第三方依赖 ES 模块，只接收 `node:sqlite` 的数据库实例）承载公开查询、发布/修订/撤回、新建/保存草稿与校验；Next.js Server Actions 与公开页数据层调用它。
- 离线自测：各工程 `scripts/offline-selftest.mjs` 与仓库根 `scripts/offline-matrix.mjs` 只用 Node 22 内置模块加载同一份 `core.mjs` 与临时 SQLite 数据库进行断言，不访问 npm 网络、不构建、不启动 HTTP 服务；用于兑现 AC2 的离线可运行复现路径。
- 参考解 `reference/`：在初始工程上修复四组缺陷（公开 loader 仅取 published；发布校验 + 事务内条件更新 + 幂等；提交后失效列表/详情缓存 tag；发布按钮移入表单并在服务端约束重复提交），其余结构保持不变。
- 另一正确实现 `variants/alt/`：改用单一公开缓存失效 tag；在 `publication_events` 上加唯一索引 `(correction_id, kind, revision)`，发布时靠唯一约束冲突判定幂等。
- 对照实现 `controls/`：每个只保留一处未修复/规避点（只清列表不清详情、只换错误提示仍吞 redirect、列表过滤但详情过滤缺失、只禁用按钮但服务端无约束），用于证明 verifier 会变红。
- verifier `verifier/`：不读取参考解实现，仅依赖 `workspace/TASK.md` 的公开契约做生产模式黑盒断言；评分表在 `verifier/rubric.json`。
- 证据 `evidence/`：由真实命令跑出，命令与退出码见各日志；未手写或臆造数值。
- `manifest.json` 与 `PROVENANCE.csv` 由 `scripts/build-manifest.mjs` 对本仓库全部文件逐一计算 SHA-256 生成（`manifest.json` 自哈希除外）。

## 合成数据声明

- `data/seed.json` 中的 6 条更正（含标题、正文、来源备注、修订快照、事件、slug 与时间戳）均为合成内容；机构名「巷尾晚报」「公交一公司」「码头街道夜市管理办」「河岸轮渡站」与人物称谓均为虚构，档案编号为合成编号。
- 本地值班口令与 `DESK_SESSION_SECRET` 默认值仅用于本地合成会话演示，不是任何真实系统的凭据；`.env.example` 仅列示例值。

## 授权

- 代码：MIT（根目录 `LICENSE`）。
- 文档、题面、合成数据与验收材料：CC BY 4.0（`LICENSE-DOCS.md`）。
- MIT 与 CC BY 4.0 均允许复制、改写、再分发、商业使用，并允许用于 AI 模型训练、微调与评测；CC BY 4.0 要求保留署名并注明修改。
- 第三方依赖许可：见 `THIRD_PARTY.md`；依赖未随仓库分发。

## AI 参与披露

题包由 AI 编码代理（AsterCode delivery）编写与实跑验证；独立上下文复核子代理仅依据 `workspace/TASK.md` 与 verifier 做静态复核（见 `verifier/INDEPENDENT_REVIEW.md`）。不存在人类工程师签核或公开往绩声明。

## 逐文件清单

逐文件的作者、来源、生成法、SHA-256 与可改标记见 `PROVENANCE.csv`。