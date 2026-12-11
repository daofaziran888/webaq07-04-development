// @vitest-environment jsdom
// @ts-nocheck
import { beforeEach, describe, expect, it } from 'vitest'

import { saveRows } from '@/data/local-store'
import { checkAnswerOptionMatch } from '@/domain/cross-module'

function row(id, status, fields) {
  return { id, status, pending: false, abnormal: false, ...fields }
}

function seed() {
  saveRows('option', [
    row(1, '已撤回', { 题目编号: 'GA-Q01', 选项编号: 'A', 选项内容: '松树', 试卷编号: 'GA-P01', 印次: 'ED-01' }),
    row(2, '已核准', { 题目编号: 'GA-Q01', 选项编号: 'B', 选项内容: '银杏', 试卷编号: 'GA-P01', 印次: 'ED-01' }),
    row(3, '已核准', { 题目编号: 'GA-Q01', 选项编号: 'A', 选项内容: '松树', 试卷编号: 'GA-P02', 印次: 'ED-01' }),
    row(4, '已核准', { 题目编号: 'GA-Q01', 选项编号: 'A', 选项内容: '松树', 试卷编号: 'GA-P01', 印次: 'ED-02' }),
  ])
}

describe('答案选项匹配按本卷本版判定', () => {
  beforeEach(seed)

  it('P01 的「松树」撤回后，P02 的同名项不能让 P01 判定 PASS', () => {
    const result = checkAnswerOptionMatch('GA-Q01', '松树', { paperNumber: 'GA-P01', edition: 'ED-01' })
    expect(result.matchedOption).toBe(false)
    expect(result.availableOptions).toEqual(['银杏'])
    expect(result.reason).toContain('已撤回')
    // 另一考场的同名项只列旁证
    expect(result.otherScopeHomonyms).toEqual([
      { paperNumber: 'GA-P02', edition: 'ED-01', option: '松树' },
      { paperNumber: 'GA-P01', edition: 'ED-02', option: '松树' },
    ])
  })

  it('同一枚「松树」在 P02 里仍有效，P02 判定 PASS', () => {
    const result = checkAnswerOptionMatch('GA-Q01', '松树', { paperNumber: 'GA-P02', edition: 'ED-01' })
    expect(result.matchedOption).toBe(true)
    // 旁证里会出现 P01 已撤回的同名项，但不影响 P02 的判定。
    expect(result.otherScopeHomonyms).toEqual([
      { paperNumber: 'GA-P01', edition: 'ED-01', option: '松树' },
      { paperNumber: 'GA-P01', edition: 'ED-02', option: '松树' },
    ])
  })

  it('同卷不同印次不共享选项', () => {
    const result = checkAnswerOptionMatch('GA-Q01', '松树', { paperNumber: 'GA-P01', edition: 'ED-02' })
    expect(result.matchedOption).toBe(true)
    expect(result.otherScopeHomonyms).toEqual([
      { paperNumber: 'GA-P01', edition: 'ED-01', option: '松树' },
      { paperNumber: 'GA-P02', edition: 'ED-01', option: '松树' },
    ])
  })

  it('没有撤回的同题仍按本卷本版判定', () => {
    const result = checkAnswerOptionMatch('GA-Q01', '银杏', { paperNumber: 'GA-P01', edition: 'ED-01' })
    expect(result.matchedOption).toBe(true)
  })
})
