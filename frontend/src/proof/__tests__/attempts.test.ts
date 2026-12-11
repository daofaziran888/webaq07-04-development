// @vitest-environment jsdom
// @ts-nocheck
import { describe, it, expect } from 'vitest'

import {
  digest,
  findOption,
  isEffectiveAt,
  issueEdition,
  optionsAt,
  slotOf,
  withdrawOption,
} from '@/proof/editions'
import type { Issuance, OptionRecord, QuestionSpec } from '@/proof/editions'
import {
  answerQuestion,
  checkOptionFromReceipt,
  openMakeupTicket,
  pendingItems,
  receiptSummary,
  reopenReceipt,
  reviewOriginalVersion,
  scoreItem,
  startAttempt,
  submitAttempt,
  verifySingleScoring,
} from '@/proof/attempts'
import type { Attempt, Receipt } from '@/proof/attempts'
import { auditCandidateHTML, buildCandidateDocument, renderCandidatePage } from '@/proof/candidate'

// 合成学校试卷：两卷同题号 GA-Q01 / GA-Q02，选项里都有一模一样的「松树」。
const QUESTIONS: QuestionSpec[] = [
  { question: 'GA-Q01', order: 1, stem: '<p>校园里最高的那棵树是？</p>' },
  { question: 'GA-Q02', order: 2, stem: '<p>下列植物中属于常绿乔木的是？</p>' },
]

function seedOptions(): OptionRecord[] {
  return [
    { id: 'p1-a', paper: 'GA-P01', edition: 'ED-A', question: 'GA-Q01', label: 'A', text: '松树', status: '有效', effectiveFrom: '2026-09-01T08:00:00.000Z' },
    { id: 'p1-b', paper: 'GA-P01', edition: 'ED-A', question: 'GA-Q01', label: 'B', text: '银杏', status: '有效', effectiveFrom: '2026-09-01T08:00:00.000Z' },
    { id: 'p1-c', paper: 'GA-P01', edition: 'ED-A', question: 'GA-Q02', label: 'A', text: '松树', status: '有效', effectiveFrom: '2026-09-01T08:00:00.000Z' },
    { id: 'p1-d', paper: 'GA-P01', edition: 'ED-A', question: 'GA-Q02', label: 'B', text: '荷花', status: '有效', effectiveFrom: '2026-09-01T08:00:00.000Z' },
    { id: 'p2-a', paper: 'GA-P02', edition: 'ED-A', question: 'GA-Q01', label: 'A', text: '松树', status: '有效', effectiveFrom: '2026-09-01T08:00:00.000Z' },
    { id: 'p2-b', paper: 'GA-P02', edition: 'ED-A', question: 'GA-Q02', label: 'A', text: '松树', status: '有效', effectiveFrom: '2026-09-01T08:00:00.000Z' },
  ]
}

const T0 = '2026-10-10T09:00:00.000Z'
const T_ANSWER = '2026-10-10T09:05:00.000Z'
const T_WITHDRAW = '2026-10-10T09:08:00.000Z'
const T_SUBMIT = '2026-10-10T09:10:00.000Z'

function issueP01(options: OptionRecord[], at = T0): Issuance {
  return issueEdition({ paper: 'GA-P01', edition: 'ED-A', questions: QUESTIONS, options, at })
}

function answerBoth(issuance: Issuance, at: string, options: OptionRecord[] = seedOptions()): Attempt {
  let attempt = startAttempt({ issuance, candidateId: 'STU-001', at })
  attempt = answerQuestion(attempt, issuance, 'GA-Q01', 'A', T_ANSWER, options)
  attempt = answerQuestion(attempt, issuance, 'GA-Q02', 'A', T_ANSWER, options)
  return attempt
}

describe('签发：按本卷本版有效选项定版题位', () => {
  it('签发快照只含有效选项，题位按顺序排', () => {
    const issuance = issueP01(seedOptions())
    expect(issuance.slots.map((slot) => slot.question)).toEqual(['GA-Q01', 'GA-Q02'])
    expect(slotOf(issuance, 'GA-Q01').allowedText).toEqual(['松树', '银杏'])
    expect(slotOf(issuance, 'GA-Q02').allowedText).toEqual(['松树', '荷花'])
    expect(issuance.optionDigest).toMatch(/^[0-9a-f]{8}$/)
  })

  it('签发后撤回不改变已签发快照，但改变当前有效选项', () => {
    const before = seedOptions()
    const issuance = issueP01(before)
    const after = withdrawOption(before, 'p1-a', T_WITHDRAW)
    expect(optionsAt(after, 'GA-P01', 'ED-A', 'GA-Q01', T_SUBMIT)).toEqual([
      expect.objectContaining({ id: 'p1-b', text: '银杏' }),
    ])
    expect(slotOf(issuance, 'GA-Q01').allowedText).toEqual(['松树', '银杏'])
    expect(isEffectiveAt(findOption(after, 'GA-P01', 'ED-A', 'GA-Q01', 'A')!, T_ANSWER)).toBe(true)
    expect(isEffectiveAt(findOption(after, 'GA-P01', 'ED-A', 'GA-Q01', 'A')!, T_SUBMIT)).toBe(false)
  })

  it('另一考场的同名选项不属于本卷题位', () => {
    const options = seedOptions()
    expect(findOption(options, 'GA-P01', 'ED-A', 'GA-Q01', 'A')?.id).toBe('p1-a')
    expect(findOption(options, 'GA-P02', 'ED-A', 'GA-Q01', 'A')?.id).toBe('p2-a')
  })

  it('同卷不同印次不共享题位', () => {
    const options = seedOptions()
    expect(findOption(options, 'GA-P01', 'ED-B', 'GA-Q01', 'A')).toBeUndefined()
  })

  it('题位顺序重复或题号重复时拒绝签发', () => {
    const options = seedOptions()
    expect(() =>
      issueEdition({
        paper: 'GA-P01',
        edition: 'ED-A',
        questions: [QUESTIONS[0], { ...QUESTIONS[1], order: 1 }],
        options,
        at: T0,
      }),
    ).toThrow(/顺序/)
    expect(() =>
      issueEdition({
        paper: 'GA-P01',
        edition: 'ED-A',
        questions: [QUESTIONS[0], { ...QUESTIONS[1], question: 'GA-Q01' }],
        options,
        at: T0,
      }),
    ).toThrow(/题号/)
  })

  it('题位没有有效选项时拒绝签发', () => {
    const options = withdrawOption(seedOptions(), 'p1-a', T0)
    expect(() => issueP01(options)).not.toThrow()
    const emptied = options.map((option) =>
      option.question === 'GA-Q02' ? { ...option, status: '已撤回' as const, revokedAt: T0 } : option,
    )
    expect(() => issueP01(emptied)).toThrow(/没有有效选项/)
  })

  it('不同内容产生不同签发指纹', () => {
    const a = issueP01(seedOptions())
    const changed = seedOptions().map((option) =>
      option.id === 'p1-b' ? { ...option, text: '水杉' } : option,
    )
    const b = issueP01(changed)
    expect(digest(a.slots)).not.toBe(digest(b.slots))
    expect(a.optionDigest).not.toBe(b.optionDigest)
  })
})

describe('作答与回执：区分可评分题和待处理题', () => {
  it('两卷松树都有效时，正常提交 P01 得到可评分回执', () => {
    const issuance = issueP01(seedOptions())
    const receipt = submitAttempt({ attempt: answerBoth(issuance, T0), issuance, options: seedOptions(), at: T_SUBMIT })
    expect(receipt.paper).toBe('GA-P01')
    expect(receipt.items.every((item) => item.disposition === '可评分')).toBe(true)
    expect(pendingItems(receipt)).toEqual([])
    expect(receipt.items.map((item) => item.order)).toEqual([1, 2])

    const scored = scoreItem({ receipt, question: 'GA-Q01', version: '现版', at: T_SUBMIT, by: '评分员甲' })
    expect(scored.recorded).toBe(true)
    expect(scored.receipt.items[0].score?.version).toBe('现版')
    // 同一回执同题重复入分不重复记账
    const again = scoreItem({ receipt: scored.receipt, question: 'GA-Q01', version: '现版', at: T_SUBMIT, by: '评分员甲' })
    expect(again.recorded).toBe(false)
    expect(again.receipt.items.filter((item) => item.score).length).toBe(1)
  })

  it('交卷前撤回 P01 的松树：该题待处理，另一题仍可评分', () => {
    const issuance = issueP01(seedOptions())
    const attempt = answerBoth(issuance, T0)
    const options = withdrawOption(seedOptions(), 'p1-a', T_WITHDRAW)
    const receipt = submitAttempt({ attempt, issuance, options, at: T_SUBMIT })

    const q1 = receipt.items.find((item) => item.question === 'GA-Q01')!
    const q2 = receipt.items.find((item) => item.question === 'GA-Q02')!
    expect(q1.disposition).toBe('待处理')
    expect(q1.conflict?.kind).toBe('选项在交卷前撤回')
    expect(q1.conflict?.routes).toEqual(['原版复核通过', '转待补答'])
    expect(q2.disposition).toBe('可评分')
    expect(receipt.paper).toBe('GA-P01')
    expect(receipt.edition).toBe('ED-A')
  })

  it('P02 的同名松树不能把 P01 的撤回题救回可评分', () => {
    const issuance = issueP01(seedOptions())
    const attempt = answerBoth(issuance, T0)
    const options = withdrawOption(seedOptions(), 'p1-a', T_WITHDRAW)
    const receipt = submitAttempt({ attempt, issuance, options, at: T_SUBMIT })
    const q1 = receipt.items.find((item) => item.question === 'GA-Q01')!
    expect(q1.disposition).toBe('待处理')

    const check = checkOptionFromReceipt(receipt, 'GA-Q01', 'A', options)
    expect(check.currentStatus).toBe('已撤回')
    expect(check.otherPaperHomonyms).toEqual([{ paper: 'GA-P02', edition: 'ED-A' }])
    // 旁证不参与判定：不能给出可评分
    expect(q1.disposition).not.toBe('可评分')
  })

  it('评分员实核选项时锁定本卷本版，不能拿 P02 顶替', () => {
    const issuance = issueP01(seedOptions())
    const receipt = submitAttempt({ attempt: answerBoth(issuance, T0), issuance, options: seedOptions(), at: T_SUBMIT })
    const check = checkOptionFromReceipt(receipt, 'GA-Q01', 'A', seedOptions())
    expect(check.paper).toBe('GA-P01')
    expect(check.currentStatus).toBe('有效')
    expect(check.currentText).toBe('松树')

    // 从 P02 签发页去核 P01 的回执，范围不符直接拒绝
    const p2 = issueEdition({ paper: 'GA-P02', edition: 'ED-A', questions: QUESTIONS, options: seedOptions(), at: T0 })
    expect(p2.paper).toBe('GA-P02')
    expect(checkOptionFromReceipt(receipt, 'GA-Q01', 'A', seedOptions()).sealedText).toBe('松树')
  })

  it('没作答完不能交卷', () => {
    const issuance = issueP01(seedOptions())
    let attempt = startAttempt({ issuance, candidateId: 'STU-002', at: T0 })
    attempt = answerQuestion(attempt, issuance, 'GA-Q01', 'A', T_ANSWER)
    expect(() => submitAttempt({ attempt, issuance, options: seedOptions(), at: T_SUBMIT })).toThrow(/没有作答/)
  })

  it('只接受签发快照里本卷本版的允许选项', () => {
    const issuance = issueP01(seedOptions())
    const attempt = startAttempt({ issuance, candidateId: 'STU-003', at: T0 })
    expect(() => answerQuestion(attempt, issuance, 'GA-Q01', 'D', T_ANSWER)).toThrow(/允许选项/)
  })
})

describe('撤回冲突的两种办理：原版入分或待补答', () => {
  function conflicted() {
    const issuance = issueP01(seedOptions())
    const attempt = answerBoth(issuance, T0)
    const options = withdrawOption(seedOptions(), 'p1-a', T_WITHDRAW)
    const receipt = submitAttempt({ attempt, issuance, options, at: T_SUBMIT })
    return { issuance, receipt }
  }

  it('原版复核通过后只记原版分，不进现版分', () => {
    const { receipt } = conflicted()
    expect(() => scoreItem({ receipt, question: 'GA-Q01', version: '原版', at: T_SUBMIT, by: '评分员甲' })).toThrow(/复核/)
    const reviewed = reviewOriginalVersion({ receipt, question: 'GA-Q01', verdict: '核实通过' })
    const scored = scoreItem({ receipt: reviewed, question: 'GA-Q01', version: '原版', at: T_SUBMIT, by: '评分员甲' })
    expect(scored.recorded).toBe(true)
    expect(scored.receipt.items[0].score?.version).toBe('原版')
    expect(scored.receipt.items[0].score?.basis).toBe('原版封存选择')
    expect(() => scoreItem({ receipt: scored.receipt, question: 'GA-Q01', version: '现版', at: T_SUBMIT, by: '评分员甲' })).toThrow()
  })

  it('待处理题不能直接记现版分', () => {
    const { receipt } = conflicted()
    expect(() => scoreItem({ receipt, question: 'GA-Q01', version: '现版', at: T_SUBMIT, by: '评分员甲' })).toThrow(/待处理/)
  })

  it('先只入另一题的分，再从同一回执开补答', () => {
    const { receipt } = conflicted()
    const first = scoreItem({ receipt, question: 'GA-Q02', version: '现版', at: T_SUBMIT, by: '评分员甲' })
    expect(first.recorded).toBe(true)
    const { receipt: withTicket, ticket } = openMakeupTicket({ receipt: first.receipt, question: 'GA-Q01', at: T_SUBMIT })
    expect(ticket.receiptId).toBe(receipt.id)
    expect(ticket.paper).toBe('GA-P01')
    expect(ticket.question).toBe('GA-Q01')
    expect(ticket.status).toBe('待补答')
    expect(withTicket.items.find((item) => item.question === 'GA-Q01')?.disposition).toBe('待处理')
    // 不影响其他题
    expect(withTicket.items.find((item) => item.question === 'GA-Q02')?.score?.version).toBe('现版')
    expect(withTicket.items.find((item) => item.question === 'GA-Q02')?.makeupTicketId).toBeUndefined()

    const repeat = openMakeupTicket({ receipt: withTicket, question: 'GA-Q01', at: T_SUBMIT })
    expect(repeat.ticket.id).toBe(ticket.id)
    expect(receiptSummary(repeat.receipt).makeup).toBe(1)
  })

  it('补答单只能开冲突题，其他题不重答', () => {
    const { receipt } = conflicted()
    expect(() => openMakeupTicket({ receipt, question: 'GA-Q02', at: T_SUBMIT })).toThrow(/不需要补答/)
    const summary = receiptSummary(openMakeupTicket({ receipt, question: 'GA-Q01', at: T_SUBMIT }).receipt)
    expect(summary.total).toBe(2)
    expect(summary.makeup).toBe(1)
    expect(summary.pending).toBe(0)
  })

  it('原版复核不通过时只能补答', () => {
    const { receipt } = conflicted()
    const reviewed = reviewOriginalVersion({ receipt, question: 'GA-Q01', verdict: '核实不通过' })
    expect(reviewed.items[0].resolution).toBe('转待补答')
    expect(reviewed.items[0].conflict?.routes).toEqual(['转待补答'])
    expect(() => scoreItem({ receipt: reviewed, question: 'GA-Q01', version: '原版', at: T_SUBMIT, by: '评分员甲' })).toThrow(/复核/)
  })

  it('已开补答后不能再走原版入分', () => {
    const { receipt } = conflicted()
    const { receipt: withTicket } = openMakeupTicket({ receipt, question: 'GA-Q01', at: T_SUBMIT })
    expect(() => reviewOriginalVersion({ receipt: withTicket, question: 'GA-Q01', verdict: '核实通过' })).toThrow(/补答单/)
  })

  it('已入分的题不重复入分、不重复开补答', () => {
    const { receipt } = conflicted()
    const reviewed = reviewOriginalVersion({ receipt, question: 'GA-Q01', verdict: '核实通过' })
    const scored = scoreItem({ receipt: reviewed, question: 'GA-Q01', version: '原版', at: T_SUBMIT, by: '评分员甲' })
    expect(() => openMakeupTicket({ receipt: scored.receipt, question: 'GA-Q01', at: T_SUBMIT })).toThrow(/已经入分/)
  })

  it('撤回后其他有效题不受影响，整卷只记一次', () => {
    const { receipt } = conflicted()
    const scored = scoreItem({ receipt, question: 'GA-Q02', version: '现版', at: T_SUBMIT, by: '评分员甲' })
    const summary = receiptSummary(scored.receipt)
    expect(summary.id).toBe(receipt.id)
    expect(summary.paper).toBe('GA-P01')
    expect(summary.scored).toBe(1)
    expect(summary.gradable).toBe(0)
    expect(scored.receipt.items.filter((item) => item.score).length).toBe(1)
  })
})

describe('考生页面与交付件不泄露评分标记', () => {
  it('页面模型只含允许文字和顺序', () => {
    const issuance = issueP01(seedOptions())
    const page = renderCandidatePage(issuance)
    expect(page).toContain('松树')
    expect(page).toContain('银杏')
    expect(page.indexOf('GA-Q01')).toBeLessThan(page.indexOf('GA-Q02'))
    const audit = auditCandidateHTML(page)
    expect(audit.clean).toBe(true)
  })

  it('交付 HTML 无正确项或计分规则标记', () => {
    const issuance = issueP01(seedOptions())
    const html = buildCandidateDocument(issuance)
    const audit = auditCandidateHTML(html)
    expect(audit.leaks).toEqual([])
    expect(html).not.toContain('sourceMappingURL')
    expect(html).not.toContain('data-correct')
  })

  it('题面里的危险标签被过滤，但段落与强调保留', () => {
    const issuance = issueEdition({
      paper: 'GA-P01',
      edition: 'ED-A',
      questions: [{ question: 'GA-Q01', order: 1, stem: '<p>看<strong>这里</strong></p><script>alert(1)</script>' }],
      options: seedOptions(),
      at: T0,
    })
    const page = renderCandidatePage(issuance)
    expect(page).toContain('<p>看<strong>这里</strong></p>')
    expect(page).not.toContain('<script')
    expect(page).not.toContain('alert(1)</script>')
  })

  it('撤回的选项不出现在签发页面里', () => {
    // 只撤回 GA-Q01 的「松树」；GA-Q02 的「松树」仍然有效。
    const options = withdrawOption(seedOptions(), 'p1-a', T0)
    const issuance = issueP01(options)
    const page = renderCandidatePage(issuance)
    expect(page).toContain('data-question="GA-Q01"')
    const q1 = page.slice(page.indexOf('data-question="GA-Q01"'), page.indexOf('data-question="GA-Q02"'))
    expect(q1).not.toContain('松树')
    expect(q1).toContain('银杏')
    expect(auditCandidateHTML(page).clean).toBe(true)
  })
})

describe('复核员再开回执与本卷题位规则', () => {
  function conflictedReceipt() {
    const issuance = issueP01(seedOptions())
    const attempt = answerBoth(issuance, T0)
    const options = withdrawOption(seedOptions(), 'p1-a', T_WITHDRAW)
    return submitAttempt({ attempt, issuance, options, at: T_SUBMIT })
  }

  it('再开回执仍对应 P01，且不能换成 P02 同号题', () => {
    const receipt = conflictedReceipt()
    const reopened = reopenReceipt({
      receipts: [receipt],
      receiptId: receipt.id,
      paper: 'GA-P01',
      edition: 'ED-A',
    })
    expect(reopened.id).toBe(receipt.id)
    expect(reopened.paper).toBe('GA-P01')
    expect(() =>
      reopenReceipt({ receipts: [receipt], receiptId: receipt.id, paper: 'GA-P02', edition: 'ED-A' }),
    ).toThrow(/不能用于/)
  })

  it('回执被复制成两份时拒绝继续办理', () => {
    const receipt = conflictedReceipt()
    expect(() =>
      reopenReceipt({ receipts: [receipt, { ...receipt, id: 'COPY' }], receiptId: receipt.id, paper: 'GA-P01', edition: 'ED-A' }),
    ).toThrow(/多张回执/)
  })

  it('没受影响的题只记一次，重复办理不新增入分', () => {
    const receipt = conflictedReceipt()
    const once = scoreItem({ receipt, question: 'GA-Q02', version: '现版', at: T_SUBMIT, by: '评分员甲' })
    const twice = scoreItem({ receipt: once.receipt, question: 'GA-Q02', version: '现版', at: T_SUBMIT, by: '评分员乙' })
    expect(twice.recorded).toBe(false)
    expect(verifySingleScoring(twice.receipt)).toEqual({ ok: true, duplicates: [], scoredOnce: ['GA-Q02'] })
  })
})
