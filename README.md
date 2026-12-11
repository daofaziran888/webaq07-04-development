# 试卷审校编辑台

编辑试卷题目，标注审校意见与修改痕迹，保存后可按版本对比审校过程。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 页面 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 题目编辑 | `question` | 题目编辑 | 题目标题、题目正文、试卷编号 |
| 选项编排 | `option` | 选项编排 | 题目编号、选项编号、选项内容 |
| 答案设置 | `answer` | 答案设置 | 题目编号、正确答案、评分规则 |
| 审校意见 | `correction` | 审校意见 | 题目编号、意见类型、意见内容 |
| 知识点标注 | `knowledge` | 知识点标注 | 题目编号、知识点名称、认知层次 |
| 难度等级 | `difficulty` | 难度等级 | 题目编号、预估难度、区分度指标 |
| 试卷组合 | `paper` | 试卷组合 | 试卷编号、组卷方案、总分值 |
| 修改痕迹 | `trace` | 修改痕迹 | 题目编号、修改前文本、修改后文本 |
| 题目来源 | `origin` | 题目来源 | 题目编号、来源年份、原始出处 |
| 复核记录 | `review` | 复核记录 | 题目编号、复核结论、复核日期 |
| 题型分类 | `type` | 题型分类 | 分类名称、答题方式、计分规则 |
| 版面排布 | `layout` | 版面排布 | 试卷编号、题目顺序、页面对应 |
| 密封信息 | `seal` | 密封信息 | 试卷编号、密级标签、启用时间 |
| 印制登记 | `print` | 印制登记 | 试卷编号、印刷数量、领用单位 |
| 回收记录 | `recall` | 回收记录 | 试卷编号、回收数量、销毁日期 |
| 审校交接 | `handover` | 审校交接 | 试卷编号、交出审校员、接手审校员 |
| 统计报表 | `report` | 统计报表 | 试卷编号、审校通过率、平均难度 |
| 质量稽核 | `audit` | 质量稽核 | 试卷编号、稽核结论、稽核日期 |

另有两个非工作台页面：`/print-proofs` 印制校样签发，`/exam-delivery` 考场交付与评分。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `exam-proof-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 考场交付与评分（按本卷本版核验）

「考场交付」页（`/exam-delivery`）演示一次完整办理，并贯穿一条规则：**所有签发、作答、
交卷、评分都同时按「试卷号 + 印次」核验**，不能只按题号查找。

- **签发**：`src/proof/editions.ts` 的 `issueEdition` 只收录本卷本印次当前有效（已核准且未撤回）
  的选项，按题位顺序生成定版快照与 `optionDigest` 指纹。题位顺序或题号重复、题位没有有效选项时
  拒绝签发。
- **撤回**：`withdrawOption` 只写入 `revokedAt`，不改写历史签发快照。撤回后新签发不再含该选项，
  但考生页面上已签发的快照与已封存的选择保留。
- **作答与回执**：`src/proof/attempts.ts` 的 `answerQuestion` 只接受签发快照里本卷本版的允许
  选项，并记录点选时刻的有效资格；`submitAttempt` 按交卷时本卷本版的有效选项逐题给出
  **可评分 / 待处理**，任何查找都带 paper + edition，另一考场同号题的同名选项只列为旁证
  （`otherPaperHomonyms`），不参与判定。
- **两种办理**：
  - 交卷前被撤回、但考生作答时仍有效的题：可先 `reviewOriginalVersion` 在原版复核，核实通过后
    只入 `原版分`（依据「原版封存选择」）；核实不通过则只能补答。
  - 或 `openMakeupTicket` 从同一回执开补答单，只含该冲突题；其他题照常入现版分，不重答。
  - 待处理题禁止直接入现版分；同一回执同一题只记一次，重复入分返回原记录。
- **复核员重开**：`reopenReceipt` 只按回执记录的 paper + edition 重开，范围不符或同一份作答出现
  多张回执都会拒绝；`verifySingleScoring` 核对每个题位只有一条入分记录。
- **不泄露评分标记**：`src/proof/candidate.ts` 生成考生页面与交付 HTML，只含本卷允许的题目顺序、
  选项文字与处理状态之外的必要信息（无正确项、评分规则、得分标记）；`auditCandidateHTML` 在下载前
  自检，命中标记即拒绝下载。作答前的页面 DOM、可访问名称与交付件都不含评分字段。

## 印制校样与构建交付

在「印制校样」登记试卷号、印次、题号、正文和用途。校样预览保留段落、强调和列表，按题准印或退回。
选择签发试卷和印次后，下载的考生校样只包含**该卷该印次**用途为考生且已准印的题目，内部备注保留
在本地工作台。

维护人员在 `frontend` 目录执行 `INTERNAL_DEBUG=1 npm run build`，然后执行 `npm run publish-proof -- EDITION-01` 生成一次印次交付。部署只使用 `proof-releases/EDITION-01/public`。同一印次的 `private` 保存构建调试资料和签发回执，应留在维护端。已签发印次目录不会被同名指令覆盖。维护人员可以执行 `npm run locate-proof -- proof-releases/EDITION-01 assets/<脚本名>.js <行号> <列号>`，按签发回执核对脚本和调试资料并定位源码。
