/**
 * 考生作答、交卷回执与评分办理。
 *
 * 一条铁律：任何查选项都必须带 paper + edition（并通过签发凭据的 issuanceId 校验）。
 * 另一考场同号题的同名选项永远不能被当作本卷题位的有效选项。
 */

import {
  assertIssuanceScope,
  digest,
  findOption,
  isEffectiveAt,
  scopeMatches,
  slotOf,
} from './editions'
import type { Issuance, OptionRecord } from './editions'

export type ChoiceDisposition = '可评分' | '待处理'
export type Resolution = '原版复核通过' | '转待补答'
export type ScoreVersion = '现版' | '原版'

export interface SealedChoice {
  question: string
  order: number
  label: string
  text: string
  /** 考生点选该选项的时刻。 */
  sealedAt: string
  /** 点选时该选项在本卷本版是否有效（封存资格）。 */
  effectiveAtSelection: boolean
  effectiveFrom: string
  revokedAt?: string
}

export interface Attempt {
  id: string
  issuanceId: string
  paper: string
  edition: string
  candidateId: string
  startedAt: string
  status: '作答中' | '已交卷'
  choices: SealedChoice[]
}

export interface ChoiceConflict {
  kind: '选项在交卷前撤回'
  revokedAt: string
  detail: string
  routes: Resolution[]
}

export interface ChoiceScore {
  version: ScoreVersion
  recordedAt: string
  recordedBy: string
  /** 入分依据：现版有效选项或原版复核通过的封存选择。 */
  basis: '现版有效选项' | '原版封存选择'
}

export interface ReceiptItem {
  question: string
  order: number
  label: string
  text: string
  disposition: ChoiceDisposition
  conflict?: ChoiceConflict
  resolution?: Resolution
  score?: ChoiceScore
  makeupTicketId?: string
}

export interface Receipt {
  id: string
  attemptId: string
  issuanceId: string
  paper: string
  edition: string
  optionDigest: string
  candidateId: string
  submittedAt: string
  items: ReceiptItem[]
}

export interface MakeupTicket {
  id: string
  receiptId: string
  attemptId: string
  paper: string
  edition: string
  question: string
  order: number
  reason: string
  createdAt: string
  status: '待补答'
}

export interface OptionCheck {
  receiptId: string
  paper: string
  edition: string
  question: string
  label: string
  sealedText: string
  currentStatus: '有效' | '已撤回' | '本卷本版无此项'
  currentText?: string
  otherPaperHomonyms: { paper: string; edition: string }[]
}

function sameQuestion(left: string, right: string): boolean {
  return left.trim() === right.trim()
}

function issueId(paper: string, edition: string, candidateId: string, at: string): string {
  return `ATT-${paper}-${edition}-${digest({ candidateId, at })}`
}

export function startAttempt(input: {
  issuance: Issuance
  candidateId: string
  at: string
}): Attempt {
  const { issuance } = input
  return {
    id: issueId(issuance.paper, issuance.edition, input.candidateId, input.at),
    issuanceId: issuance.id,
    paper: issuance.paper,
    edition: issuance.edition,
    candidateId: input.candidateId,
    startedAt: input.at,
    status: '作答中',
    choices: [],
  }
}

/**
 * 作答：只接受签发快照里本卷本版允许的选项编号。
 * 同名不同题、同号不同卷都不接受，避免回执记到别人的题位。
 */
export function answerQuestion(
  attempt: Attempt,
  issuance: Issuance,
  question: string,
  label: string,
  at: string,
  options?: OptionRecord[],
): Attempt {
  if (attempt.status === '已交卷') throw new Error('本卷已交卷，不能再改选')
  if (attempt.issuanceId !== issuance.id) throw new Error('作答与签发凭据不是同一版')
  const slot = slotOf(issuance, question)
  const option = slot.options.find((item) => item.label.trim() === label.trim())
  if (!option) throw new Error(`第 ${slot.order} 题没有「${label}」这个允许选项`)
  // 封存资格以点选当时本卷本版的有效性为准，而不是以交卷时为准。
  const record = options
    ? findOption(options, attempt.paper, attempt.edition, question, option.label)
    : undefined
  const effectiveAtSelection = record ? isEffectiveAt(record, at) : at >= issuance.issuedAt
  const choice: SealedChoice = {
    question: slot.question,
    order: slot.order,
    label: option.label,
    text: option.text,
    sealedAt: at,
    effectiveAtSelection,
    effectiveFrom: record?.effectiveFrom ?? issuance.issuedAt,
    revokedAt: record?.revokedAt,
  }
  const choices = attempt.choices.filter((item) => !sameQuestion(item.question, question))
  choices.push(choice)
  choices.sort((left, right) => left.order - right.order)
  return { ...attempt, choices }
}

/** 交卷：按本卷本版当前有效选项核验，逐题给出「可评分 / 待处理」。 */
export function submitAttempt(input: {
  attempt: Attempt
  issuance: Issuance
  options: OptionRecord[]
  at: string
}): Receipt {
  const { attempt, issuance, options } = input
  if (attempt.status === '已交卷') throw new Error('本卷已经交卷')
  assertIssuanceScope(issuance, attempt.paper, attempt.edition)
  if (attempt.issuanceId !== issuance.id) throw new Error('作答与签发凭据不是同一版')
  if (attempt.choices.length !== issuance.slots.length) {
    throw new Error('还有题位没有作答，不能交卷')
  }

  const items: ReceiptItem[] = issuance.slots.map((slot) => {
    const choice = attempt.choices.find((item) => sameQuestion(item.question, slot.question))
    if (!choice) throw new Error(`第 ${slot.order} 题没有作答，不能交卷`)

    // 只在本卷本版里按题号+编号找选项；另一考场的同名选项不参与。
    const option = findOption(options, attempt.paper, attempt.edition, slot.question, choice.label)

    if (!option) {
      return {
        question: slot.question,
        order: slot.order,
        label: choice.label,
        text: choice.text,
        disposition: '待处理',
        conflict: {
          kind: '选项在交卷前撤回',
          revokedAt: input.at,
          detail: `本卷本版已没有「${choice.label} ${choice.text}」这个选项，封存选择不能直接入现版分`,
          routes: ['转待补答'],
        },
      }
    }

    const effectiveNow = isEffectiveAt(option, input.at)
    const revokedBeforeSubmit = Boolean(option.revokedAt && option.revokedAt <= input.at)

    if (effectiveNow) {
      return {
        question: slot.question,
        order: slot.order,
        label: choice.label,
        text: choice.text,
        disposition: '可评分',
      }
    }

    if (
      revokedBeforeSubmit
      && choice.effectiveAtSelection
      && choice.sealedAt <= option.revokedAt!
    ) {
      return {
        question: slot.question,
        order: slot.order,
        label: choice.label,
        text: choice.text,
        disposition: '待处理',
        conflict: {
          kind: '选项在交卷前撤回',
          revokedAt: option.revokedAt!,
          detail: `考生作答时「${choice.text}」在本卷本版有效，交卷前被撤回；可先复核原版后入原版分，或列待补答`,
          routes: ['原版复核通过', '转待补答'],
        },
      }
    }

    return {
      question: slot.question,
      order: slot.order,
      label: choice.label,
      text: choice.text,
      disposition: '待处理',
      conflict: {
        kind: '选项在交卷前撤回',
        revokedAt: option.revokedAt ?? input.at,
        detail: `封存选择在作答时已不具备本卷本版资格，只能列待补答`,
        routes: ['转待补答'],
      },
    }
  })

  const receipt: Receipt = {
    id: `RCPT-${attempt.paper}-${attempt.edition}-${digest({ attempt: attempt.id, at: input.at, items })}`,
    attemptId: attempt.id,
    issuanceId: issuance.id,
    paper: issuance.paper,
    edition: issuance.edition,
    optionDigest: issuance.optionDigest,
    candidateId: attempt.candidateId,
    submittedAt: input.at,
    items,
  }
  return receipt
}

export function receiptItemsInOrder(receipt: Receipt): ReceiptItem[] {
  return [...receipt.items].sort((left, right) => left.order - right.order)
}

export function gradableItems(receipt: Receipt): ReceiptItem[] {
  return receiptItemsInOrder(receipt).filter((item) => item.disposition === '可评分' && !item.score)
}

export function pendingItems(receipt: Receipt): ReceiptItem[] {
  return receiptItemsInOrder(receipt).filter((item) => item.disposition === '待处理')
}

function itemOf(receipt: Receipt, question: string): ReceiptItem {
  const item = receipt.items.find((entry) => sameQuestion(entry.question, question))
  if (!item) throw new Error(`回执 ${receipt.id} 里没有题位 ${question}`)
  return item
}

function replaceItem(receipt: Receipt, next: ReceiptItem): Receipt {
  return { ...receipt, items: receipt.items.map((item) => (sameQuestion(item.question, next.question) ? next : item)) }
}

/**
 * 评分员凭回执实核选项：范围锁死在回执的 paper + edition。
 * 其他考场出现同号题的同名文字，只列为旁证，绝不用于判定。
 */
export function checkOptionFromReceipt(
  receipt: Receipt,
  question: string,
  label: string,
  options: OptionRecord[],
): OptionCheck {
  const item = itemOf(receipt, question)
  const scoped = findOption(options, receipt.paper, receipt.edition, question, label)
  const homonyms = options
    .filter(
      (option) =>
        option.label.trim() === label.trim()
        && sameQuestion(option.question, question)
        && !scopeMatches(option, receipt.paper, receipt.edition),
    )
    .map((option) => ({ paper: option.paper, edition: option.edition }))

  let currentStatus: OptionCheck['currentStatus'] = '本卷本版无此项'
  if (scoped) currentStatus = isEffectiveAt(scoped, new Date().toISOString()) ? '有效' : '已撤回'

  return {
    receiptId: receipt.id,
    paper: receipt.paper,
    edition: receipt.edition,
    question: item.question,
    label,
    sealedText: item.text,
    currentStatus,
    currentText: scoped?.text,
    otherPaperHomonyms: homonyms,
  }
}

/**
 * 入分。现版分只能来自「可评分」题；原版分只能来自冲突题且必须已「原版复核通过」。
 * 同一回执同一题只记一次，重复办理返回原记录。
 */
export function scoreItem(input: {
  receipt: Receipt
  question: string
  version: ScoreVersion
  at: string
  by: string
}): { receipt: Receipt; recorded: boolean } {
  const item = itemOf(input.receipt, input.question)
  if (item.score) {
    if (item.score.version === input.version) return { receipt: input.receipt, recorded: false }
    throw new Error(`该题已按${item.score.version}入分，不能改记为${input.version}分`)
  }

  if (input.version === '现版') {
    if (item.disposition !== '可评分') {
      throw new Error('待处理题不能记入现版分，先办理原版复核或转待补答')
    }
  } else {
    if (!item.conflict) throw new Error('只有交卷冲突题才可能入原版分')
    if (item.resolution !== '原版复核通过') {
      throw new Error('原版入分前必须先在原版复核这一题并核实通过')
    }
  }

  const scored: ReceiptItem = {
    ...item,
    score: {
      version: input.version,
      recordedAt: input.at,
      recordedBy: input.by,
      basis: input.version === '原版' ? '原版封存选择' : '现版有效选项',
    },
  }
  return { receipt: replaceItem(input.receipt, scored), recorded: true }
}

/** 原版复核：核实封存选择及其当时资格。核实通过只放开「原版分」，不改现版分。 */
export function reviewOriginalVersion(input: {
  receipt: Receipt
  question: string
  verdict: '核实通过' | '核实不通过'
}): Receipt {
  const item = itemOf(input.receipt, input.question)
  if (!item.conflict) throw new Error('该题没有需要原版复核的撤回冲突')
  if (item.score) throw new Error('该题已经入分，不能重复复核')
  if (item.makeupTicketId) throw new Error('该题已从本回执开立补答单，不能再走原版入分')
  if (input.verdict === '核实通过') {
    return replaceItem(input.receipt, { ...item, resolution: '原版复核通过' })
  }
  return replaceItem(input.receipt, {
    ...item,
    resolution: '转待补答',
    conflict: {
      ...item.conflict,
      detail: `${item.conflict.detail}；原版复核未通过，只能补答`,
      routes: ['转待补答'],
    },
  })
}

/**
 * 从同一回执开补答单：只包含这一道冲突题，其他已有效提交的题不重答。
 * 重复开单返回同一张单。
 */
export function openMakeupTicket(input: {
  receipt: Receipt
  question: string
  at: string
}): { receipt: Receipt; ticket: MakeupTicket } {
  const item = itemOf(input.receipt, input.question)
  if (!item.conflict) throw new Error('该题没有撤回冲突，不需要补答')
  if (item.score) throw new Error('该题已经入分，不能重开补答')
  if (item.resolution === '原版复核通过') throw new Error('该题已按原版复核办理，不能再列补答')

  const existingId = item.makeupTicketId
  const ticketId = existingId ?? `MKP-${input.receipt.paper}-${input.receipt.edition}-${digest({
    receipt: input.receipt.id,
    question: item.question,
  })}`

  const ticket: MakeupTicket = {
    id: ticketId,
    receiptId: input.receipt.id,
    attemptId: input.receipt.attemptId,
    paper: input.receipt.paper,
    edition: input.receipt.edition,
    question: item.question,
    order: item.order,
    reason: item.conflict.detail,
    createdAt: input.at,
    status: '待补答',
  }
  const next: ReceiptItem = {
    ...item,
    resolution: '转待补答',
    makeupTicketId: ticketId,
  }
  return { receipt: replaceItem(input.receipt, next), ticket }
}

/** 复核员再开回执：题位、回执归属与已入分记录都应保持原样且不重复。 */
export function reopenReceipt(input: {
  receipts: Receipt[]
  receiptId: string
  paper: string
  edition: string
}): Receipt {
  const receipt = input.receipts.find((entry) => entry.id === input.receiptId)
  if (!receipt) throw new Error(`找不到回执 ${input.receiptId}`)
  assertIssuanceScope(
    { paper: receipt.paper, edition: receipt.edition } as Issuance,
    input.paper,
    input.edition,
  )
  const sameAttempt = input.receipts.filter((entry) => entry.attemptId === receipt.attemptId)
  if (sameAttempt.length !== 1) throw new Error('同一份作答出现多张回执，不能继续办理')
  return receipt
}

/** 核对回执没有被重复计分：同一题位只允许一条入分记录。 */
export function verifySingleScoring(receipt: Receipt): {
  ok: boolean
  duplicates: string[]
  scoredOnce: string[]
} {
  const seen = new Map<string, number>()
  for (const item of receipt.items) {
    if (!item.score) continue
    seen.set(item.question, (seen.get(item.question) ?? 0) + 1)
  }
  const duplicates = [...seen.entries()]
    .filter(([, count]) => count > 1)
    .map(([question]) => question)
  return {
    ok: duplicates.length === 0,
    duplicates,
    scoredOnce: [...seen.keys()],
  }
}

/** 复核员再开回执：题位、回执归属与已入分记录都应保持原样且不重复。 */
export function receiptSummary(receipt: Receipt): {
  id: string
  paper: string
  edition: string
  issuanceId: string
  total: number
  gradable: number
  pending: number
  scored: number
  makeup: number
} {
  return {
    id: receipt.id,
    paper: receipt.paper,
    edition: receipt.edition,
    issuanceId: receipt.issuanceId,
    total: receipt.items.length,
    gradable: receipt.items.filter((item) => item.disposition === '可评分' && !item.score).length,
    pending: receipt.items.filter((item) => item.disposition === '待处理' && !item.score && !item.makeupTicketId).length,
    scored: receipt.items.filter((item) => item.score).length,
    makeup: receipt.items.filter((item) => item.makeupTicketId).length,
  }
}
