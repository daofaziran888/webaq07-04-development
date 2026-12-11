/**
 * 印次签发：按「本卷本版」的有效选项生成定版题位。
 *
 * 选项以记录形式保存，撤回时写入 revokedAt，不改写历史签发快照。
 * 任何签发、作答与评分都必须同时带上 paper + edition，不能只按题号查找，
 * 否则另一考场同号题的同名选项会冒充本题位的有效选项。
 */

export type OptionStatus = '有效' | '已撤回'

export interface OptionRecord {
  id: string
  paper: string
  edition: string
  question: string
  label: string
  text: string
  status: OptionStatus
  effectiveFrom: string
  revokedAt?: string
}

export interface QuestionSpec {
  question: string
  stem: string
  order: number
}

export interface CandidateOption {
  label: string
  text: string
}

export interface CandidateSlot {
  question: string
  order: number
  stem: string
  options: CandidateOption[]
  /** 本卷本版在该题位允许考生看到的文字，顺序与 options 一致。 */
  allowedText: string[]
}

export interface Issuance {
  id: string
  paper: string
  edition: string
  issuedAt: string
  status: '已签发'
  slots: CandidateSlot[]
  /** 签发时有效选项的快照指纹，用于核对交付件与回执是否同一版。 */
  optionDigest: string
}

export interface IssueInput {
  paper: string
  edition: string
  questions: QuestionSpec[]
  options: OptionRecord[]
  at: string
}

function normalize(value: string): string {
  return value.trim()
}

export function scopeMatches(
  option: Pick<OptionRecord, 'paper' | 'edition'>,
  paper: string,
  edition: string,
): boolean {
  return normalize(option.paper) === normalize(paper)
    && normalize(option.edition) === normalize(edition)
}

/** 在某一时刻是否有效：已签发或已作答时的资格都以此为准。 */
export function isEffectiveAt(option: OptionRecord, at: string): boolean {
  if (option.effectiveFrom > at) return false
  return !option.revokedAt || option.revokedAt > at
}

export function isEffectiveNow(option: OptionRecord): boolean {
  return option.status === '有效' && !option.revokedAt
}

export function optionsAt(
  options: OptionRecord[],
  paper: string,
  edition: string,
  question: string,
  at: string,
): OptionRecord[] {
  return options
    .filter(
      (option) =>
        scopeMatches(option, paper, edition)
        && normalize(option.question) === normalize(question)
        && isEffectiveAt(option, at),
    )
    .sort((left, right) => left.label.localeCompare(right.label))
}

export function findOption(
  options: OptionRecord[],
  paper: string,
  edition: string,
  question: string,
  label: string,
): OptionRecord | undefined {
  return options.find(
    (option) =>
      scopeMatches(option, paper, edition)
      && normalize(option.question) === normalize(question)
      && normalize(option.label) === normalize(label),
  )
}

/** 稳定指纹：不依赖运行环境，测试与交付校验可复算。 */
export function digest(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

export function issueEdition(input: IssueInput): Issuance {
  const paper = normalize(input.paper)
  const edition = normalize(input.edition)
  if (!paper || !edition) throw new Error('签发必须同时给出试卷号和印次')

  const questions = [...input.questions]
    .map((question) => ({ ...question, question: normalize(question.question) }))
    .sort((left, right) => left.order - right.order || left.question.localeCompare(right.question))

  if (!questions.length) throw new Error('本卷没有可签发的题位')
  const orders = new Set<number>()
  const numbers = new Set<string>()
  for (const question of questions) {
    if (orders.has(question.order)) throw new Error(`题位顺序 ${question.order} 重复，不能签发`)
    if (numbers.has(question.question)) throw new Error(`题号 ${question.question} 重复，不能签发`)
    orders.add(question.order)
    numbers.add(question.question)
  }

  const slots: CandidateSlot[] = questions.map((question) => {
    const effective = optionsAt(input.options, paper, edition, question.question, input.at)
    if (!effective.length) {
      throw new Error(`题位 ${question.question} 在本卷本版没有有效选项，不能签发`)
    }
    const labels = new Set(effective.map((option) => normalize(option.label)))
    if (labels.size !== effective.length) {
      throw new Error(`题位 ${question.question} 的有效选项编号重复，不能签发`)
    }
    return {
      question: question.question,
      order: question.order,
      stem: question.stem,
      options: effective.map((option) => ({ label: normalize(option.label), text: normalize(option.text) })),
      allowedText: effective.map((option) => normalize(option.text)),
    }
  })

  const optionDigest = digest({ paper, edition, slots })
  return {
    id: `ISS-${paper}-${edition}-${optionDigest}`,
    paper,
    edition,
    issuedAt: input.at,
    status: '已签发',
    slots,
    optionDigest,
  }
}

/** 撤回只影响此后时刻的有效性；签发快照与已封存的作答资格保留。 */
export function withdrawOption(options: OptionRecord[], optionId: string, at: string): OptionRecord[] {
  const target = options.find((option) => option.id === optionId)
  if (!target) throw new Error('找不到要撤回的选项')
  if (target.status === '已撤回') throw new Error('该选项已经撤回')
  if (target.effectiveFrom > at) throw new Error('不能撤回尚未生效的选项')
  return options.map((option) =>
    option.id === optionId ? { ...option, status: '已撤回' as const, revokedAt: at } : option,
  )
}

/** 取签发快照中的题位；题位按顺序匹配，不按题号跨卷兜底。 */
export function slotOf(issuance: Issuance, question: string): CandidateSlot {
  const slot = issuance.slots.find((item) => item.question === question)
  if (!slot) throw new Error(`本次签发的定版题位中没有 ${question}`)
  return slot
}

export function assertIssuanceScope(issuance: Issuance, paper: string, edition: string): void {
  if (normalize(issuance.paper) !== normalize(paper) || normalize(issuance.edition) !== normalize(edition)) {
    throw new Error(`签发凭据属于 ${issuance.paper} ${issuance.edition}，不能用于 ${paper} ${edition}`)
  }
}
