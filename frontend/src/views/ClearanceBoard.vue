<template>
  <section class="page" data-module="clearance-board">
    <header class="page-head">
      <div>
        <h2>清查覆盖</h2>
        <p class="page-desc">
          汇总实查无发现与未覆盖：未见病虫害必须有实查记录，未巡查地块保持未知；重复实查不翻倍，撤回实查保留说明。
          迟到阳性照片验真后在此派发后续处置，巡检员从处置入口核对归当日实查还是另行补报。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn" data-testid="reload" type="button" @click="reload">刷新</button>
      </div>
    </header>

    <p v-if="message" class="board-message" data-testid="board-message">{{ message }}</p>
    <p v-if="errorMessage" class="error-text" data-testid="board-error">{{ errorMessage }}</p>

    <section class="board-card" data-testid="receipt-card">
      <h3>清查覆盖回执</h3>
      <div class="receipt-head">
        <div>
          <span class="stat-label">回执编号</span>
          <strong class="receipt-id" data-testid="receipt-id">{{ receipt.回执编号 }}</strong>
        </div>
        <div>
          <span class="stat-label">覆盖面积（亩）</span>
          <strong class="stat-value" data-testid="receipt-area">{{ receipt.覆盖面积 }}</strong>
        </div>
        <button class="btn" data-testid="copy-receipt" type="button" @click="copyReceiptId">复制回执编号</button>
      </div>
      <p class="chip-line">已查地块：
        <span v-for="code in receipt.已查地块" :key="code" class="chip ok">{{ code }}</span>
        <span v-if="!receipt.已查地块.length" class="chip none">无</span>
      </p>
      <p class="chip-line">未见地块（实查无发现）：
        <span v-for="code in receipt.未见地块" :key="code" class="chip ok">{{ code }}</span>
        <span v-if="!receipt.未见地块.length" class="chip none">无</span>
      </p>
      <p class="chip-line">未知地块（未覆盖/无实查）：
        <span v-for="code in receipt.未知地块" :key="code" class="chip unknown">{{ code }}</span>
        <span v-if="!receipt.未知地块.length" class="chip none">无</span>
      </p>
      <p v-if="receipt.重复实查.length" class="chip-line" data-testid="receipt-duplicates">
        重复实查（面积只计一次）：
        <span v-for="code in receipt.重复实查" :key="code" class="chip dup">{{ code }}</span>
      </p>
      <div v-if="receipt.撤回记录.length" class="withdrawn-block" data-testid="receipt-withdrawn">
        <h4>已撤回实查（保留撤回说明，不纳入覆盖）</h4>
        <table class="data-table">
          <thead><tr><th>登记编号</th><th>地块编号</th><th>清查时段</th><th>撤回说明</th></tr></thead>
          <tbody>
            <tr v-for="item in receipt.撤回记录" :key="item.登记编号">
              <td>{{ item.登记编号 }}</td><td>{{ item.地块编号 }}</td>
              <td>{{ item.清查时段 }}</td><td>{{ item.撤回说明 }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="board-card" data-testid="section-card">
      <h3>清查区段</h3>
      <div class="table-scroll"><table class="data-table">
        <thead>
          <tr>
            <th>登记编号</th><th>地块编号</th><th>清查时段</th><th>清查结论</th>
            <th>实查面积</th><th>处置去向</th><th>负责人</th><th>状态</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in sections" :key="String(row.id)" :data-testid="`section-${row['登记编号']}`">
            <td>{{ row['登记编号'] }}</td>
            <td>{{ row['地块编号'] }}</td>
            <td>{{ row['清查时段'] }}</td>
            <td>{{ row['清查结论'] }}</td>
            <td>{{ row['实查面积'] || '—' }}</td>
            <td>{{ row['处置去向'] || '无' }}</td>
            <td>{{ row['负责人'] }}</td>
            <td>{{ row.status }}</td>
            <td class="row-actions">
              <button
                v-if="row['处置去向'] === '待处置'"
                class="link" type="button"
                :data-testid="`open-disposition-${row['登记编号']}`"
                @click="openDisposition(row)"
              >打开处置入口</button>
              <button
                v-if="row['处置去向'] === '当日实查' || row['处置去向'] === '另行补报'"
                class="link" type="button"
                :data-testid="`trace-${row['登记编号']}`"
                @click="showTrace(row)"
              >回查</button>
              <button
                v-if="row.status === '已确认' && (!row['处置去向'] || row['处置去向'] === '无')"
                class="link" type="button"
                :data-testid="`withdraw-${row['登记编号']}`"
                @click="openWithdraw(row)"
              >撤回实查</button>
            </td>
          </tr>
          <tr v-if="!sections.length"><td colspan="9" class="empty-state">暂无清查记录，请先在「清查记录」模块登记</td></tr>
        </tbody>
      </table></div>

      <div v-if="trace" class="trace-panel" data-testid="trace-panel">
        <h4>区段回查：{{ trace.区段.登记编号 }}（{{ trace.区段.地块编号 }} {{ trace.区段.清查时段 }}）</h4>
        <dl class="trace-grid">
          <dt>责任人</dt><dd data-testid="trace-owner">{{ trace.责任人 }}</dd>
          <dt>当日结论 / 处置去向</dt><dd>{{ trace.区段.清查结论 }} / {{ trace.区段.处置去向 }}</dd>
          <dt>阳性证据</dt>
          <dd data-testid="trace-evidence">
            <template v-if="trace.阳性证据">
              {{ trace.阳性证据['登记编号'] }}：{{ trace.阳性证据['影像描述'] }}（{{ trace.阳性证据['拍摄时间'] }}）
            </template>
            <template v-else>无</template>
          </dd>
          <dt>后续处置</dt>
          <dd data-testid="trace-task">
            <template v-if="trace.后续处置">
              {{ trace.后续处置['登记编号'] }}（{{ trace.后续处置['完成状态'] }}）：{{ trace.后续处置['任务内容'] }}
            </template>
            <template v-else>无</template>
          </dd>
          <dt>补报记录</dt>
          <dd data-testid="trace-pest">
            <template v-if="trace.补报记录">
              {{ trace.补报记录['登记编号'] }}（{{ trace.补报记录.status }}）：{{ trace.补报记录['备注说明'] }}
            </template>
            <template v-else>无</template>
          </dd>
          <dt>覆盖提示</dt><dd>{{ trace.覆盖提示 }}</dd>
        </dl>
      </div>
    </section>

    <section class="board-card" data-testid="photo-card">
      <h3>迟到阳性照片</h3>
      <p class="page-desc">同一时段实查记为未见后补传的照片，验真后给当地巡检员派发后续处置。</p>
      <div class="table-scroll"><table class="data-table">
        <thead>
          <tr><th>登记编号</th><th>拍摄时间</th><th>拍摄地点</th><th>影像描述</th><th>负责人</th><th>验真状态</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="photo in positivePhotos" :key="String(photo.id)" :data-testid="`photo-${photo['登记编号']}`">
            <td>{{ photo['登记编号'] }}</td>
            <td>{{ photo['拍摄时间'] }}</td>
            <td>{{ photo['拍摄地点'] }}</td>
            <td>{{ photo['影像描述'] }}</td>
            <td>{{ photo['负责人'] }}</td>
            <td>{{ photo['验真状态'] || '未验真' }}</td>
            <td class="row-actions">
              <button
                v-if="photo['验真状态'] !== '已验真'"
                class="link" type="button"
                :data-testid="`verify-${photo['登记编号']}`"
                @click="verifyPhoto(photo)"
              >验真并派发处置</button>
            </td>
          </tr>
          <tr v-if="!positivePhotos.length"><td colspan="7" class="empty-state">暂无阳性照片</td></tr>
        </tbody>
      </table></div>
    </section>

    <section class="board-card" data-testid="report-card">
      <h3>总结报告回执核对</h3>
      <p class="page-desc">报告审核必须关联清查覆盖回执；实查覆盖变化后需重新关联当前回执。</p>
      <div class="table-scroll"><table class="data-table">
        <thead>
          <tr><th>登记编号</th><th>报告周期</th><th>覆盖地块</th><th>清查回执</th><th>核对结果</th><th>状态</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="report in reports" :key="String(report.id)" :data-testid="`report-${report['登记编号']}`">
            <td>{{ report['登记编号'] }}</td>
            <td>{{ report['报告周期'] }}</td>
            <td>{{ report['覆盖地块'] }}</td>
            <td>{{ report['清查回执'] || '未关联' }}</td>
            <td :data-testid="`report-check-${report['登记编号']}`">{{ receiptCheck(report) }}</td>
            <td>{{ report.status }}</td>
            <td class="row-actions">
              <button
                v-if="receiptCheck(report) !== '一致'"
                class="link" type="button"
                :data-testid="`link-receipt-${report['登记编号']}`"
                @click="linkReceipt(report)"
              >关联当前回执</button>
            </td>
          </tr>
          <tr v-if="!reports.length"><td colspan="7" class="empty-state">暂无总结报告</td></tr>
        </tbody>
      </table></div>
    </section>

    <div v-if="withdrawTarget" class="modal-backdrop" data-testid="withdraw-modal">
      <form class="modal" @submit.prevent="submitWithdraw">
        <h3>撤回实查：{{ withdrawTarget['登记编号'] }}</h3>
        <p class="page-desc">已撤回的实查必须保留撤回说明，且不再纳入下一次报告覆盖。</p>
        <label class="create-field">
          <span>撤回说明</span>
          <input v-model="withdrawNote" data-testid="withdraw-note" required placeholder="例如：时段填错，实为下午实查" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="withdrawTarget = null">取消</button>
          <button class="btn primary" data-testid="withdraw-submit" type="submit">确认撤回</button>
        </div>
      </form>
    </div>

    <div v-if="dispositionTarget" class="modal-backdrop" data-testid="disposition-modal">
      <div class="modal">
        <h3>处置入口：{{ dispositionTarget['登记编号'] }}</h3>
        <p class="page-desc">
          {{ dispositionTarget['地块编号'] }} {{ dispositionTarget['清查时段'] }} 实查记为未见，
          迟到阳性照片「{{ dispositionTarget['阳性证据'] }}」已验真。请核对证据归当日实查结论，还是另行补报。
        </p>
        <div class="page-actions">
          <button class="btn" type="button" @click="dispositionTarget = null">取消</button>
          <button class="btn" data-testid="resolve-supplementary" type="button" @click="resolve('另行补报')">另行补报</button>
          <button class="btn primary" data-testid="resolve-sameday" type="button" @click="resolve('当日实查')">归当日实查结论</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { runAction, updateEntry } from '@/api/local-service'
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import { buildCoverageReceipt } from '@/services/clearance-coverage'
import {
  isPositivePhoto,
  resolveDisposition,
  traceSection,
  verifyLatePositivePhoto,
} from '@/services/disposition-service'
import type { DispositionChoice, SectionTrace } from '@/services/disposition-service'

const sections = ref<EntryRow[]>([])
const reports = ref<EntryRow[]>([])
const positivePhotos = ref<EntryRow[]>([])
const receipt = ref(buildCoverageReceipt([], []))
const trace = ref<SectionTrace | null>(null)
const message = ref('')
const errorMessage = ref('')
const withdrawTarget = ref<EntryRow | null>(null)
const withdrawNote = ref('')
const dispositionTarget = ref<EntryRow | null>(null)

const receiptId = computed(() => receipt.value.回执编号)

function reload() {
  const clearanceRows = listRows('clearance')
  sections.value = [...clearanceRows]
  reports.value = [...listRows('report')]
  positivePhotos.value = listRows('photo_album').filter(
    (row) => isPositivePhoto(row) && String(row['验真状态'] ?? '') !== '已验真',
  )
  receipt.value = buildCoverageReceipt(clearanceRows, listRows('plot'))
}

function receiptCheck(report: EntryRow): string {
  const linked = String(report['清查回执'] ?? '').trim()
  if (!linked) return '未关联'
  return linked === receiptId.value ? '一致' : '不一致'
}

async function copyReceiptId() {
  try {
    await navigator.clipboard.writeText(receiptId.value)
    message.value = `回执编号 ${receiptId.value} 已复制，可粘贴到总结报告的清查回执`
  } catch {
    message.value = `当前回执编号：${receiptId.value}`
  }
}

function linkReceipt(report: EntryRow) {
  const result = updateEntry('report', Number(report.id), { 清查回执: receiptId.value })
  message.value = result.ok ? `报告 ${report['登记编号']} 已关联当前回执 ${receiptId.value}` : result.message
  reload()
}

function openWithdraw(row: EntryRow) {
  withdrawNote.value = String(row['撤回说明'] ?? '')
  withdrawTarget.value = row
}

function submitWithdraw() {
  const target = withdrawTarget.value
  if (!target) return
  updateEntry('clearance', Number(target.id), { 撤回说明: withdrawNote.value.trim() })
  const result = runAction('clearance', Number(target.id), '撤回实查')
  if (result.ok) {
    message.value = `${target['登记编号']} 已撤回并保留撤回说明，下一次报告不再纳入其覆盖`
    withdrawTarget.value = null
  } else {
    errorMessage.value = result.message
  }
  reload()
}

function verifyPhoto(photo: EntryRow) {
  const result = verifyLatePositivePhoto(Number(photo.id))
  if (result.ok) {
    message.value = result.message
  } else {
    errorMessage.value = result.message
  }
  reload()
}

function openDisposition(row: EntryRow) {
  dispositionTarget.value = row
}

function resolve(choice: DispositionChoice) {
  const target = dispositionTarget.value
  if (!target) return
  const result = resolveDisposition(Number(target.id), choice)
  if (result.ok) {
    message.value = result.message
    dispositionTarget.value = null
    trace.value = traceSection(Number(target.id))
  } else {
    errorMessage.value = result.message
  }
  reload()
}

function showTrace(row: EntryRow) {
  trace.value = traceSection(Number(row.id))
}

onMounted(() => {
  message.value = ''
  errorMessage.value = ''
  reload()
})
</script>

<style scoped>
.board-card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
  margin-bottom: 16px;
}
.board-card h3 { margin: 0 0 10px; }
.board-card h4 { margin: 12px 0 8px; }
.board-message {
  background: #e7f4ec;
  border: 1px solid #b7ddc6;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 13px;
}
.receipt-head {
  display: flex;
  align-items: center;
  gap: 24px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.receipt-id {
  display: block;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 20px;
}
.chip-line { margin: 6px 0; font-size: 13px; }
.chip {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 10px;
  margin-right: 6px;
  font-size: 12px;
}
.chip.ok { background: #e7f4ec; color: #175849; }
.chip.unknown { background: #fdf0e4; color: #8a4b12; }
.chip.dup { background: #eef2f7; color: #475569; }
.chip.none { background: #f1f5f9; color: var(--muted); }
.withdrawn-block { margin-top: 10px; }
.trace-panel {
  margin-top: 12px;
  border-top: 1px solid var(--border);
  padding-top: 10px;
}
.trace-grid {
  display: grid;
  grid-template-columns: 140px 1fr;
  gap: 6px 12px;
  margin: 0;
  font-size: 13px;
}
.trace-grid dt { color: var(--muted); }
.trace-grid dd { margin: 0; }
</style>
