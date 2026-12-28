# 反规避矩阵 · 期望与实际（2026-12-29 实跑）

运行命令：

```text
node verifier/run-matrix.mjs --deps-dir workspace/node_modules --out-dir evidence/matrix
```

退出码 0（末行 `MATRIX_OK: 所有预期均满足`）。逐变体报告与日志在 `evidence/matrix/<变体>.json` / `.log`，汇总日志 `evidence/matrix-run.log`，机器可读汇总 `evidence/matrix/matrix-summary.json`。

| 变体 | 期望 | 实际退出码 | 实际得分 | 失败场景 | 是否符合 |
| --- | --- | ---: | ---: | --- | --- |
| workspace（初始缺陷工程） | fail（V2–V7 必失败） | 1 | 18/100 | V2、V3、V4、V5、V6、V7、V9 | 符合 |
| reference（参考解） | pass | 0 | 100/100 | 无 | 符合 |
| variants/alt（另一正确实现） | pass | 0 | 100/100 | 无 | 符合 |
| controls/c1-list-tag-only（只清列表不清详情） | fail（V3、V6、V7 必失败） | 1 | 50/100 | V3、V4、V6、V7 | 符合 |
| controls/c2-swallow-redirect（只换错误提示仍吞 redirect） | fail（V3 必失败） | 1 | 60/100 | V3、V4、V5 | 符合 |
| controls/c3-unfiltered-detail（列表过滤但详情未过滤） | fail（V2、V6 必失败） | 1 | 68/100 | V2、V6、V9 | 符合 |
| controls/c4-button-only（只禁用按钮、服务端无约束） | fail（V4 必失败） | 1 | 70/100 | V3、V4 | 符合 |

说明：

- controls 出现超出 mustFail 列表的额外失败属预期内的连锁：c1 只在发布后清列表 tag，V4 的「并发发布后详情可见」也会因详情 tag 未失效失败；c2 吞掉 redirect 使 V5 的「补填来源后发布成功 303」也失败；c3 详情不过滤使 V9 新建草稿的公开 404 也失败；c4 服务端无条件写事件使 V3 的顺序重复提交也新增事件。它们都指向同一个未修复/规避的缺陷，满足「不完整实现与规避实现必须失败」。
- 初始 workspace 在 V9 额外失败：公开详情与列表不按 status 过滤，新建草稿会立即泄漏；V1（构建/健康/种子）与 V8（会话隔离本就正确）通过。
- 运行矩阵时请注意串行或依赖实例号 `XIANGWEI_RUN_ID`：verifier harness 只认自己启动的生产实例（`/api/health` 回显 runId），避免同机多个实例抢占端口造成串台。
## 离线矩阵（只用 Node 22 内置模块；无 npm 网络、无 next build、无 HTTP 服务）

运行命令：`node scripts/offline-matrix.mjs`（2026-12-29 实跑，退出码 0，末行 `OFFLINE_MATRIX_OK: 所有期望均满足`；日志在 `evidence/offline/<变体>.log`，汇总 `evidence/offline/summary.json`，总日志 `evidence/offline-matrix.log`）。它直接加载各工程 `src/lib/core.mjs`（Server Actions 与公开页数据层使用的同一份存储层核心），不是 rubric 评分器。

| 变体 | 期望（存储层） | 实际退出码 | 失败检查数 | 是否符合 |
| --- | --- | ---: | ---: | --- |
| workspace（初始缺陷工程） | fail | 1 | 15 | 符合 |
| reference（参考解） | pass | 0 | 0 | 符合 |
| variants/alt（另一正确实现） | pass | 0 | 0 | 符合 |
| controls/c1-list-tag-only | pass（缺陷只在 Next 缓存 tag 层） | 0 | 0 | 符合 |
| controls/c2-swallow-redirect | pass（缺陷只在 redirect 被吞层） | 0 | 0 | 符合 |
| controls/c3-unfiltered-detail | fail（公开详情不过滤） | 1 | 7 | 符合 |
| controls/c4-button-only | fail（服务端无幂等/条件约束） | 1 | 1 | 符合 |

说明：c1/c2 的缺陷不在存储层核心，它们的失败由上表的 HTTP 矩阵（V3/V4/V6/V7、V3/V4/V5）证明；离线矩阵只证明存储层核心的区分度，不能替代生产模式 verifier。
