<template>
  <section class="page delivery-page">
    <header class="page-head">
      <div>
        <h2>考场交付与评分</h2>
        <p class="page-desc">按本卷本版的有效选项签发、作答与交卷；评分员凭本次回执区分可评分题与待处理题。</p>
      </div>
      <div class="page-actions">
        <button class="btn ghost" type="button" @click="resetDemo">重置示例</button>
      </div>
    </header>

    <p v-if="message" role="status" class="delivery-message">{{ message }}</p>

    <section class="delivery-block">
      <h3>1. 新签发</h3>
      <div class="filter-bar">
        <label class="filter-item">试卷号
          <select v-model="paper" data-testid="issue-paper">
            <option v-for="value in papers" :key="value">{{ value }}</option>
          </select>
        </label>
        <label class="filter-item">印次
          <select v-model="edition" data-testid="issue-edition">
            <option v-for="value in editions" :key="value">{{ value }}</option>
          </select>
        </label>
        <button class="btn primary" type="button" data-testid="issue" @click="issue">签发本卷本版</button>
        <button v-if="issuance" class="btn" type="button" data-testid="download-delivery" @click="download">下载考生交付 HTML</button>
      </div>
      <p v-if="issuance" class="delivery-meta">
        签发凭据：{{ issuance.id }} · 有效选项指纹 {{ issuance.optionDigest }} ·
        题位 {{ issuance.slots.length }} 个
      </p>
      <p v-else class="delivery-meta">尚未签发。签发只收录本卷本版当前有效的选项。</p>
    </section>

    <section v-if="issuance" class="delivery-block">
      <h3>2. 考生作答</h3>
      <p class="delivery-meta">考生 {{ candidateId }} · {{ issuance.paper }} {{ issuance.edition }}</p>
      <article class="candidate-paper" :aria-label="`考生试卷 ${issuance.paper} ${issuance.edition}`">
        <h4>{{ issuance.paper }} 考生试卷（{{ issuance.edition }}）</h4>
        <section v-for="slot in issuance.slots" :key="slot.question" class="candidate-question" :data-question="slot.question">
          <h5>第 {{ slot.order }} 题</h5>
          <div class="candidate-stem" v-html="safePaperHTML(slot.stem)"></div>
          <ul class="candidate-options">
            <li v-for="option in slot.options" :key="option.label">
              <label>
                <input
                  type="radio"
                  :name="`answer-${slot.question}`"
                  :value="option.label"
                  :data-testid="`choice-${slot.question}-${option.label}`"
                  v-model="choices[slot.question]"
                  @change="markSelected(slot.question)"
                >
                <span class="candidate-option-name">{{ option.label }} {{ option.text }}</span>
              </label>
            </li>
          </ul>
        </section>
      </article>
      <button class="btn primary" type="button" data-testid="submit-attempt" @click="submit">交卷</button>
    </section>

    <section v-if="receipt" class="delivery-block">
      <h3>3. 本次作答回执</h3>
      <p class="delivery-meta" data-testid="receipt-meta">
        回执 {{ receipt.id }} · 对应 {{ receipt.paper }} {{ receipt.edition }} ·
        签发 {{ receipt.issuanceId }} · 指纹 {{ receipt.optionDigest }}
      </p>
      <div class="table-scroll"><table class="data-table">
        <thead>
          <tr><th>题位</th><th>封存选择</th><th>判定</th><th>办理</th><th>入分</th></tr>
        </thead>
        <tbody>
          <tr v-for="item in orderedItems" :key="item.question" :data-testid="`receipt-${item.question}`">
            <td>第 {{ item.order }} 题 · {{ item.question }}</td>
            <td>{{ item.label }} {{ item.text }}</td>
            <td>
              <span class="disposition" :class="item.disposition === '可评分' ? 'ok' : 'wait'">{{ item.disposition }}</span>
              <p v-if="item.conflict" class="delivery-note">{{ item.conflict.detail }}</p>
              <p v-if="item.resolution" class="delivery-note">办理：{{ item.resolution }}</p>
            </td>
            <td class="row-actions">
              <button v-if="canScoreCurrent(item)" class="link" type="button" :data-testid="`score-now-${item.question}`" @click="score(item, '现版')">入现版分</button>
              <button v-if="canReviewOriginal(item)" class="link" type="button" :data-testid="`review-original-${item.question}`" @click="reviewOriginal(item, '核实通过')">原版复核通过</button>
              <button v-if="canReviewOriginal(item)" class="link" type="button" :data-testid="`review-reject-${item.question}`" @click="reviewOriginal(item, '核实不通过')">原版复核不通过</button>
              <button v-if="canScoreOriginal(item)" class="link" type="button" :data-testid="`score-original-${item.question}`" @click="score(item, '原版')">入原版分</button>
              <button v-if="canMakeup(item)" class="link" type="button" :data-testid="`makeup-${item.question}`" @click="makeup(item)">开补答单</button>
            </td>
            <td>{{ item.score ? `${item.score.version} · ${item.score.basis}` : '—' }}</td>
          </tr>
        </tbody>
      </table></div>
      <p class="delivery-meta">{{ summaryText }}</p>
    </section>

    <section class="delivery-block">
      <h3>选项维护（撤回后另存，历史签发快照不变）</h3>
      <table class="data-table">
        <thead><tr><th>试卷</th><th>印次</th><th>题号</th><th>选项</th><th>内容</th><th>状态</th><th>动作</th></tr></thead>
        <tbody>
          <tr v-for="option in state.options" :key="option.id" :data-testid="`option-${option.id}`">
            <td>{{ option.paper }}</td><td>{{ option.edition }}</td><td>{{ option.question }}</td>
            <td>{{ option.label }}</td><td>{{ option.text }}</td><td>{{ option.status }}</td>
            <td>
              <button v-if="option.status === '有效'" class="link" type="button" :data-testid="`withdraw-${option.id}`" @click="withdraw(option.id)">撤回</button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="state.receipts.length" class="delivery-block">
      <h3>回执台账（复核员再次打开）</h3>
      <table class="data-table">
        <thead><tr><th>回执</th><th>试卷</th><th>印次</th><th>题数</th><th>已入分</th><th>办理</th></tr></thead>
        <tbody>
          <tr v-for="entry in state.receipts" :key="entry.id" :data-testid="`ledger-${entry.id}`">
            <td>{{ entry.id }}</td><td>{{ entry.paper }}</td><td>{{ entry.edition }}</td>
            <td>{{ entry.items.length }}</td>
            <td>{{ entry.items.filter((item) => item.score).length }}</td>
            <td><button class="link" type="button" @click="reopen(entry.id)">按本卷本版再开</button></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="state.makeupTickets.length" class="delivery-block">
      <h3>4. 补答单</h3>
      <table class="data-table">
        <thead><tr><th>补答单</th><th>来源回执</th><th>题位</th><th>状态</th></tr></thead>
        <tbody>
          <tr v-for="ticket in state.makeupTickets" :key="ticket.id" :data-testid="`ticket-${ticket.id}`">
            <td>{{ ticket.id }}</td><td>{{ ticket.receiptId }}</td>
            <td>{{ ticket.paper }} {{ ticket.edition }} 第 {{ ticket.order }} 题 · {{ ticket.question }}</td>
            <td>{{ ticket.status }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'

import {
  answerQuestion,
  openMakeupTicket,
  receiptItemsInOrder,
  receiptSummary,
  reopenReceipt,
  reviewOriginalVersion,
  scoreItem,
  startAttempt,
  submitAttempt,
  verifySingleScoring,
} from '@/proof/attempts'
import type { ChoiceScore, Receipt, ReceiptItem } from '@/proof/attempts'
import { auditCandidateHTML, buildCandidateDocument, safePaperHTML } from '@/proof/candidate'
import { issueEdition, withdrawOption } from '@/proof/editions'
import type { Issuance } from '@/proof/editions'
import {
  loadExamState,
  questionsOfPaper,
  resetExamState,
  saveExamState,
} from '@/proof/store'

const state = reactive(loadExamState())
const message = ref('')
const paper = ref('GA-P01')
const edition = ref('ED-01')
const candidateId = ref('STU-001')
const issuance = ref<Issuance | null>(null)
const receipt = ref<Receipt | null>(null)
const choices = reactive<Record<string, string>>({})
// 每个题位第一次点选的时刻：封存资格以这个时刻为准。
const selectionTimes = reactive<Record<string, string>>({})

function markSelected(question: string): void {
  // 第一次点选才封存时间；改选不改变封存时刻。
  selectionTimes[question] = selectionTimes[question] ?? now()
}

const papers = computed(() => [...new Set(state.options.map((option) => option.paper))].sort())
const editions = computed(() => [...new Set(state.options.map((option) => option.edition))].sort())
const orderedItems = computed(() => (receipt.value ? receiptItemsInOrder(receipt.value) : []))
const summaryText = computed(() => {
  if (!receipt.value) return ''
  const summary = receiptSummary(receipt.value)
  return `共 ${summary.total} 题：可评分 ${summary.gradable}，已入分 ${summary.scored}，待补答 ${summary.makeup}，待处理 ${summary.pending}`
})

// 单调递增的时间戳：同一毫秒内的连续操作也能区分先后（作答 / 撤回 / 交卷）。
let lastStamp = 0
function now(): string {
  const stamp = Math.max(Date.now(), lastStamp + 1)
  lastStamp = stamp
  return new Date(stamp).toISOString()
}

/**
 * 其他标签页可能撤回选项或办理回执；每次办理前从持久层取最新台账，
 * 保证「另开标签页撤回后再交卷」按当前有效选项核验。
 */
function refreshFromStorage(): void {
  const latest = loadExamState()
  state.options = latest.options
  state.issuances = latest.issuances
  state.attempts = latest.attempts
  state.receipts = latest.receipts
  state.makeupTickets = latest.makeupTickets
}

function persist(): void {
  saveExamState({
    options: state.options,
    issuances: state.issuances,
    attempts: state.attempts,
    receipts: state.receipts,
    makeupTickets: state.makeupTickets,
  })
}

function issue(): void {
  message.value = ''
  refreshFromStorage()
  try {
    const questions = questionsOfPaper(state, paper.value, edition.value)
    if (!questions.length) throw new Error('本卷本版没有可签发的题位')
    // 演示用题面：首次从示例题面补齐。
    const withStems = questions.map((question) => ({
      ...question,
      stem: question.stem || STARTER_STEMS[question.question] || '',
    }))
    const created = issueEdition({
      paper: paper.value,
      edition: edition.value,
      questions: withStems,
      options: state.options,
      at: now(),
    })
    state.issuances.push(created)
    issuance.value = created
    receipt.value = null
    for (const key of Object.keys(choices)) delete choices[key]
    for (const key of Object.keys(selectionTimes)) delete selectionTimes[key]
    persist()
    message.value = `已签发 ${created.paper} ${created.edition}`
  } catch (error) {
    message.value = error instanceof Error ? error.message : '签发失败'
  }
}

const STARTER_STEMS: Record<string, string> = {
  'GA-Q01': '<p>校园里最高的那棵树是？</p>',
  'GA-Q02': '<p>下列植物中属于常绿乔木的是？</p>',
}

function submit(): void {
  message.value = ''
  if (!issuance.value) return
  refreshFromStorage()
  try {
    // 考生点选的时刻早于交卷；这里用当前页面选择的封存时刻记录资格。
    const sealedAt = selectionTimes
    let attempt = startAttempt({ issuance: issuance.value, candidateId: candidateId.value, at: issuance.value.issuedAt })
    for (const slot of issuance.value.slots) {
      const choice = choices[slot.question]
      if (!choice) throw new Error(`第 ${slot.order} 题还没有选择`)
      attempt = answerQuestion(attempt, issuance.value, slot.question, choice, sealedAt[slot.question] ?? now(), state.options)
    }
    const created = submitAttempt({
      attempt,
      issuance: issuance.value,
      options: state.options,
      at: now(),
    })
    state.attempts.push({ ...attempt, status: '已交卷' })
    state.receipts.push(created)
    receipt.value = created
    persist()
    message.value = `已交卷，回执 ${created.id}`
  } catch (error) {
    message.value = error instanceof Error ? error.message : '交卷失败'
  }
}

function updateReceipt(next: Receipt): void {
  receipt.value = next
  const index = state.receipts.findIndex((entry) => entry.id === next.id)
  if (index >= 0) state.receipts[index] = next
  persist()
}

function canScoreCurrent(item: ReceiptItem): boolean {
  return item.disposition === '可评分' && !item.score
}

function canReviewOriginal(item: ReceiptItem): boolean {
  return Boolean(item.conflict) && !item.score && !item.makeupTicketId && !item.resolution
}

function canScoreOriginal(item: ReceiptItem): boolean {
  return Boolean(item.conflict) && !item.score && item.resolution === '原版复核通过'
}

function canMakeup(item: ReceiptItem): boolean {
  return Boolean(item.conflict) && !item.score && !item.makeupTicketId && item.resolution !== '原版复核通过'
}

function score(item: ReceiptItem, version: ChoiceScore['version']): void {
  if (!receipt.value) return
  message.value = ''
  try {
    const result = scoreItem({
      receipt: receipt.value,
      question: item.question,
      version,
      at: now(),
      by: '评分员甲',
    })
    updateReceipt(result.receipt)
    message.value = result.recorded ? `第 ${item.order} 题已入${version}分` : '该题已入过分，未重复记账'
  } catch (error) {
    message.value = error instanceof Error ? error.message : '入分失败'
  }
}

function reviewOriginal(item: ReceiptItem, verdict: '核实通过' | '核实不通过'): void {
  if (!receipt.value) return
  message.value = ''
  try {
    updateReceipt(reviewOriginalVersion({ receipt: receipt.value, question: item.question, verdict }))
    message.value = verdict === '核实通过'
      ? `第 ${item.order} 题原版复核通过，可入原版分`
      : `第 ${item.order} 题原版复核未通过，只能补答`
  } catch (error) {
    message.value = error instanceof Error ? error.message : '复核失败'
  }
}

function makeup(item: ReceiptItem): void {
  if (!receipt.value) return
  message.value = ''
  try {
    const result = openMakeupTicket({ receipt: receipt.value, question: item.question, at: now() })
    updateReceipt(result.receipt)
    if (!state.makeupTickets.some((ticket) => ticket.id === result.ticket.id)) {
      state.makeupTickets.push(result.ticket)
    }
    persist()
    message.value = `已从同一回执开补答单 ${result.ticket.id}`
  } catch (error) {
    message.value = error instanceof Error ? error.message : '开补答单失败'
  }
}

function download(): void {
  if (!issuance.value) return
  const html = buildCandidateDocument(issuance.value)
  const audit = auditCandidateHTML(html)
  if (!audit.clean) {
    message.value = `交付件包含评分标记，已拒绝下载：${audit.leaks.join('、')}`
    return
  }
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `candidate-${issuance.value.paper}-${issuance.value.edition}.html`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  message.value = '已下载考生交付 HTML，未检出评分标记'
}

function reopen(receiptId: string): void {
  message.value = ''
  refreshFromStorage()
  try {
    // 复核员只按回执上记录的试卷号 + 印次再开，不能换成另一考场同号题。
    const entry = state.receipts.find((item) => item.id === receiptId)
    if (!entry) throw new Error(`找不到回执 ${receiptId}`)
    const reopened = reopenReceipt({
      receipts: state.receipts,
      receiptId,
      paper: entry.paper,
      edition: entry.edition,
    })
    const check = verifySingleScoring(reopened)
    receipt.value = reopened
    message.value = check.ok
      ? `回执 ${reopened.id} 已按 ${entry.paper} ${entry.edition} 重开，已入分题位不重复`
      : `回执 ${reopened.id} 出现重复入分：${check.duplicates.join('、')}`
  } catch (error) {
    message.value = error instanceof Error ? error.message : '重开回执失败'
  }
}

/** 供演示与复核：撤回本卷本版的一个选项，已签发快照保持不变。 */
function withdraw(optionId: string): void {
  refreshFromStorage()
  try {
    state.options = withdrawOption(state.options, optionId, now())
    persist()
    message.value = '选项已撤回，已签发快照与已封存选择保留'
  } catch (error) {
    message.value = error instanceof Error ? error.message : '撤回失败'
  }
}

function resetDemo(): void {
  const next = resetExamState()
  state.options = next.options
  state.issuances = next.issuances
  state.attempts = next.attempts
  state.receipts = next.receipts
  state.makeupTickets = next.makeupTickets
  issuance.value = null
  receipt.value = null
  for (const key of Object.keys(choices)) delete choices[key]
  for (const key of Object.keys(selectionTimes)) delete selectionTimes[key]
  message.value = '示例已重置'
}

function onStorage(event: StorageEvent): void {
  if (event.key === null || event.key.startsWith('exam-proof-desk:exam-delivery')) refreshFromStorage()
}

onMounted(() => window.addEventListener('storage', onStorage))
onBeforeUnmount(() => window.removeEventListener('storage', onStorage))

defineExpose({ withdraw })
</script>

<style scoped>
.delivery-block { background: #fff; border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; margin-bottom: 14px; }
.delivery-block h3 { margin: 4px 0 10px; font-size: 15px; }
.delivery-meta { color: var(--muted); font-size: 12px; margin: 6px 0; }
.delivery-message { color: var(--brand); font-size: 13px; }
.delivery-note { color: var(--muted); font-size: 12px; margin: 4px 0 0; }
.disposition { font-weight: 700; }
.disposition.ok { color: #177245; }
.disposition.wait { color: #b45309; }
.candidate-paper { border: 1px dashed var(--border); border-radius: 8px; padding: 12px 16px; margin: 8px 0 12px; background: #fcfdfc; }
.candidate-paper h4 { margin: 4px 0 12px; }
.candidate-question { margin-bottom: 14px; }
.candidate-question h5 { margin: 0 0 6px; font-size: 14px; }
.candidate-stem { margin-bottom: 6px; }
.candidate-options { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }
.candidate-options label { display: flex; gap: 8px; align-items: center; }
.candidate-option-name { font-size: 13px; }
</style>
