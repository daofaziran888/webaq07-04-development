import { proofHTML } from '@/proof/content'
import type { CandidateSlot, Issuance } from '@/proof/editions'

const PAPER_TAGS = new Set(['P', 'BR', 'EM', 'STRONG', 'OL', 'UL', 'LI'])

/** 交付件与页面共用的题面渲染：只允许试卷文字标签。 */
export function safePaperHTML(source: string): string {
  // 浏览器里走白名单复制；无 DOM 的构建/测试环境退化为纯文本转义。
  if (typeof document === 'undefined') return escapeText(source)
  return proofHTML(source)
}

export interface CandidateQuestion {
  question: string
  order: number
  heading: string
  stem: string
  options: { label: string; text: string }[]
  optionNames: string[]
}

export function candidateQuestions(issuance: Issuance): CandidateQuestion[] {
  return [...issuance.slots]
    .sort((left, right) => left.order - right.order)
    .map((slot: CandidateSlot) => ({
      question: slot.question,
      order: slot.order,
      heading: `第 ${slot.order} 题`,
      stem: slot.stem,
      options: slot.options.map((option) => ({ ...option })),
      optionNames: slot.options.map((option) => `${option.label} ${option.text}`),
    }))
}

/**
 * 作答前的页面模型：只有题面、选项和允许的文字顺序。
 * 这里没有「正确答案 / 评分规则 / 可评分 / 待处理」等任何评分字段。
 */
export function renderCandidatePage(issuance: Issuance): string {
  const questions = candidateQuestions(issuance)
  const sections = questions
    .map((question) => {
      const options = question.options
        .map((option) => `<li data-option="${escapeAttribute(option.label)}"><span class="label">${escapeText(option.label)}</span>${safePaperHTML(option.text)}</li>`)
        .join('')
      return `<section class="question" data-question="${escapeAttribute(question.question)}" data-order="${question.order}">`
        + `<h2>${escapeText(question.heading)}</h2>`
        + `<div class="stem">${safePaperHTML(question.stem)}</div>`
        + `<ol class="options">${options}</ol>`
        + '</section>'
    })
    .join('')
  return `<article class="candidate-paper" aria-label="考生试卷 ${escapeAttribute(issuance.paper)} ${escapeAttribute(issuance.edition)}">`
    + `<h1>${escapeText(issuance.paper)} 考生试卷（${escapeText(issuance.edition)}）</h1>`
    + sections
    + '</article>'
}

/** 交付 HTML：与页面同源，不带调试指向、不带评分标记。 */
export function buildCandidateDocument(issuance: Issuance): string {
  return '<!doctype html>\n'
    + '<html lang="zh-CN"><head><meta charset="utf-8">'
    + `<title>${escapeText(issuance.paper)} 考生试卷 ${escapeText(issuance.edition)}</title>`
    + '<style>body{font-family:serif;line-height:1.6;margin:2rem auto;max-width:46rem}ol.options{list-style:none;padding:0}ol.options li{margin:.25rem 0}.label{font-weight:700;margin-right:.5rem}</style>'
    + '</head><body>'
    + renderCandidatePage(issuance)
    + '</body></html>'
}

// 评分判定用词只出现在评分员界面，交付件与考生页面不允许出现。
const FORBIDDEN_TOKENS = [
  '正确答案',
  '评分规则',
  '评分标准',
  '可评分',
  '待处理',
  '得分',
  'answer-key',
  'data-correct',
  'data-score',
  'sourceMappingURL',
]

/** 判定交付件里是否混入评分标记或正确项标记。 */
export function auditCandidateHTML(html: string): { clean: boolean; leaks: string[] } {
  const leaks = FORBIDDEN_TOKENS.filter((token) => html.includes(token))
  return { clean: leaks.length === 0, leaks }
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;')
}
