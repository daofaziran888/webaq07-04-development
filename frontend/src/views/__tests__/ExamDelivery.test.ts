// @vitest-environment jsdom
// @ts-nocheck
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import ExamDelivery from '@/views/ExamDelivery.vue'
import { resetExamState } from '@/proof/store'

const FORBIDDEN = ['正确答案', '评分规则', '可评分', '待处理', '得分', 'answer-key', 'data-correct', 'data-score']

function elementOf(target: Element | { element: Element }): Element {
  return 'element' in target ? target.element : target
}

function textOf(target: Element | { element: Element }): string {
  return elementOf(target).textContent ?? ''
}

function accessibleName(target: Element | { element: Element }): string {
  const element = elementOf(target)
  return (
    element.getAttribute('aria-label')
    || element.getAttribute('title')
    || element.getAttribute('alt')
    || textOf(element)
  )
}

async function mountPage() {
  const wrapper = mount(ExamDelivery)
  await nextTick()
  return wrapper
}

async function issue(wrapper) {
  await wrapper.get('[data-testid="issue"]').trigger('click')
  await nextTick()
}

async function choose(wrapper, question: string, label: string) {
  await wrapper.get(`[data-testid="choice-${question}-${label}"]`).setValue()
  await nextTick()
}

async function submit(wrapper) {
  await wrapper.get('[data-testid="submit-attempt"]').trigger('click')
  await nextTick()
}

describe('考场交付页面：作答前不泄露评分信息', () => {
  beforeEach(() => {
    localStorage.clear()
    resetExamState()
  })

  it('签发后页面只含允许文字，顺序与签发快照一致', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)

    const paper = wrapper.get('article.candidate-paper')
    const title = textOf(paper)
    expect(title).toContain('GA-P01')
    expect(title).toContain('ED-01')
    // 题位顺序：第 1 题在第 2 题之前
    expect(title.indexOf('第 1 题')).toBeLessThan(title.indexOf('第 2 题'))
    // 允许文字
    for (const text of ['松树', '银杏', '荷花']) expect(title).toContain(text)

    const html = paper.html()
    for (const token of FORBIDDEN) expect(html).not.toContain(token)
  })

  it('作答前的 DOM 与可访问名称都不含正确项或计分标记', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)

    // 只检查考生试卷区域：管理操作面板不属于考生页面。
    const root = wrapper.get('article.candidate-paper').element
    const elements = [root, ...root.querySelectorAll('*')]
    for (const element of elements) {
      const name = accessibleName(element)
      for (const token of FORBIDDEN) expect(name).not.toContain(token)
    }

    // 选项的可访问名称只由「编号 + 文字」组成
    const optionNames = [...root.querySelectorAll('.candidate-option-name')].map(textOf)
    expect(optionNames).toEqual(['A 松树', 'B 银杏', 'A 松树', 'B 荷花'])
  })

  it('页面不包含直接规定正确答案的属性', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)
    const html = wrapper.html()
    expect(html).not.toMatch(/data-(correct|answer|score)=/)
    expect(html).not.toContain('right-answer')
  })

  it('两卷松树都有效时，正常提交 P01 得到可评分回执', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)
    await choose(wrapper, 'GA-Q01', 'A')
    await choose(wrapper, 'GA-Q02', 'A')
    await submit(wrapper)

    const q1 = wrapper.get('[data-testid="receipt-GA-Q01"]')
    const q2 = wrapper.get('[data-testid="receipt-GA-Q02"]')
    expect(textOf(q1)).toContain('可评分')
    expect(textOf(q2)).toContain('可评分')
    const receiptMeta = textOf(wrapper.get('[data-testid="receipt-meta"]'))
    expect(receiptMeta).toContain('GA-P01')
    expect(receiptMeta).toContain('ED-01')
  })
})

describe('考场交付页面：撤回冲突的办理', () => {
  beforeEach(() => {
    localStorage.clear()
    resetExamState()
  })

  it('P01 撤回后同名 P02 仍有效，但 P01 该题只能原版入分或补答', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)
    await choose(wrapper, 'GA-Q01', 'A')
    await choose(wrapper, 'GA-Q02', 'A')
    // 另开标签页撤回：直接调用同一数据层的撤回动作，页面状态同步
    wrapper.vm.withdraw('p1-a')
    await nextTick()
    await submit(wrapper)

    const q1 = textOf(wrapper.get('[data-testid="receipt-GA-Q01"]'))
    const q2 = textOf(wrapper.get('[data-testid="receipt-GA-Q02"]'))
    expect(q1).toContain('待处理')
    expect(q1).toContain('作答时「松树」在本卷本版有效')
    expect(q2).toContain('可评分')

    // 现版入分按钮不出现，原版/补答按钮出现
    expect(wrapper.find('[data-testid="score-now-GA-Q01"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="score-now-GA-Q02"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="review-original-GA-Q01"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="makeup-GA-Q01"]').exists()).toBe(true)
  })

  it('原版复核通过后只入原版分，不影响另一题现版分', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)
    await choose(wrapper, 'GA-Q01', 'A')
    await choose(wrapper, 'GA-Q02', 'A')
    wrapper.vm.withdraw('p1-a')
    await nextTick()
    await submit(wrapper)

    await wrapper.get('[data-testid="score-now-GA-Q02"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="review-original-GA-Q01"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="score-original-GA-Q01"]').trigger('click')
    await nextTick()

    const q1 = textOf(wrapper.get('[data-testid="receipt-GA-Q01"]'))
    const q2 = textOf(wrapper.get('[data-testid="receipt-GA-Q02"]'))
    expect(q1).toContain('原版')
    expect(q1).toContain('原版封存选择')
    expect(q2).toContain('现版')
    // 撤回项没有记入现版分
    expect(q1).not.toContain('现版')
  })

  it('只先入另一题的分，再从同一回执开补答，其他题不重答', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)
    await choose(wrapper, 'GA-Q01', 'A')
    await choose(wrapper, 'GA-Q02', 'A')
    wrapper.vm.withdraw('p1-a')
    await nextTick()
    await submit(wrapper)

    await wrapper.get('[data-testid="score-now-GA-Q02"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="makeup-GA-Q01"]').trigger('click')
    await nextTick()

    const ticket = wrapper.get('[data-testid^="ticket-"]')
    const ticketText = textOf(ticket)
    expect(ticketText).toContain('GA-P01')
    expect(ticketText).toContain('第 1 题')
    expect(ticketText).toContain('待补答')
    expect(ticketText).not.toContain('第 2 题')

    const makeups = wrapper.findAll('[data-testid^="ticket-"]')
    expect(makeups).toHaveLength(1)
    const q2 = textOf(wrapper.get('[data-testid="receipt-GA-Q02"]'))
    expect(q2).toContain('现版')
  })

  it('回执台账按本卷本版重开，已入分只记一次', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)
    await choose(wrapper, 'GA-Q01', 'A')
    await choose(wrapper, 'GA-Q02', 'A')
    wrapper.vm.withdraw('p1-a')
    await nextTick()
    await submit(wrapper)
    await wrapper.get('[data-testid="score-now-GA-Q02"]').trigger('click')
    await nextTick()

    const ledger = wrapper.get('[data-testid^="ledger-"]')
    expect(textOf(ledger)).toContain('GA-P01')
    await ledger.get('button').trigger('click')
    await nextTick()

    const status = textOf(wrapper.get('[role="status"]'))
    expect(status).toContain('重开')
    expect(status).toContain('不重复')
    const q2Row = wrapper.get('[data-testid="receipt-GA-Q02"]')
    expect(q2Row.findAll('td')[4].text()).toBe('现版 · 现版有效选项')
  })

  it('撤回项不出现在新的签发快照里，但历史页面快照不受影响', async () => {
    const wrapper = await mountPage()
    await issue(wrapper)
    wrapper.vm.withdraw('p1-a')
    await nextTick()
    // 原签发快照仍显示当时有效的选项
    expect(textOf(wrapper.get('article.candidate-paper'))).toContain('银杏')
    await issue(wrapper)
    const fresh = wrapper.get('article.candidate-paper')
    const firstQuestion = fresh.findAll('.candidate-question')[0]
    expect(textOf(firstQuestion)).not.toContain('松树')
    expect(textOf(firstQuestion)).toContain('银杏')
    // GA-Q02 的「松树」没有撤回，仍应保留
    expect(textOf(fresh.findAll('.candidate-question')[1])).toContain('A 松树')
  })
})
