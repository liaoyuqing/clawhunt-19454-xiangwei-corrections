# ClawHunt 19454 题目包 verifier 独立复核报告

- 复核日期：2026-12-29
- 复核对象：`verifier/run.mjs`、`verifier/lib/harness.mjs`、`verifier/lib/scenarios.mjs`、`verifier/rubric.json`、`verifier/run-matrix.mjs`、`verifier/README.md`
- 对照材料：`workspace/TASK.md`、`workspace/REPORTS/*.md`、`workspace/README.md`、`workspace/src/**`（初始带缺陷工程）
- 复核结论：**附条件通过**

## 一、复核者声明

- 本报告由 AI 子代理 `delivery-19454/verifier-reviewer` 在独立上下文中完成，未参与参考修复，也未参与 verifier 的编写。
- 本次为纯静态复核。未读取 `reference/`、`variants/`、`controls/` 下的源码或补丁；未运行 `pnpm build`、`pnpm start`、`test:repro`、`verifier/run.mjs` 或 `run-matrix.mjs`，也未读取运行矩阵/证据目录中的结果。
- 只新建了本文件 `verifier/INDEPENDENT_REVIEW.md`；未修改任何现有文件。
- 因此，下文关于“初始工程会失败/通过”的判断是依据 `src` 源码的静态推断，不是实跑结果；矩阵实际结果仍应以正在运行的执行方为准。

## 二、总体结论

verifier 的整体设计是成立的：它是黑盒 HTTP/表单/SQLite 验收，不导入工程源码，不绑定私有类名、文件拆分或 `unstable_cache` 的具体用法；四类缺陷都有对应的可观察断言，生产缓存场景会先预热公开页再变更、再以“下一请求”复核，初始工程的缺陷信号也很明确。rubric 当前权重、阈值、场景映射在数值上自洽。

主要问题不在“测不到初始缺陷”，而在边界兼容性和覆盖完整性：重复发布时，契约允许的“303 后落地页含 `ALREADY_PUBLISHED`”以及非 200/409 的非 5xx 提示页会被误判；提交中禁用/中文进行中文案没有被实际验证；校验失败后的“数据库不得修改”只查了部分字段。基于这些，结论为**附条件通过**：修复下述 F1 后可转为通过；F2、F3、F4 建议在验收前处理，或由验收方基于 README 已披露的静态限制明确接受。

## 三、逐项复核

### 3.1 是否只依赖 TASK.md 公开契约

**结论：基本符合，未发现对私有实现结构的耦合；但存在少量夹具、默认环境以及未写入 TASK 的查询标记假设。**

- 依赖面正确：`harness.mjs` 使用 Node 内置 HTTP、正则 HTML 表单解析和 `node:sqlite` 直接读库；`scenarios.mjs` 只通过路由、HTTP 状态/Location、`data-testid`、表单字段、数据库表中 TASK 已命名的字段和事件进行断言。没有 import `workspace/src`，没有检查类名、文件布局、组件名或缓存 tag 名。
- 缓存实现无耦合：verifier 没有断言 `unstable_cache`、`revalidateTag` 或某个 tag 字符串，而是以 `next build && next start` 生产模式下的“下一请求”结果验收，符合 TASK 的“或等价机制”表述。
- 直接读库属于契约内：TASK 明确使用 `corrections` 的 `status`、`published_at`、`retracted_at`、`revision`，以及 `publication_events`、`correction_revisions` 和事件 `kind`，因此通过这些表核对是公开契约的一部分，不是私有实现耦合。
- 但有三个“约定外”或“半约定外”假设：
  - 固定使用默认数据库路径 `data/corrections.db`（`lib/harness.mjs` 的 `openDb`），没有解析 `DATABASE_PATH` 或 `.env`。TASK 允许 `DATABASE_PATH` 覆盖默认值，若执行环境设置了该变量，reset/start 与断言可能指向不同数据库。
  - 场景硬编码了 6 条种子记录的 slug、标题、正文片段和修订号（`SEEDS` 与 `marker`）。TASK 只说明种子在 `data/seed.json`，未把这些具体文本列为公开契约；这属于固定题目夹具依赖，不是私有代码依赖，但解题者若改动种子或新增/重排种子会误伤。
  - V9 额外要求创建后跳到 `/desk/<id>/edit?saved=created`、保存草稿跳到带 `saved=draft` 的 URL；这两个查询标记只存在于初始工程的界面行为中，TASK 的公开契约没有逐字承诺。作为“保留既有功能”可以解释，但严格说超出了 TASK 文本。

以上都是可维护性或兼容性注记，不改变“不绑定私有类名、文件结构和缓存实现”的结论。

### 3.2 缺陷与回归覆盖

| 目标 | verifier 场景 | 覆盖判断 | 缺口/备注 |
| --- | --- | --- | --- |
| 01 发布报错不重定向 | V3：要求 303、Location 含 `/desk?published=<slug>`、确认页 `publish-confirmation`，并核对数据库状态与事件 | 覆盖充分 | 无实质缺口；成功后的发布确认还会实际 GET 落地页 |
| 01 来源备注为空仍发布 | V5：空来源提交后要求 `role=alert`、错误提到来源、库仍 draft、`published_at` 为空、无 published 事件 | 主体覆盖 | 未测试“草稿无来源、在发布表单补填来源后成功发布”的正向路径；也未覆盖来源超长/非法等其他校验，只测空来源 |
| 02 草稿/撤稿匿名泄露 | V2：匿名列表不含草稿/撤稿内容与 slug；草稿、撤稿、不存在详情 404；草稿 RSC 不泄露；已刊出仍可见；V3/V6/V9 再验证状态切换后的公开不可见 | 覆盖充分 | RSC 只测了草稿一篇，未覆盖 `retracted` 和列表的 RSC；元数据主要靠 HTML 全文包含标题间接覆盖。RSC 不强制状态码是 README 说明的有意兼容（Next notFound 可能为 200/404） |
| 03 生产缓存不更新 | V3/V6/V7 都先访问公开列表/详情预热，再执行发布/撤回/修订，下一请求检查新内容、404 或新修订号；全程在独立 build 后的 `next start` 上 | 覆盖充分，是 verifier 最强的部分 | 没有直接测“多实例/多进程”，但题目是单生产服务且 TASK 只要求下一请求 |
| 04 重复发布双事件/修订多增 | V4：`Promise.all` 发两个同修订发布；要求无 5xx、至少一个到确认页、两个都是幂等确认或 ALREADY 提示、事件恰好 1 条、修订号未增加；V3 另有顺序重复提交 | 服务端核心覆盖 | 并发只是“同时发起”的近似，不保证服务端事务重叠；与 TASK 允许的重复/并发语义基本匹配。ALREADY 分支的合法形式被收窄，见 F1 |
| 04 发布按钮在 publish-form 内 | V3：解析 `publish-form` 的 innerHTML，检查 `publish-submit` 且显式为 `type=submit` | 覆盖结构要求 | 未验证提交期间 disabled、中文进行中文案（`useFormStatus` 的真实效果），见 F3；HTML 断言偏脆，见 F7 |
| 回归：新建/保存草稿 | V9：新建→编辑保存→仍 draft、revision=2、快照 2 条、无 published 事件、公开 404/列表不含、预览可见 | 主体覆盖 | 只测带显式 slug 的新建；未测自动 slug、重名 slug；公开不可见断言会因初始泄漏缺陷而失败，不能把 V9 的初始失败单独当作“新建/保存回归坏了” |
| 回归：会话隔离 | V8：匿名 `/desk`、匿名 preview、伪造 cookie 跳登录；匿名发布被拦截且不改库；错误口令不设 cookie；正确口令进入 `/desk` 与预览 | 主要路径覆盖 | 未测退出登录、未直接访问匿名 `/desk/new` 和 `/desk/<id>/edit`、未测 preview 的 `preview-body` 与已刊出/撤回状态预览；`/api/desk/logout` 无断言 |

### 3.3 断言风险：假通过与假失败

**主要假失败风险**

1. **重复发布的 `ALREADY_PUBLISHED` 兼容性（高，F1）**：V3/V4 只接受 303 到确认页，或直接 200/409 且响应体含标记；不跟随非确认 303，也不接受其他非 5xx 提示状态。TASK 的表述是“页面含 `ALREADY_PUBLISHED`”或“303 到确认页”，并未限定 200/409。合法的 PRG（303 到编辑页/提示页，落地页显示标记）或 422 提示页会被误杀。
2. **按钮 HTML 过窄（低，F7）**：要求存在显式 `type="submit"`，且只匹配双引号、两种属性先后顺序。语义上默认 type 的 `<button>` 也是提交按钮，TASK 只要求按钮在表单内并带 testid。
3. **错误文案限定“来源备注”（低，F8）**：TASK 只要求中文错误说明和 `role=alert`，写“请填写来源”而不出现“来源备注”也满足字面契约，但当前检查会失败。
4. **V9 的 saved 查询标记（低，F9）**：`saved=created`/`saved=draft` 未在 TASK 公开契约中明确，合理的重定向形态可能被误判。
5. **夹具与环境（低，F11）**：硬编码种子文本、默认 DB 路径、继承父进程环境变量，在换种子、设置 `DATABASE_PATH` 或自定义 `.env` 的场景下可能产生假失败。

**主要假通过风险**

1. **校验失败后的完整回滚未验证（中，F2）**：V5 只查 `status`、`published_at` 和无 published 事件，不查 revision、updated_at、修订快照是否被改动。“数据库不得修改”可以被部分违反而仍通过。
2. **提交中交互未验证（中，F3）**：按钮移入表单但完全没有 disabled/正在发布状态，仍可通过 V3。该局限在 rubric 中披露了无真实浏览器，但 rubric 的 R3 证据只写了“按钮在表单内”，对 REPORT 04 的后半要求覆盖有限。
3. **公开 DOM 契约与撤回确认不完整（中，F4）**：V2/V3 只做若干字符串包含检查，未断言 `<h1>`、正文 `correction-body`、`publish-state` 以“已刊出”开头以及来源文本；V6 只查 303 Location 和数据库，从未 GET `/desk?retracted=<slug>`，因此 `retract-confirmation` 即使缺失也不会被发现；V8 预览只查 `preview-banner`，不查 `preview-body`。
4. **部分回归端点缺失（低，F5）**：未验证退出登录、匿名 `/desk/new`、匿名 `/desk/<id>/edit`、已刊出/撤回稿的预览，以及修订后公开列表中的新修订号。
5. **RSC 覆盖面有限（低，F6）**：只用 `RSC: 1` 对草稿详情做了响应体不含泄漏文本的检查，未覆盖撤回稿/列表 RSC。不强制 RSC 状态码是 README 第 57 行说明的有意兼容（Next 的 notFound 可能返回 404 或 200 的 RSC 载荷），因此只把“覆盖面”而非“状态码”列为缺口。

**特别核对过的兼容点**

- **缺 sourceNote 时 200 vs 303**：V5 是兼容的。`res.status < 500` 接受 200 页面，遇到 303 会跟随 Location 再查 `role=alert`，没有强制某一种响应形态。这是正确设计。
- **幂等/ALREADY**：对“303 到确认页”和“200/409 直接提示”兼容，但对“303 到提示页”和“其他非 5xx 提示页”不兼容，见 F1。
- **RSC**：作为泄漏检测有效。README 第 57 行说明不强制 RSC notFound 状态码，这是对 Next 两种可能响应形态的合理兼容；剩余不足是只覆盖草稿详情一篇，未覆盖撤回稿与列表 RSC。
- **并发时序**：`Promise.all` 发起两个请求足以复现初始工程的重复事件，属于对 TASK“并发或重复”的可接受近似；但它不是带屏障的真正事务竞态压测，不能证明多进程或极窄竞态窗口下一定安全。rubric 已把它说明为“两个同时在途的表单 POST 模拟”，未冒充实测并发压测。

### 3.4 初始工程与参考解的可区分性

**结论：有较高信心，且信号主要来自缺陷本身而不是恒真/恒假断言。** 静态推断如下：

| 场景 | 初始工程预测 | 依据 |
| --- | --- | --- |
| V1-build-and-boot | 通过 | 初始工程可构建，健康检查存在，`seedIfEmpty` 写入 6 条种子 |
| V2-anonymous-visibility | 失败 | `public-data.ts` 的列表/详情查询都没有 `status = published` 过滤；详情对草稿/撤回稿返回 200 并含正文，RSC 同样泄漏；仅 404 字面检查就会失败 |
| V3-publish-flow | 失败 | `publishCorrection` 在 try 内调用 `redirect`，`redirect` 抛出的 NEXT_REDIRECT 被 catch 后转成 `PUBLISH_FAILED` 状态，HTTP 为报错页而非 303；发布未校验 sourceNote；也未 revalidate 公开 tag；按钮还在 `<form>` 外，V3 的结构检查先失败 |
| V4-double-submit | 失败 | 发布不检查 status/revision，不设唯一约束，两次提交会插入两条 published 事件；两个响应也都是 200 报错页，不满足至少一个确认页；修订号本来就不增加，所以只有事件数等断言能抓 |
| V5-validation-rollback | 失败 | `publishCorrection` 不调用 `validateCorrectionInput`，空来源仍会改成 published 并写事件；返回的通用“发布失败”也不含来源备注 |
| V6-retract-flow | 失败 | 撤回只 `revalidateTag(PUBLIC_LIST_TAG)`，没有清详情 tag；V2/V6 之前已把撤回稿详情放入 `unstable_cache`，下一请求仍为 200 旧内容，非 404 |
| V7-revise-flow | 失败 | 修订后只 `revalidatePath(/desk)`，公开列表和详情缓存均未失效；详情仍旧修订/旧正文，列表不含新标题 |
| V8-session-and-preview | 通过 | session 签名、布局保护、预览重定向和登录接口在初始工程中是正确的；V8 是回归基线而不是四缺陷的信号 |
| V9-regression-create-save | 失败（额外于矩阵 mustFail 列表） | 新建/保存本身工作，但初始公开详情无 status 过滤返回 200、列表混入新草稿，所以 V9 会因可见性缺陷失败；矩阵只要求 V2–V7 必失败，V9 额外失败不影响区分度 |

因此 V1 与 V8 预期通过，V2–V7 和 V9 预期失败，足以把初始缺陷工程与一个保留会话/构建能力、修复四缺陷的解区分开。由于未实跑，也不能替代对参考解的最终确认；如果参考解采用“重复发布 303 到 ALREADY 提示页”，则还会触发 F1，这一点应在矩阵结果中重点核对。

### 3.5 rubric.json 权重、passThreshold、mustPass、场景映射

**结论：当前数值和场景映射自洽，但 `mustPass` 字段是未执行的元数据，存在策略与代码漂移的风险。**

| 评分项 | 权重 | 场景 | mustPass |
| --- | ---: | --- | --- |
| R1 独立构建启动 | 10 | V1 | true |
| R2 公开可见性 | 15 | V2 | true |
| R3 发布流程 | 15 | V3 | true |
| R4 连点/并发发布 | 15 | V4 | true |
| R5 来源校验回滚 | 10 | V5 | true |
| R6 撤回 | 10 | V6 | true |
| R7 修订 | 10 | V7 | true |
| R8 会话隔离 | 8 | V8 | true |
| R9 新建/保存回归 | 7 | V9 | true |
| **合计** | **100** | **9 个场景一对一，无重复、无漏项** | 全为 true |

- `total=100`、权重和=100、`passThreshold=100`，且 9 个评分项正好映射 9 个场景；每个场景只映射到一个评分项，没有遗漏或重复。初始 V1 过、其余缺陷项失败时得分会是 0（R1 得 10，但阈值 100 不通过），符合“全通过才通过”的设计。
- 但 `run.mjs` 的判定只读 `criterion.scenarios` 和权重，从未读取 `criterion.mustPass`。当前所有项都是 mustPass=true，且 `report.passed` 额外要求 `report.scenarios.every(s => s.ok)`，所以在本 rubric 下 no-op；若将来加入 mustPass=false 或降低阈值，`mustPass` 不会生效，策略文字“全部 mustPass 通过”和实际逻辑会漂移。
- `total` 也没有与权重和做运行时校验；构建失败时额外插入的 `V0-build` 不在任何 criterion 中，靠 `scenarios.every` 和零分兜底，当前能正确不通过，但这是隐式耦合。
- 建议：在 `run.mjs` 加载 rubric 时校验 `sum(weights) === total`、场景 ID 唯一且全部可达；判定里显式检查 `mustPass`（或删掉该字段并简化 policy）；为 `V0-build` 增加明确映射/说明。

### 3.6 已知局限是否如实披露

**结论：已如实披露核心局限，没有把未驱动浏览器或并发模拟宣称为真实浏览器/强并发压测；README 甚至单独点明了 pending 运行时行为未断言。**

- `rubric.json` 的 notes 明确写了“并发发布以两个同时在途的表单 POST 模拟双标签/连点；不设毫秒级性能阈值”和“交互层以按钮位于 publish-form 内 + 并发提交服务端约束验证，未驱动真实浏览器”。`verifier/README.md:61-66` 的“已知局限”进一步明确：“未断言按钮的实时禁用样式或 `useFormStatus` 运行时行为；服务端单事件保证已覆盖”。因此 pending 交互未测并非隐瞒，而是显式披露的已知限制。README 第 57 行也解释了 RSC notFound 状态码不强制的原因。
- README 仍未逐项写出：V5 回滚只查部分字段、退出登录未覆盖、RSC 只覆盖草稿。这些不是虚假声明，因为文档没有声称这些已被验证，但严格验收时仍应视为已知限制。
- 题目包 TASK 宣称“verifier 不绑定私有类名、文件拆分或缓存实现方式”与代码基本一致；`rubric` notes 与 README 第 3 行宣称“只依赖 TASK.md 公开契约”则略有扩大，因为种子文本、默认 DB 路径和 `saved=created/draft` 查询标记属于初始工程/夹具层假设。

## 四、发现的问题与建议（按严重度）

### F1 [高] 重复发布的 ALREADY_PUBLISHED 合法响应被收窄（契约兼容性）

- **位置**：`lib/scenarios.mjs:110`（V3 重复提交）、`lib/scenarios.mjs:134-135`（V4 already 判定）；`verifier/README.md:56` 将这一收窄写法明确化。
- **问题**：`dupOk` 仅接受 303 且 Location 含 `/desk?published=`，否则要求状态为 200/409 且响应体直接含 `ALREADY_PUBLISHED`；V4 的 `already` 同样只接受 200/409 直接响应。TASK 的第三个行为要求是：落后请求得到页面含 `ALREADY_PUBLISHED` 的提示，或幂等成功 303 到确认页，均可，且不得 5xx。没有承诺必须是 200/409，也没有禁止 303 到提示页或其他非 5xx 提示状态。README 第 56 行把“200/409 页面”写成兼容性约定，等于把 verifier 的窄实现上升为约定，但仍缺少 TASK 依据。因此 PRG 303 到编辑页/提示页、或 422 等页面提示，均会被误判失败。
- **影响**：可能把符合公开契约的正确解判为失败，属于假失败；尤其在两个合法幂等实现形态中，只接受其中一种。
- **建议**：把 ALREADY 判定抽成统一函数：303 到 `/desk?published=` 直接通过；否则要求响应非 5xx，且“当前响应体”或“跟随一次 303 后的页面体”含 `ALREADY_PUBLISHED`；跟随重定向时沿用登录 cookie。V4 同时保留“至少一个请求为确认页/实际成功”的约束，并继续保证事件数和 revision 断言。

### F2 [中] 来源校验失败后的“数据库不得修改”验证不完整，且缺补填来源的正向路径

- **位置**：`lib/scenarios.mjs` 的 V5（约 152–174 行）。
- **问题**：只断言 `status=draft`、`published_at` 为空、published 事件为 0；没有断言 revision 未增加、updated_at 未变化、`correction_revisions` 行数未增加、其他事件未写入。另外，种子 `draftNoSource` 的来源为空，只测试了从空到空失败，未测试在发布表单填写合法 sourceNote 后按 TASK“发布表单里的 sourceNote 或草稿已存值”成功发布。
- **影响**：部分违反“数据库不得修改”的实现可能假通过；发布表单来源补填这一明确允许的路径没有回归保护。
- **建议**：V5 失败断言补充 revision、updated_at、修订快照和所有事件计数不变的检查；新增一个“草稿无来源→发布表单填写来源→成功 303/已发布”的独立场景，或扩展 V5 使用另一条空来源草稿测试成功分支。

### F3 [中] 发布提交期的禁用与中文进行中文案未实测（已披露，但仍是覆盖缺口）

- **位置**：`lib/scenarios.mjs:92-93`；`rubric.json:112`；`verifier/README.md:63`（已明确披露未断言运行时禁用/useFormStatus）。
- **问题**：只检查按钮在 `publish-form` 内且有 `data-testid="publish-submit"`，没有检查 pending 时 `disabled` 和“正在发布…”文案。一个只把按钮移入表单、完全没有 `useFormStatus`/pending 状态的实现可以通过。
- **影响**：REPORT 04 和 TASK 第三个行为要求的交互部分覆盖不足，存在假通过。README 已如实把这列为已知限制，因此不是隐瞒；但若评分目标是完整覆盖 TASK，这仍是缺口。
- **建议**：如果条件允许，加入真实浏览器场景：拦截/延迟发布请求，点击后断言按钮 disabled 且显示中文“正在发布”文案，完成后恢复；若不引入浏览器，应维持 README 中“仅结构性静态检查”的说明，并由验收方明确接受该已知限制，不能声称验证了完整交互。

### F4 [中] 公开 DOM 契约、撤回确认和预览正文断言不完整

- **位置**：V2/V3 的 `includes` 断言（如 `lib/scenarios.mjs:74`、106）、V6（178–200）、V8（240–258）、V9。
- **问题**：TASK 明确公开详情要有 `<h1>` 标题、`data-testid="correction-body"` 正文、`publish-state` 以“已刊出”开头、来源在 `correction-source`；当前只检查某些文本出现和 `correction-source` 存在，未断言标题元素、正文 testid、状态前缀、来源实际值。V6 从未请求重定向后的 `/desk?retracted=<slug>`，所以 `retract-confirmation` 缺失也能通过。V8 预览只查 `preview-banner`，未查 `preview-body`；V7 未检查公开列表的新修订号。
- **影响**：破坏公开 DOM 契约或撤回确认提示的实现可能通过部分相关评分项，属于假通过风险。
- **建议**：用 DOM 解析器或更稳健的片段匹配补断言：V2/V3 检查 `h1` 文本、`correction-body` 内容、`publish-state` 前缀、`correction-source` 实际文本；V6 跟随 Location 检查 `retract-confirmation`；V8 检查 `preview-body`；V7 检查列表/详情的修订号。

### F5 [低] 回归场景缺少退出、部分受保护路由与预览状态

- **位置**：V8、V9。
- **问题**：TASK 回归要求登录/退出、预览任意状态、`/desk/*` 未登录保护。目前未测试 POST `/api/desk/logout` 后 cookie 失效；只测匿名 `/desk` 与 `/desk/preview/<id>`，未直接测 `/desk/new`、`/desk/<id>/edit`；预览只测草稿，不测已刊出/撤回状态；V9 只测带显式 slug 的新建，不测自动 slug 与 slug 冲突。
- **影响**：这些回归路径可以被破坏而不触发任何 rubric 失分。
- **建议**：补充退出后访问 `/desk` 回登录页与 cookie 清除检查；各匿名受保护路由逐一断言；预览覆盖至少草稿/已刊出/撤回各一；新建覆盖不传 slug 的自动生成和重复 slug 错误提示。

### F6 [低] RSC 断言只覆盖草稿详情，不覆盖撤回稿与列表 RSC

- **位置**：`lib/scenarios.mjs:65-66`；`verifier/README.md:57`。
- **问题**：仅以 `RSC: 1` 请求草稿详情并检查响应体不含标题/正文；`retracted` 与公开列表的 RSC 响应未检查。不强制 RSC 状态码本身有 README 第 57 行的合理依据（Next 的 notFound 在 RSC 下可能表现为不同状态），此处只把覆盖范围列为缺口。
- **影响**：RSC 维度有遗漏；不构成当前初始工程的假通过，因为 HTML 详情和其他断言已抓出泄漏。
- **建议**：为撤回稿详情与公开列表增加 RSC 内容断言（不得出现草稿/撤稿标题、正文、slug；已刊内容仍可见）。若验收方确实要求 RSC 也返回 404，再单独与 TASK 对齐状态断言；否则继续只按内容判泄漏。

### F7 [低] 发布按钮 HTML 断言脆弱且比 TASK 更窄

- **位置**：`lib/scenarios.mjs:92-93`。
- **问题**：`/<button[^>]*type="submit"[^>]*data-testid="publish-submit"|.../` 要求显式 `type="submit"`、双引号，只兼容两种属性先后顺序。HTML 默认 `<button>` 在表单内就是 submit，TASK 只要求按钮在表单内并带 testid；若实现省略 type 或使用单引号（例如自定义原生 HTML 输出），会产生假失败。React 正常输出双引号，因此现实中概率较低。
- **影响**：少量合法实现误判；不能可靠验证 disabled/pending。
- **建议**：改用 HTML 解析器或属性集合检查：按钮在表单内、有 testid、type 缺省或为 submit；不要依赖属性顺序和引号形态。pending 交互另按 F3 处理。

### F8 [低] 来源错误文案必须出现“来源备注”超出“中文错误说明”

- **位置**：`lib/scenarios.mjs:166-167`。
- **问题**：TASK 要求 `role=alert` 和中文错误说明，没有规定必须出现“来源备注”四个字；例如“请填写来源”是合法中文说明。当前会假失败。初始工程现有文案含“来源备注”，因此对参考矩阵影响小。
- **影响**：低概率假失败，且使 verifier 依赖具体文案。
- **建议**：检查 role=alert 与中文语义（例如包含“来源”或“必填”的任一关键词），或在 TASK 中明确文案需含“来源备注”。

### F9 [低] V9 依赖 TASK 未承诺的 saved=created/saved=draft 查询标记

- **位置**：`lib/scenarios.mjs:295`、`:308`。
- **问题**：TASK 只要求新建/保存草稿功能保持工作，没有明确写这两个查询参数；verifier 用正则强制创建跳转必须完全匹配 `/desk/<id>/edit?saved=created`，保存必须 `saved=draft`。合理的等价界面（跳到编辑页并显示保存成功但使用其他查询名）会被判失败。
- **影响**：低概率假失败，或使“只依赖 TASK 公开契约”的声明不严格成立。
- **建议**：在 TASK 中将这两个查询标记写入契约，或 V9 只要求 303 到该草稿编辑页、再通过页面/数据库断言保存成功，不强制具体查询值。

### F10 [低] mustPass 字段未参与判定，rubric 元数据缺少运行时校验

- **位置**：`run.mjs:96-104` 与 `rubric.json`。
- **问题**：`mustPass` 在所有项都是 true 且实际判定未使用；当前依赖 `passThreshold=100`、`scenarios.every` 才能等价于所有 mustPass 项通过。`total` 也不与权重和校验。
- **影响**：当前无直接错判，但策略文字与实现容易漂移，后续改权重或加入 false 项时会产生评分不一致。
- **建议**：读入 rubric 时校验权重和、场景 ID 唯一性、`mustPass` 类型；在 `passed` 计算中显式加入 mustPass 项检查；或在文档/策略中删除 mustPass 的承诺并保持全量场景硬性通过。

### F11 [低] 固定夹具、默认数据库路径和环境继承带来的假失败风险

- **位置**：`lib/harness.mjs` 的 `copyProject`/`openDb`/`runCommand`；`lib/scenarios.mjs` 的 `SEEDS`/`marker`。
- **问题**：场景依赖 6 条种子记录的精确 slug/标题/正文/修订号；`openDb` 固定读 `data/corrections.db`，而 reset 和服务启动继承父进程环境（包括可能存在的 `DATABASE_PATH`、`DESK_PASSCODE` 等），但 verifier 的登录口令默认仍取 `args.passcode || xiangwei-desk-demo`。环境变量导致的路径/口令不一致会造成难以定位的假失败。
- **影响**：在干净环境中低；在共享执行器或种子被修改时显著。
- **建议**：在启动 verifier 时显式清理/固定 `DATABASE_PATH`、`DESK_PASSCODE`、`DESK_SESSION_SECRET` 等环境，并在报告中记录使用的值；若保留种子硬编码，在 README/TASK 中声明种子是验收夹具，不要改 data/seed.json；尽量从 seed.json 读取期望值，减少重复常量。

## 五、最终结论

**附条件通过。**

- **核心可用性**：verifier 对四类原始缺陷有清晰、可观察且不绑定私有实现的断言，尤其生产缓存的“预热—变更—下一请求”设计和双请求发布检查是有效的；初始工程的静态信号（V2–V7、V9 应失败，V1/V8 应通过）表明它不是恒真或恒假的检查器。
- **转为无条件通过的条件**：修复 F1（让重复发布逻辑接受所有契约允许的非 5xx `ALREADY_PUBLISHED` 页面形态，包括合理的 303 跳转），并避免把 200/409 写死。修改后建议重新跑矩阵确认参考解、变体和控制组仍按预期。
- **建议同时处理**：F2（补全回滚断言和补填来源成功路径）、F3（pending 交互实测或在题面明确接受静态限制）、F4（公开 DOM/撤回确认/预览正文），以及 F10（mustPass 元数据与评分逻辑对齐）。其余 F5–F9、F11 为低严重度维护性/兼容性改进，可不阻塞本次验收，但应在题包中对已知限制保持透明。
- **说明**：本结论未使用矩阵实跑结果；若实际矩阵中参考解或某个正确变体因上述 F1 失败，应以实跑日志为准并优先按 F1 修复。
