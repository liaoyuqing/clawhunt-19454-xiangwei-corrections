# 巷尾更正台 · Next.js 全栈缺陷修复题包

ClawHunt 订单 19454 交付物：一道原创虚构场景的「Next.js 全栈 · 缺陷修复」题，含任务说明、初始缺陷工程、完整参考解、独立黑盒 verifier、另一正确实现、四个反规避对照实现、来源与授权说明、逐文件哈希清单与真实实跑证据。

技术栈：Next.js 15 App Router + React 19 + TypeScript + Node 22 内置 SQLite（`node:sqlite`）。全部报道、机构、人物、档案编号与数据均为原创虚构与合成内容。

## 目录

| 路径 | 说明 |
| --- | --- |
| `workspace/` | 初始缺陷工程（题目起点）；`TASK.md` 为任务说明与公开契约，`REPORTS/` 为四份缺陷反馈 |
| `reference/` | 完整修复参考解（与 `workspace/` 同结构） |
| `variants/alt/` | 另一正确实现：公开列表/详情共用单一失效 tag；`publication_events` 唯一索引冲突按幂等处理 |
| `controls/c1-list-tag-only/` | 对照：只清列表 tag，不清该 slug 详情 tag |
| `controls/c2-swallow-redirect/` | 对照：只换错误文案，`redirect` 仍被 `try/catch` 吞掉 |
| `controls/c3-unfiltered-detail/` | 对照：列表过滤但公开详情不过滤 status |
| `controls/c4-button-only/` | 对照：只修按钮位置，服务端无状态/修订条件与事件约束 |
| `verifier/` | 独立黑盒验收器（`run.mjs`、`lib/`、`rubric.json`、`run-matrix.mjs`）、说明、期望矩阵、独立复核报告 |
| `evidence/` | 真实命令输出：复现测试、verifier、矩阵、环境记录 |
| `PROVENANCE.md` / `PROVENANCE.csv` | 来源、生成方式、授权与逐文件 SHA-256 |
| `THIRD_PARTY.md` | 第三方依赖清单与许可（含 sharp/libvips 的 LGPL 组件说明） |
| `LICENSE` / `LICENSE-DOCS.md` | 代码 MIT；文档、题面、合成数据与验收材料 CC BY 4.0 |
| `manifest.json` | 文件树、角色、大小与逐文件 SHA-256（不含 manifest 自身） |
| `scripts/build-manifest.mjs` | 重新生成 `PROVENANCE.csv` 与 `manifest.json` |

## 快速开始

需要 Node.js 22.x 与 pnpm 10+。每个工程目录都能独立安装、启动与测试（目录内自带隔离的 `pnpm-workspace.yaml`）：

```text
cd workspace
pnpm install --frozen-lockfile
pnpm db:reset
pnpm build
pnpm start
pnpm test:repro
```

- `workspace/` 的 `test:repro` 预期失败（退出码 1）：9 个场景中 8 个失败，覆盖四组缺陷。
- `reference/` 的 `test:repro` 预期全部通过（退出码 0，9/9）。
- 注意：Next 数据缓存落盘在 `.next/cache`、跨重启保留；`test:repro` 每次启动前会清除它，手工重跑时应同样清除或重新构建。verifier 在临时目录全新构建，不受影响。
- 公开栏 `/corrections` 与 `/corrections/<slug>`；编发台 `/desk`（本地合成口令默认 `xiangwei-desk-demo`，可用 `DESK_PASSCODE` 覆盖）；健康检查 `/api/health`。

## 运行 verifier 与反规避矩阵

```text
# 对任一工程目录执行黑盒验收（默认全新安装依赖；已有共享 node_modules 时可用 --deps-dir）
node verifier/run.mjs --root reference
node verifier/run.mjs --root reference --deps-dir workspace/node_modules --json evidence/verifier-reference.json

# 一次跑完 7 个变体并核对期望矩阵
node verifier/run-matrix.mjs --deps-dir workspace/node_modules --out-dir evidence/matrix
```

verifier 步骤：复制工程到临时目录 → `pnpm install --frozen-lockfile`（可复用依赖）→ `pnpm run build` → `pnpm run db:reset` → `pnpm run start` 生产模式启动 → HTTP/表单/SQLite 黑盒断言。启动前固定 `DATABASE_PATH`、`DESK_PASSCODE`、`DESK_SESSION_SECRET`，并以 `XIANGWEI_RUN_ID` 校验 `/api/health` 回显，确保只测试自己启动的实例。评分项与权重见 `verifier/rubric.json`（9 项、100 分、全部 mustPass、`passThreshold=100`）。

## 实跑结果（2026-12-29，均在最终版源码上）

| 变体 | verifier 退出码 | 得分 | 失败场景 | 日志 / 报告 |
| --- | ---: | ---: | --- | --- |
| `workspace/`（初始缺陷工程） | 1 | 18/100 | V2、V3、V4、V5、V6、V7、V9 | `evidence/matrix/workspace.json`、`evidence/matrix/workspace.log` |
| `reference/`（参考解） | 0 | 100/100 | 无 | `evidence/verifier-reference.json`、`evidence/matrix/reference.json` |
| `variants/alt/`（另一正确实现） | 0 | 100/100 | 无 | `evidence/matrix/variants__alt.json` |
| `controls/c1-list-tag-only/` | 1 | 50/100 | V3、V4、V6、V7 | `evidence/matrix/controls__c1-list-tag-only.json` |
| `controls/c2-swallow-redirect/` | 1 | 60/100 | V3、V4、V5 | `evidence/matrix/controls__c2-swallow-redirect.json` |
| `controls/c3-unfiltered-detail/` | 1 | 68/100 | V2、V6、V9 | `evidence/matrix/controls__c3-unfiltered-detail.json` |
| `controls/c4-button-only/` | 1 | 70/100 | V3、V4 | `evidence/matrix/controls__c4-button-only.json` |

- 矩阵汇总：`evidence/matrix-run.log` 末行 `MATRIX_OK: 所有预期均满足`，退出码 0；机器可读 `evidence/matrix/matrix-summary.json`。
- 参考解 verifier 另有一次不借助 `--deps-dir` 的全新安装实跑：`evidence/verifier-reference-standalone.log`，退出码 0、100/100。
- 工程自带复现测试：`evidence/repro-workspace.log`（初始失败）、`evidence/repro-reference.log`（参考解通过）；环境记录 `evidence/environment.log`。
- 初始工程与参考解的缺陷/修复说明详见 `workspace/TASK.md`、`workspace/REPORTS/` 与 `verifier/EXPECTED_MATRIX.md`。

## 验收标准对照

| AC | 产物 / 证据 |
| --- | --- |
| 1. 任务说明、初始 workspace、参考解、verifier 齐全 | `workspace/TASK.md`、`workspace/`、`reference/`、`verifier/`；`manifest.json` |
| 2. 环境能独立启动并稳定复现 | 各工程 `pnpm-lock.yaml`、`scripts/db-reset.mjs`、`data/seed.json`；`evidence/repro-*.log`、`evidence/verifier-reference*.log`；宿主环境变量已固定 |
| 3. verifier 覆盖功能、回归、正确性；适用时含性能/交互 | `verifier/lib/scenarios.mjs` 的 V1–V9、`verifier/rubric.json`；`verifier/INDEPENDENT_REVIEW.md` 的独立静态复核；交互层以结构性断言 + 并发提交服务端约束验证（未驱动真实浏览器，见局限） |
| 4. 不完整/规避实现不通过、不同正确实现通过 | `verifier/EXPECTED_MATRIX.md` 与 `evidence/matrix/` 的 7 变体实跑，`MATRIX_OK` |
| 5. 来源与授权说明 | `PROVENANCE.md`、`PROVENANCE.csv`、`THIRD_PARTY.md`、`LICENSE`、`LICENSE-DOCS.md` |

## 来源、许可与合规

- 场景、缺陷、代码、verifier、对照实现与合成种子数据全部由 AsterCode 交付代理在 2026-12-28/29 原创编写；未使用真实生产数据、真实凭据、个人隐私或无权交付的第三方图文/代码；无公开往绩声明。
- 代码（`src/**`、`scripts/**`、`tests/**`、verifier 脚本）以 MIT 发布；文档、题面、合成数据与验收材料以 CC BY 4.0 发布，两者均允许改写、再分发、商业使用及 AI 模型训练/微调/评测。详见 `LICENSE`、`LICENSE-DOCS.md`、`PROVENANCE.md`。
- 第三方依赖不随仓库分发，由 `pnpm-lock.yaml` 锁定并在安装时从 npm 获取；许可清单见 `THIRD_PARTY.md`。
- 本地值班口令与会话密钥默认值仅用于本地合成会话演示，不是任何真实系统的凭据。

## 已知局限

- 未驱动真实浏览器：发布按钮的 pending `disabled` 状态与“正在发布”文案未实测；已断言按钮位于 `publish-form` 内且为提交按钮、服务端并发/重复提交只写一条事件。
- 并发以两个同时在途的表单 POST 模拟，不是多进程压测；不设毫秒级性能阈值。
- 独立复核由未参与参考修复的独立上下文子代理完成静态复核（`verifier/INDEPENDENT_REVIEW.md`）：原结论为附条件通过，要求的 F1 与建议项 F2、F4–F11 已整改并由最终矩阵复跑验证；F3 作为已披露的交互层静态局限保留。未取得人类工程师签核。

## 重新生成文件清单

```text
node scripts/build-manifest.mjs
```

该脚本会重写 `PROVENANCE.csv` 与 `manifest.json`（`manifest.json` 不包含自身哈希）。