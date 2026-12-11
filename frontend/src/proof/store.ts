import type { Attempt, MakeupTicket, Receipt } from './attempts'
import type { Issuance, OptionRecord, QuestionSpec } from './editions'

/**
 * 签发、作答、回执与补答的本地持久化。
 * 密钥按 paper/edition 分开保存，避免另一考场同号题混入本卷。
 */
const KEY = 'exam-proof-desk:exam-delivery-v1'

export interface ExamState {
  options: OptionRecord[]
  issuances: Issuance[]
  attempts: Attempt[]
  receipts: Receipt[]
  makeupTickets: MakeupTicket[]
}

/**
 * 示例数据里的题面单独保存，签发时由调用方提供；
 * 这样选项记录不必重复携带题面，也不会把题面误当成选项文字。
 */
export const STARTER_QUESTIONS: QuestionSpec[] = [
  { question: 'GA-Q01', order: 1, stem: '<p>校园里最高的那棵树是？</p>' },
  { question: 'GA-Q02', order: 2, stem: '<p>下列植物中属于常绿乔木的是？</p>' },
]

export function seedState(): ExamState {
  const effectiveFrom = '2026-09-01T08:00:00.000Z'
  const options: OptionRecord[] = [
    { id: 'p1-a', paper: 'GA-P01', edition: 'ED-01', question: 'GA-Q01', label: 'A', text: '松树', status: '有效', effectiveFrom },
    { id: 'p1-b', paper: 'GA-P01', edition: 'ED-01', question: 'GA-Q01', label: 'B', text: '银杏', status: '有效', effectiveFrom },
    { id: 'p1-c', paper: 'GA-P01', edition: 'ED-01', question: 'GA-Q02', label: 'A', text: '松树', status: '有效', effectiveFrom },
    { id: 'p1-d', paper: 'GA-P01', edition: 'ED-01', question: 'GA-Q02', label: 'B', text: '荷花', status: '有效', effectiveFrom },
    { id: 'p2-a', paper: 'GA-P02', edition: 'ED-01', question: 'GA-Q01', label: 'A', text: '松树', status: '有效', effectiveFrom },
    { id: 'p2-b', paper: 'GA-P02', edition: 'ED-01', question: 'GA-Q02', label: 'A', text: '松树', status: '有效', effectiveFrom },
  ]
  return { options, issuances: [], attempts: [], receipts: [], makeupTickets: [] }
}

let memory: ExamState | null = null

function migrate(parsed: unknown): ExamState {
  const state = (parsed ?? {}) as Partial<ExamState>
  return {
    options: Array.isArray(state.options) ? state.options : [],
    issuances: Array.isArray(state.issuances) ? state.issuances : [],
    attempts: Array.isArray(state.attempts) ? state.attempts : [],
    receipts: Array.isArray(state.receipts) ? state.receipts : [],
    makeupTickets: Array.isArray(state.makeupTickets) ? state.makeupTickets : [],
  }
}

export function loadExamState(): ExamState {
  if (typeof window === 'undefined' || !window.localStorage) {
    if (!memory) memory = seedState()
    return memory
  }
  const raw = window.localStorage.getItem(KEY)
  if (raw) {
    try {
      const parsed = migrate(JSON.parse(raw))
      // 选项台账为空时补齐示例，避免页面无卷可选。
      return parsed.options.length ? parsed : seedState()
    } catch {
      // 损坏时回退到示例数据
    }
  }
  const seeded = seedState()
  saveExamState(seeded)
  return seeded
}

export function saveExamState(state: ExamState): void {
  memory = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(KEY, JSON.stringify(state))
  }
}

export function resetExamState(): ExamState {
  const seeded = seedState()
  saveExamState(seeded)
  return seeded
}

export function questionsOfPaper(state: ExamState, paper: string, edition: string): QuestionSpec[] {
  const known = new Map<string, QuestionSpec>()
  for (const issuance of state.issuances) {
    if (issuance.paper !== paper || issuance.edition !== edition) continue
    for (const slot of issuance.slots) {
      if (!known.has(slot.question)) known.set(slot.question, { question: slot.question, order: slot.order, stem: slot.stem })
    }
  }
  for (const option of state.options) {
    if (option.paper !== paper || option.edition !== edition) continue
    if (!known.has(option.question)) {
      known.set(option.question, { question: option.question, order: known.size + 1, stem: '' })
    }
  }
  return [...known.values()].sort((left, right) => left.order - right.order)
}
