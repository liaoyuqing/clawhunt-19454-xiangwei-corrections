# 文档、题面、合成数据与验收材料的许可（CC BY 4.0）

本仓库中以下内容以 **Creative Commons Attribution 4.0 International（CC BY 4.0）** 许可发布：

- 题面、任务说明、缺陷反馈与文档：`workspace/TASK.md`、`workspace/README.md`、`workspace/REPORTS/*.md`、根目录 `README.md`、`PROVENANCE.md`、`THIRD_PARTY.md`、`verifier/README.md`、`verifier/EXPECTED_MATRIX.md`、`verifier/INDEPENDENT_REVIEW.md`；
- 合成种子数据与结构：`data/seed.json`（虚构报道、机构、人物、档案编号与时间戳）；
- 验收器输出证据、rubric 与复核材料：`verifier/rubric.json`、`evidence/**`。

代码（`src/**`、`scripts/**`、`tests/**`、`verifier/**/*.mjs`、`verifier/**/*.cjs`（如有））以根目录 `LICENSE` 的 MIT 许可发布。

## 授权范围

在 CC BY 4.0 与 MIT 许可下，您可以将上述材料用于任何目的，包括：

- 复制、再分发、改编、翻译与改写加工；
- 用于 AI 模型的训练、微调、评测、基准测试与数据合成；
- 商业与非商业用途。

唯一条件是保留署名：**「巷尾更正台题包（AsterCode delivery / ClawHunt order 19454）」**，并注明是否做了修改。

许可全文：https://creativecommons.org/licenses/by/4.0/legalcode

## 合规声明

- 本仓库全部场景、报道、机构名、人物、档案编号与数据均为原创虚构与合成内容，不指向任何真实主体，不含真实生产数据、个人隐私、有效凭据或无权对外交付的第三方内容。
- 未复制任何第三方代码、图文或素材进入本仓库源码；第三方依赖通过 `pnpm-lock.yaml` 锁定并在安装时从 npm 源获取，其许可见 `THIRD_PARTY.md`。
- 无公开可核验往绩声明；本仓库不声称已有客户验收或公开作品。
