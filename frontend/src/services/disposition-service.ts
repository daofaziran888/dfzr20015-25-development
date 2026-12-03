/**
 * 迟到阳性处置编排
 *
 * 场景：同一时段现场实查记为未见，负责人确认清查报告时收到迟到的阳性照片。
 * - 照片验真后，给该区段的当地巡检员派发一笔后续处置（待办）；
 * - 巡检员从处置入口核对阳性证据归「当日实查」结论还是「另行补报」；
 * - 办结后待办明确解除，从原区段可回查责任人与证据，实查覆盖不会翻倍。
 */
import { createEntry, updateEntry } from '@/api/local-service'
import { listRows } from '@/data/local-store'
import type { ActionResult, EntryRow } from '@/data/types'

export const PHOTO_MODULE = 'photo_album'
export const CLEARANCE_MODULE = 'clearance'
export const TASK_MODULE = 'task_assign'
export const PEST_MODULE = 'pest'

/** 影像描述里出现这些特征即视为阳性证据候选 */
const POSITIVE_PATTERN = /(病|虫|瘟|危害|若虫|螟|蚜|锈)/

export function isPositivePhoto(photo: EntryRow): boolean {
  return POSITIVE_PATTERN.test(String(photo['影像描述'] ?? ''))
}

export function photoDate(photo: EntryRow): string {
  return String(photo['拍摄时间'] ?? '').slice(0, 10)
}

/** PLOT-A01 → A01，用于和照片拍摄地点文字匹配 */
export function plotShortCode(plotCode: string): string {
  return plotCode.replace(/^PLOT-/i, '')
}

/** 找到照片对应的「同一时段实查记为未见」的已确认清查区段 */
export function findSectionForPhoto(photo: EntryRow): EntryRow | undefined {
  const date = photoDate(photo)
  const location = String(photo['拍摄地点'] ?? '')
  return listRows(CLEARANCE_MODULE).find(
    (row) =>
      row.status === '已确认' &&
      row['清查结论'] === '实查无发现' &&
      String(row['清查日期'] ?? '') === date &&
      location.includes(plotShortCode(String(row['地块编号'] ?? ''))),
  )
}

function nextCode(moduleKey: string, prefix: string): string {
  const used = listRows(moduleKey)
    .map((row) => String(row['登记编号'] ?? ''))
    .map((code) => (code.startsWith(`${prefix}-`) ? Number(code.slice(prefix.length + 1)) : 0))
  const next = Math.max(0, ...used.map((n) => (Number.isFinite(n) ? n : 0))) + 1
  return `${prefix}-${String(next).padStart(4, '0')}`
}

function plusDays(isoDate: string, days: number): string {
  const base = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(base.getTime())) return isoDate
  base.setDate(base.getDate() + days)
  return base.toISOString().slice(0, 10)
}

/**
 * 验真迟到阳性照片：命中同时段实查无发现的区段后，
 * 给该区段负责人（当地巡检员）派发后续处置待办，区段暂缓按无发现办结。
 * 重复验真同一照片、同一区段不会重复派发。
 */
export function verifyLatePositivePhoto(photoId: number): ActionResult {
  const photo = listRows(PHOTO_MODULE).find((row) => Number(row.id) === photoId)
  if (!photo) {
    return { ok: false, message: `没有找到编号为 ${photoId} 的照片记录` }
  }
  if (String(photo['验真状态'] ?? '') === '已验真') {
    return { ok: false, message: `照片 ${photo['登记编号']} 已验真，请勿重复处置` }
  }
  if (!isPositivePhoto(photo)) {
    return { ok: false, message: '影像描述未见病虫害特征，不构成阳性证据' }
  }
  const section = findSectionForPhoto(photo)
  if (!section) {
    return { ok: false, message: '未找到同时段实查无发现的清查区段，照片按普通影像归档' }
  }
  const disposition = String(section['处置去向'] ?? '')
  if (disposition === '待处置') {
    return { ok: false, message: `区段 ${section['登记编号']} 已在处置中，勿重复派发` }
  }
  if (disposition === '当日实查' || disposition === '另行补报') {
    return { ok: false, message: `区段 ${section['登记编号']} 已办结（${disposition}），勿重复派发` }
  }

  const taskCode = nextCode(TASK_MODULE, 'TASK')
  const created = createEntry(TASK_MODULE, {
    任务内容: `后续处置：${section['地块编号']} ${section['清查时段']} 迟到阳性照片复核（证据 ${photo['登记编号']}）`,
    执行人员: String(section['负责人'] ?? ''),
    截止日期: plusDays(photoDate(photo), 3),
    完成状态: '待办',
    登记编号: taskCode,
    负责人: String(section['负责人'] ?? ''),
    生效版本: 'v1.0',
    备注说明: `源自区段 ${section['登记编号']}，验真照片 ${photo['登记编号']}`,
  })
  if (!created.ok) return created

  updateEntry(CLEARANCE_MODULE, Number(section.id), {
    处置去向: '待处置',
    阳性证据: String(photo['登记编号'] ?? ''),
    处置任务: taskCode,
  })
  updateEntry(PHOTO_MODULE, photoId, { 验真状态: '已验真' })
  return {
    ok: true,
    message: `照片已验真，已为 ${section['负责人']} 派发后续处置（${taskCode}），区段 ${section['登记编号']} 暂缓按无发现办结`,
  }
}

export type DispositionChoice = '当日实查' | '另行补报'

/**
 * 巡检员从处置入口办结区段：
 * - 当日实查：阳性证据并入当日实查结论，清查结论翻正为实查有发现；
 * - 另行补报：当日结论不变，自动生成病虫害补报草稿并回挂区段；
 * 办结后派发的后续处置待办明确解除。
 */
export function resolveDisposition(clearanceId: number, choice: DispositionChoice): ActionResult {
  const section = listRows(CLEARANCE_MODULE).find((row) => Number(row.id) === clearanceId)
  if (!section) {
    return { ok: false, message: `没有找到编号为 ${clearanceId} 的清查记录` }
  }
  if (String(section['处置去向'] ?? '') !== '待处置') {
    return { ok: false, message: `区段 ${section['登记编号']} 不在待处置状态，当前去向「${section['处置去向'] || '无'}」` }
  }

  const updates: Record<string, string> = { 处置去向: choice }
  let tail = ''
  if (choice === '当日实查') {
    // 阳性证据进入当日实查结论：同一地块同一时段翻正，覆盖面积不翻倍
    updates['清查结论'] = '实查有发现'
    tail = '，当日实查结论已翻正为实查有发现'
  } else {
    const pestCode = nextCode(PEST_MODULE, 'PEST')
    const supplementary = createEntry(PEST_MODULE, {
      发现日期: String(section['清查日期'] ?? ''),
      病虫种类: '待鉴定',
      发生程度: '轻度',
      危害部位: '',
      登记编号: pestCode,
      负责人: String(section['负责人'] ?? ''),
      生效版本: 'v1.0',
      备注说明: `迟到阳性补报：证据 ${section['阳性证据']}，源自区段 ${section['登记编号']}，请补充鉴定与发生程度`,
    })
    if (!supplementary.ok) return supplementary
    updates['补报编号'] = pestCode
    tail = `，已生成补报草稿 ${pestCode}`
  }
  updateEntry(CLEARANCE_MODULE, clearanceId, updates)

  // 解除待办：办结派发给当地巡检员的后续处置
  const task = listRows(TASK_MODULE).find(
    (row) => String(row['登记编号'] ?? '') === String(section['处置任务'] ?? '') && row['完成状态'] === '待办',
  )
  if (task) {
    updateEntry(TASK_MODULE, Number(task.id), { 完成状态: '已办结', pending: false })
  }
  return {
    ok: true,
    message: `区段 ${section['登记编号']} 已办结（${choice}）${tail}，后续处置待办已解除`,
  }
}

export type SectionTrace = {
  区段: {
    登记编号: string
    地块编号: string
    清查时段: string
    清查结论: string
    处置去向: string
  }
  责任人: string
  阳性证据: EntryRow | null
  后续处置: EntryRow | null
  补报记录: EntryRow | null
  覆盖提示: string
}

function findByCode(moduleKey: string, code: string): EntryRow | null {
  if (!code) return null
  return listRows(moduleKey).find((row) => String(row['登记编号'] ?? '') === code) ?? null
}

/** 从原区段回查：责任人、阳性证据、后续处置与补报记录 */
export function traceSection(clearanceId: number): SectionTrace | null {
  const section = listRows(CLEARANCE_MODULE).find((row) => Number(row.id) === clearanceId)
  if (!section) return null
  return {
    区段: {
      登记编号: String(section['登记编号'] ?? ''),
      地块编号: String(section['地块编号'] ?? ''),
      清查时段: String(section['清查时段'] ?? ''),
      清查结论: String(section['清查结论'] ?? ''),
      处置去向: String(section['处置去向'] ?? '') || '无',
    },
    责任人: String(section['负责人'] ?? ''),
    阳性证据: findByCode(PHOTO_MODULE, String(section['阳性证据'] ?? '')),
    后续处置: findByCode(TASK_MODULE, String(section['处置任务'] ?? '')),
    补报记录: findByCode(PEST_MODULE, String(section['补报编号'] ?? '')),
    覆盖提示: '同一地块同一时段只计一次实查面积，结论翻正不会翻倍',
  }
}
