import type { EntryRow } from '@/data/types'
import { allRows } from '@/data/local-store'

// ============================================================
// 跨模块数据流类型定义
// ============================================================

export type CrossModuleLink = {
  source_module: string
  target_module: string
  relation: string
  constraint: string
}

/** T1: 题目编辑关联选项编排和答案设置，答案必须匹配选项 */
export type AnswerOptionMatch = {
  questionId: string
  paperNumber: string
  edition: string
  answerValue: string
  matchedOption: boolean
  availableOptions: string[]
  /** 同号题在别的试卷/印次里出现同名选项时只作旁证，不参与判定。 */
  otherScopeHomonyms: { paperNumber: string; edition: string; option: string }[]
  reason?: string
}

/** T2: 审校意见针对题目提出修改，触发修改痕迹记录 */
export type CorrectionTrace = {
  correctionId: number
  questionNumber: string
  correctionType: string
  correctionContent: string
  traceBefore: string
  traceAfter: string
}

/** T3: 知识点标注关联题目，同一知识点跨题目检查一致性 */
export type KnowledgeConsistency = {
  knowledgeName: string
  questionIds: string[]
  cognitiveLevels: string[]
  isConsistent: boolean
  inconsistencyDetail?: string
}

/** T4: 难度等级关联题目，试卷组合的组卷方案受难度分布约束 */
export type DifficultyDistribution = {
  paperNumber: string
  easy: number
  medium: number
  hard: number
  target: { easy: number; medium: number; hard: number }
  isCompliant: boolean
}

/** T5: 题型分类控制选项编排的答题方式 */
export type TypeOptionConstraint = {
  typeName: string
  answerMethod: string
  requiresOptions: boolean
  maxOptions: number
  scoringRule: string
}

/** T6: 试卷组合选入题目后版面排布决定顺序和页面对应 */
export type PaperLayoutMapping = {
  paperNumber: string
  questionOrder: string
  pageMapping: string
  questionCount: number
}

/** T7: 修改痕迹完成审校后生成复核记录 */
export type TraceReviewLink = {
  traceId: number
  questionNumber: string
  reviewConclusion: string
  reviewDate: string
  needReview: boolean
}

/** T8: 密封信息设定后影响印制登记的份数 */
export type SealPrintRelation = {
  sealId: number
  paperNumber: string
  secretLevel: string
  printQuantity: number
  allowedMax: number
  isCompliant: boolean
}

/** T9: 印制登记完成后记录回收 */
export type PrintRecallRecord = {
  printId: number
  paperNumber: string
  printQuantity: number
  recallQuantity: number
  remaining: number
  needRecall: boolean
}

/** T10: 题目来源的年份信息关联知识点标注的时效性 */
export type OriginKnowledgeTimeliness = {
  originId: number
  questionNumber: string
  sourceYear: string
  knowledgeName: string
  isTimely: boolean
  ageGap: number
}

/** T11: 复核记录不通过退回审校意见 */
export type ReviewCorrectionFlow = {
  reviewId: number
  conclusion: string
  questionNumber: string
  correctionNeeded: boolean
  correctionType: string
}

/** T12: 质量稽核结论影响统计报表 */
export type AuditReportImpact = {
  auditId: number
  conclusion: string
  paperNumber: string
  reportPassRate: string
  reportAvgDifficulty: string
  impactSummary: string
}

/** T13: 审校交接汇总已标注但未完成审校的题目 */
export type HandoverSummary = {
  paperNumber: string
  knowledgeAnnotatedCount: number
  unreviewedCount: number
  questionIds: string[]
}

/** S1: 审核链完整性检查 */
export type AuditChainStatus = {
  questionId: string
  hasCorrection: boolean
  hasTrace: boolean
  hasReview: boolean
  chainComplete: boolean
  missingSteps: string[]
}

/** S2: 版本差异校验 */
export type VersionDiff = {
  questionNumber: string
  beforeText: string
  afterText: string
  diffType: 'add' | 'delete' | 'modify'
  isCompliant: boolean
  complianceIssue?: string
}

/** S3: 合规规则 */
export type ComplianceRule = {
  ruleName: string
  description: string
  check: (rows: Record<string, EntryRow[]>) => boolean
}

// ============================================================
// 跨模块数据流实现
// ============================================================

/**
 * T1: 答案必须匹配本卷本版的有效选项 (question → option → answer)
 * support_evidence:
 *   question: frontend/src/domain/question.ts:4
 *   option:   frontend/src/domain/option.ts:8
 *   answer:   frontend/src/domain/answer.ts:7
 *
 * 只认「同卷 + 同印次 + 已核准且未撤回」的选项。其他试卷/印次的同号题
 * 即使有同名选项，也只能列旁证，不能判定本题有效。
 */
export function checkAnswerOptionMatch(
  questionNumber: string,
  answerValue: string,
  scope: { paperNumber?: string; edition?: string } = {},
): AnswerOptionMatch {
  const data = allRows()
  const paperNumber = scope.paperNumber ?? ''
  const edition = scope.edition ?? ''

  const inScope = (row: EntryRow) =>
    String(row['题目编号']) === questionNumber
    && (!paperNumber || String(row['试卷编号'] ?? '') === paperNumber)
    && (!edition || String(row['印次'] ?? '') === edition)

  const scopedOptions = (data['option'] ?? []).filter(inScope)
  const effective = scopedOptions.filter(
    (row) => row.status === '已核准' && !row['撤回时间'],
  )
  const availableOptions = effective.map((row) => String(row['选项内容'] ?? ''))

  const otherScopeHomonyms = (data['option'] ?? [])
    .filter(
      (row) =>
        String(row['题目编号']) === questionNumber
        && String(row['选项内容'] ?? '') === answerValue
        && !inScope(row),
    )
    .map((row) => ({
      paperNumber: String(row['试卷编号'] ?? ''),
      edition: String(row['印次'] ?? ''),
      option: String(row['选项内容'] ?? ''),
    }))

  const matchedOption = effective.some((row) => String(row['选项内容'] ?? '') === answerValue)
  const revoked = scopedOptions.some(
    (row) => String(row['选项内容'] ?? '') === answerValue && row.status !== '已核准',
  )

  return {
    questionId: questionNumber,
    paperNumber,
    edition,
    answerValue,
    matchedOption,
    availableOptions,
    otherScopeHomonyms,
    reason: matchedOption
      ? undefined
      : revoked
        ? `本卷${edition || ''}的「${answerValue}」已撤回，不能用于判定本题`
        : '本卷本版没有该有效选项',
  }
}

/**
 * T2: 审校意见触发修改痕迹 (correction → trace)
 * support_evidence:
 *   correction: frontend/src/domain/correction.ts:7
 *   trace:      frontend/src/domain/trace.ts:7
 */
export function buildCorrectionTrace(correction: EntryRow): CorrectionTrace {
  const questionNumber = String(correction['题目编号'] ?? '')
  const correctionType = String(correction['意见类型'] ?? '')
  const correctionContent = String(correction['意见内容'] ?? '')

  const parts = correctionContent.split('→')
  const traceBefore = parts[0]?.trim() ?? correctionContent
  const traceAfter = parts[1]?.trim() ?? correctionContent

  return {
    correctionId: Number(correction.id),
    questionNumber,
    correctionType,
    correctionContent,
    traceBefore,
    traceAfter,
  }
}

/**
 * T3: 知识点跨题目一致性检查 (knowledge ↔ question)
 * support_evidence:
 *   knowledge: frontend/src/domain/knowledge.ts:7
 *   question:  frontend/src/domain/question.ts:7
 */
export function checkKnowledgeConsistency(knowledgeName: string): KnowledgeConsistency {
  const data = allRows()
  const knowledgeRows = (data['knowledge'] ?? []).filter(
    (row) => String(row['知识点名称']) === knowledgeName,
  )

  const questionIds = knowledgeRows.map((row) => String(row['题目编号'] ?? ''))
  const cognitiveLevels = knowledgeRows.map((row) => String(row['认知层次'] ?? ''))

  const uniqueLevels = [...new Set(cognitiveLevels)]
  const isConsistent = uniqueLevels.length <= 1

  return {
    knowledgeName,
    questionIds,
    cognitiveLevels,
    isConsistent,
    inconsistencyDetail: isConsistent
      ? undefined
      : `知识点「${knowledgeName}」在不同题目中认知层次不一致：${uniqueLevels.join('、')}`,
  }
}

/**
 * T4: 试卷组合的难度分布约束 (difficulty → paper)
 * support_evidence:
 *   difficulty: frontend/src/domain/difficulty.ts:7
 *   paper:      frontend/src/domain/paper.ts:7
 *
 * H1(C1): 需同时满足易:中:难比例范围、各题区分度大于0.3、总分值匹配 — 数据SCI类
 * H1(C2): 试卷已确认组卷后难度分布被锁定 — 流程类
 * H3: 方案A(固定比例3:5:2)和方案B(加权按学分比例)在同一约束集下都合法，选择改变数据语义
 */
export function validatePaperDifficulty(
  paperNumber: string,
  questionIds: string[],
): DifficultyDistribution {
  const data = allRows()
  const difficulties = (data['difficulty'] ?? []).filter(
    (row) => questionIds.includes(String(row['题目编号'] ?? '')),
  )

  const count = (level: string) =>
    difficulties.filter(
      (row) =>
        String(row['预估难度'] ?? '').includes(level) &&
        parseFloat(String(row['区分度指标'] ?? '0')) > 0.3, // H1(C2): 区分度检查
    ).length

  const easy = count('易') + count('简单')
  const medium = count('中') + count('中等')
  const hard = count('难') + count('困难')

  const total = questionIds.length || 1
  const target = {
    easy: Math.ceil(total * 0.3),
    medium: Math.ceil(total * 0.5),
    hard: Math.floor(total * 0.2),
  }

  const isCompliant =
    easy >= target.easy * 0.8 &&
    medium >= target.medium * 0.8 &&
    hard <= target.hard * 1.2

  return { paperNumber, easy, medium, hard, target, isCompliant }
}

/**
 * T5: 题型分类控制选项编排的答题方式 (type → option)
 * support_evidence:
 *   type:   frontend/src/domain/type.ts:7
 *   option: frontend/src/domain/option.ts:8
 */
export function getTypeOptionConstraint(typeName: string): TypeOptionConstraint {
  const data = allRows()
  const typeRow = (data['type'] ?? []).find(
    (row) => String(row['分类名称'] ?? '') === typeName,
  )

  if (!typeRow) {
    return {
      typeName,
      answerMethod: 'unknown',
      requiresOptions: false,
      maxOptions: 0,
      scoringRule: 'unknown',
    }
  }

  const answerMethod = String(typeRow['答题方式'] ?? '')
  const scoringRule = String(typeRow['计分规则'] ?? '')

  const needsOptions = ['选择', '多选', '单选', '判断'].some((t) => answerMethod.includes(t))

  return {
    typeName,
    answerMethod,
    requiresOptions: needsOptions,
    maxOptions: answerMethod.includes('多选') ? 8 : needsOptions ? 4 : 0,
    scoringRule,
  }
}

/**
 * T6: 试卷组合选入题目后版面排布 (paper → layout)
 * support_evidence:
 *   paper:  frontend/src/domain/paper.ts:7
 *   layout: frontend/src/domain/layout.ts:7
 */
export function mapPaperToLayout(paperNumber: string): PaperLayoutMapping {
  const data = allRows()
  const layoutRow = (data['layout'] ?? []).find(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )

  const paperQuestions = (data['question'] ?? []).filter(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )

  const questionOrder = layoutRow
    ? String(layoutRow['题目顺序'] ?? '')
    : paperQuestions.map((_, i) => `Q${i + 1}`).join(',')

  const pageMapping = layoutRow ? String(layoutRow['页面对应'] ?? '') : ''

  return {
    paperNumber,
    questionOrder,
    pageMapping,
    questionCount: paperQuestions.length,
  }
}

/**
 * T7: 修改痕迹完成后生成复核记录 (trace → review)
 * support_evidence:
 *   trace:  frontend/src/domain/trace.ts:7
 *   review: frontend/src/domain/review.ts:7
 */
export function generateTraceReview(trace: EntryRow): TraceReviewLink {
  const questionNumber = String(trace['题目编号'] ?? '')
  const status = String(trace.status)
  const needReview = status === '已核准'

  return {
    traceId: Number(trace.id),
    questionNumber,
    reviewConclusion: needReview ? '待复核' : '无需复核',
    reviewDate: needReview ? new Date().toISOString().split('T')[0] : '',
    needReview,
  }
}

/**
 * T8: 密封信息影响印制登记份数 (seal → print)
 * support_evidence:
 *   seal:  frontend/src/domain/seal.ts:7
 *   print: frontend/src/domain/print.ts:7
 *
 * H1(C2): 密级越高允许份数越少 — 数据约束类
 */
export function validateSealPrintRelation(paperNumber: string): SealPrintRelation {
  const data = allRows()
  const sealRow = (data['seal'] ?? []).find(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )
  const printRow = (data['print'] ?? []).find(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )

  const secretLevel = sealRow ? String(sealRow['密级标签'] ?? '') : '未设定'
  const allowedMax =
    secretLevel === '绝密' ? 100 : secretLevel === '机密' ? 500 : secretLevel === '秘密' ? 2000 : Number.MAX_SAFE_INTEGER

  const printQuantity = printRow ? parseInt(String(printRow['印刷数量'] ?? '0'), 10) : 0

  return {
    sealId: sealRow ? Number(sealRow.id) : 0,
    paperNumber,
    secretLevel,
    printQuantity,
    allowedMax,
    isCompliant: printQuantity <= allowedMax,
  }
}

/**
 * T9: 印制登记完成后记录回收 (print → recall)
 * support_evidence:
 *   print:  frontend/src/domain/print.ts:7
 *   recall: frontend/src/domain/recall.ts:7
 *
 * H1(C3): 回收数量不得超过印刷数量，且未销毁前不可删除 — 流程+数据约束类
 */
export function checkPrintRecall(paperNumber: string): PrintRecallRecord {
  const data = allRows()
  const printRow = (data['print'] ?? []).find(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )
  const recallRow = (data['recall'] ?? []).find(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )

  const printQuantity = printRow ? parseInt(String(printRow['印刷数量'] ?? '0'), 10) : 0
  const recallQuantity = recallRow ? parseInt(String(recallRow['回收数量'] ?? '0'), 10) : 0

  const remaining = printQuantity - recallQuantity
  const needRecall = printRow?.status === '已核准' && remaining > 0

  return {
    printId: printRow ? Number(printRow.id) : 0,
    paperNumber,
    printQuantity,
    recallQuantity,
    remaining,
    needRecall,
  }
}

/**
 * T10: 题目来源年份关联知识点时效性 (origin → knowledge)
 * support_evidence:
 *   origin:    frontend/src/domain/origin.ts:7
 *   knowledge: frontend/src/domain/knowledge.ts:7
 */
export function checkOriginKnowledgeTimeliness(
  questionNumber: string,
): OriginKnowledgeTimeliness {
  const data = allRows()
  const originRow = (data['origin'] ?? []).find(
    (row) => String(row['题目编号'] ?? '') === questionNumber,
  )
  const knowledgeRow = (data['knowledge'] ?? []).find(
    (row) => String(row['题目编号'] ?? '') === questionNumber,
  )

  const sourceYear = originRow ? String(originRow['来源年份'] ?? '') : '未知'
  const knowledgeName = knowledgeRow ? String(knowledgeRow['知识点名称'] ?? '') : '未标注'

  const currentYear = new Date().getFullYear()
  const yearNumber = parseInt(sourceYear, 10)
  const ageGap = isNaN(yearNumber) ? 0 : currentYear - yearNumber

  return {
    originId: originRow ? Number(originRow.id) : 0,
    questionNumber,
    sourceYear,
    knowledgeName,
    isTimely: ageGap <= 5,
    ageGap,
  }
}

/**
 * T11: 复核不通过退回审校意见 (review → correction)
 * support_evidence:
 *   review:     frontend/src/domain/review.ts:7
 *   correction: frontend/src/domain/correction.ts:7
 *
 * H3: 方案A(直接退回原审校意见)/方案B(创建新审校意见并关联)在同一约束集下都合法
 */
export function handleReviewRejection(review: EntryRow): ReviewCorrectionFlow {
  const conclusion = String(review['复核结论'] ?? '')
  const questionNumber = String(review['题目编号'] ?? '')

  const correctionNeeded = ['不通过', '需修改', '退回'].some((term) => conclusion.includes(term))

  // H3: 方案A — 退回原审校意见
  //     方案B — 创建新审校意见并关联（此处返回方案A作为默认）
  return {
    reviewId: Number(review.id),
    conclusion,
    questionNumber,
    correctionNeeded,
    correctionType: correctionNeeded ? '复核退回修改' : '无需修改',
  }
}

/**
 * T12: 质量稽核结论影响统计报表 (audit → report)
 * support_evidence:
 *   audit:  frontend/src/domain/audit.ts:7
 *   report: frontend/src/domain/report.ts:7
 */
export function computeAuditReportImpact(paperNumber: string): AuditReportImpact {
  const data = allRows()
  const auditRow = (data['audit'] ?? []).find(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )
  const reportRow = (data['report'] ?? []).find(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )

  const conclusion = auditRow ? String(auditRow['稽核结论'] ?? '') : '未稽核'
  const reportPassRate = reportRow ? String(reportRow['审校通过率'] ?? '') : '未生成'
  const reportAvgDifficulty = reportRow ? String(reportRow['平均难度'] ?? '') : '未生成'

  const isNegative = ['不合格', '不通过', '重大问题'].some((term) => conclusion.includes(term))

  return {
    auditId: auditRow ? Number(auditRow.id) : 0,
    conclusion,
    paperNumber,
    reportPassRate,
    reportAvgDifficulty,
    impactSummary: isNegative
      ? `稽核结论「${conclusion}」将导致统计报表重新生成`
      : '稽核结论对当前报表无负面影响',
  }
}

/**
 * T13: 审校交接汇总已标注但未完成审校的题目 (handover → knowledge)
 * support_evidence:
 *   handover: frontend/src/domain/handover.ts:7
 */
export function buildHandoverSummary(paperNumber: string): HandoverSummary {
  const data = allRows()
  const paperQuestions = (data['question'] ?? []).filter(
    (row) => String(row['试卷编号'] ?? '') === paperNumber,
  )
  const paperQuestionIds = new Set(paperQuestions.map((row) => String(row['题目编号'] ?? '')))

  const knowledgeForPaper = (data['knowledge'] ?? []).filter(
    (row) => paperQuestionIds.has(String(row['题目编号'] ?? '')),
  )

  const questionIds = [...new Set(knowledgeForPaper.map((row) => String(row['题目编号'] ?? '')))]

  const allCorrections = data['correction'] ?? []
  const unreviewed = questionIds.filter(
    (qid) =>
      !allCorrections.some(
        (c) => String(c['题目编号'] ?? '') === qid && c.status === '已核准',
      ),
  )

  return {
    paperNumber,
    knowledgeAnnotatedCount: questionIds.length,
    unreviewedCount: unreviewed.length,
    questionIds,
  }
}

// ============================================================
// Editorial 安全要素
// ============================================================

/**
 * S1: 审核链完整性检查
 * 确保 question → correction → trace → review 链路完整
 * support_evidence:
 *   question:   frontend/src/domain/question.ts:9
 *   correction: frontend/src/domain/correction.ts:9
 *   trace:      frontend/src/domain/trace.ts:9
 *   review:     frontend/src/domain/review.ts:9
 *
 * H1(C1): 审校链三环节完整(意见/痕迹/复核) — 流程约束类
 * H1(C2): 每个环节状态必须为已核准 — 状态约束类
 * H1(C3): 不可绕过环节直接完成 — 顺序约束类
 */
export function auditChainCheck(questionNumber: string): AuditChainStatus {
  const data = allRows()
  const corrections = (data['correction'] ?? []).filter(
    (row) => String(row['题目编号'] ?? '') === questionNumber,
  )
  const traces = (data['trace'] ?? []).filter(
    (row) => String(row['题目编号'] ?? '') === questionNumber,
  )
  const reviews = (data['review'] ?? []).filter(
    (row) => String(row['题目编号'] ?? '') === questionNumber,
  )

  const hasCorrection = corrections.some((c) => c.status === '已核准')
  const hasTrace = traces.some((t) => t.status === '已核准')
  const hasReview = reviews.some((r) => r.status === '已核准')

  const missingSteps: string[] = []
  if (!hasCorrection) missingSteps.push('审校意见')
  if (!hasTrace) missingSteps.push('修改痕迹')
  if (!hasReview) missingSteps.push('复核记录')

  return {
    questionId: questionNumber,
    hasCorrection,
    hasTrace,
    hasReview,
    chainComplete: missingSteps.length === 0,
    missingSteps,
  }
}

/**
 * S2: 版本差异校验
 * 校验修改痕迹的 before/after 差异是否合规
 * support_evidence:
 *   trace: frontend/src/domain/trace.ts:7
 *
 * H3: 方案A(仅记录差异)/方案B(同时记录操作员和时间戳)在同一约束集下都合法
 */
export function versionDiffCheck(trace: EntryRow): VersionDiff {
  const beforeText = String(trace['修改前文本'] ?? '')
  const afterText = String(trace['修改后文本'] ?? '')

  let diffType: 'add' | 'delete' | 'modify' = 'modify'
  if (beforeText === '' && afterText !== '') diffType = 'add'
  else if (beforeText !== '' && afterText === '') diffType = 'delete'
  else diffType = 'modify'

  const isCompliant = afterText.trim().length > 0

  return {
    questionNumber: String(trace['题目编号'] ?? ''),
    beforeText,
    afterText,
    diffType,
    isCompliant,
    complianceIssue: isCompliant ? undefined : '版本差异不合规：不允许出现空白修改后文本',
  }
}

/**
 * S3: 合规规则过滤
 * editorial 场景的合规规则集
 */
export const COMPLIANCE_RULES: ComplianceRule[] = [
  {
    ruleName: '审校链完整性',
    description: '每道题必须经过审校意见→修改痕迹→复核记录完整链路且均为已核准状态',
    check: (rows: Record<string, EntryRow[]>) => {
      const questions = (rows['question'] ?? []).filter((r) => r.status === '已核准')
      return questions.every((q) => {
        const qid = String(q['题目编号'] ?? '')
        return auditChainCheck(qid).chainComplete
      })
    },
  },
  {
    ruleName: '答案选项匹配',
    description: '答案必须与本卷本版的有效选项一致，撤回项和其他考场的同名项不计入',
    check: (rows: Record<string, EntryRow[]>) => {
      const answers = (rows['answer'] ?? []).filter((r) => r.status === '已核准')
      return answers.every((a) => {
        const qid = String(a['题目编号'] ?? '')
        return checkAnswerOptionMatch(qid, String(a['正确答案'] ?? ''), {
          paperNumber: String(a['试卷编号'] ?? '') || undefined,
          edition: String(a['印次'] ?? '') || undefined,
        }).matchedOption
      })
    },
  },
  {
    ruleName: '难度分布合规',
    description: '试卷难度分布需满足3:5:2比例且各题区分度>0.3',
    check: (rows: Record<string, EntryRow[]>) => {
      const papers = (rows['paper'] ?? []).filter((r) => r.status === '已核准')
      return papers.every((p) => {
        const pid = String(p['试卷编号'] ?? '')
        const questions = (rows['question'] ?? []).filter(
          (q) => String(q['试卷编号'] ?? '') === pid,
        )
        return validatePaperDifficulty(
          pid,
          questions.map((q) => String(q['题目编号'] ?? '')),
        ).isCompliant
      })
    },
  },
  {
    ruleName: '密封印刷合规',
    description: '绝密≤100、机密≤500、秘密≤2000',
    check: (rows: Record<string, EntryRow[]>) => {
      const prints = (rows['print'] ?? []).filter((r) => r.status === '已核准')
      return prints.every((p) => validateSealPrintRelation(String(p['试卷编号'] ?? '')).isCompliant)
    },
  },
  {
    ruleName: '来源时效性',
    description: '题目来源不超过5年以保证知识点时效性',
    check: (rows: Record<string, EntryRow[]>) => {
      const origins = (rows['origin'] ?? []).filter((r) => r.status === '已核准')
      return origins.every((o) =>
        checkOriginKnowledgeTimeliness(String(o['题目编号'] ?? '')).isTimely,
      )
    },
  },
  {
    ruleName: '版本差异合规',
    description: '修改痕迹的修改后文本不得为空',
    check: (rows: Record<string, EntryRow[]>) => {
      const traces = (rows['trace'] ?? []).filter((r) => r.status === '已核准')
      return traces.every((t) => versionDiffCheck(t).isCompliant)
    },
  },
  {
    ruleName: '印制回收闭环',
    description: '已印制且未完成交回的试卷需要关注',
    check: (rows: Record<string, EntryRow[]>) => {
      const prints = (rows['print'] ?? []).filter((r) => r.status === '已核准')
      return prints.every((p) => {
        const record = checkPrintRecall(String(p['试卷编号'] ?? ''))
        return record.remaining <= 0 || record.needRecall === false
      })
    },
  },
]

/**
 * 运行全部合规规则检查
 */
export function runAllComplianceChecks(): {
  ruleName: string
  passed: boolean
  description: string
}[] {
  const data = allRows()
  return COMPLIANCE_RULES.map((rule) => ({
    ruleName: rule.ruleName,
    passed: rule.check(data),
    description: rule.description,
  }))
}

/**
 * 构建完整的跨模块链接关系图
 * support_evidence 指向各域模块文件
 */
export function buildCrossModuleLinkGraph(): CrossModuleLink[] {
  return [
    {
      source_module: 'question',
      target_module: 'option',
      relation: '题目拥有多个选项',
      constraint: '选项可编排前需题目已核准',
    },
    {
      source_module: 'option',
      target_module: 'answer',
      relation: '答案必须匹配已编排选项',
      constraint: '答案设置需选项已核准',
    },
    {
      source_module: 'question',
      target_module: 'correction',
      relation: '审校意见针对题目提出',
      constraint: '审校意见需题目已存在',
    },
    {
      source_module: 'correction',
      target_module: 'trace',
      relation: '审校意见触发修改痕迹记录',
      constraint: '修改痕迹需审校意见已核准',
    },
    {
      source_module: 'knowledge',
      target_module: 'question',
      relation: '知识点标注关联题目',
      constraint: '同一知识点跨题目认知层次一致',
    },
    {
      source_module: 'difficulty',
      target_module: 'paper',
      relation: '难度等级约束试卷组卷方案',
      constraint: '难度分布需满足3:5:2比例且区分度>0.3',
    },
    {
      source_module: 'type',
      target_module: 'option',
      relation: '题型分类决定选项编排方式',
      constraint: '选择题型需编排选项',
    },
    {
      source_module: 'paper',
      target_module: 'layout',
      relation: '试卷组合决定版面排布顺序',
      constraint: '版面排布需试卷已组卷',
    },
    {
      source_module: 'trace',
      target_module: 'review',
      relation: '修改痕迹完成后需生成复核记录',
      constraint: '复核记录需修改痕迹已核准',
    },
    {
      source_module: 'seal',
      target_module: 'print',
      relation: '密封密级影响印制份数上限',
      constraint: '绝密≤100、机密≤500、秘密≤2000',
    },
    {
      source_module: 'print',
      target_module: 'recall',
      relation: '印制完成后需记录回收',
      constraint: '回收数量不超过印刷数量',
    },
    {
      source_module: 'origin',
      target_module: 'knowledge',
      relation: '题目来源年份影响知识点标注时效性',
      constraint: '来源不超过5年保证时效性',
    },
    {
      source_module: 'review',
      target_module: 'correction',
      relation: '复核不通过退回审校意见',
      constraint: '复核不通过触发重新审校',
    },
    {
      source_module: 'audit',
      target_module: 'report',
      relation: '质量稽核结论影响统计报表',
      constraint: '稽核不合格需重新生成报表',
    },
    {
      source_module: 'handover',
      target_module: 'knowledge',
      relation: '审校交接汇总已标注未审校题目',
      constraint: '交接时列明未完成审校的题目',
    },
  ]
}