import type { EntryRow } from '@/data/types'

export const MODULE = 'clearance'
export const ENTITY = '清查记录'
export const NAME = '清查记录'
export const OPERATION_TERM = '提交清查'
export const FIELDS = [
  '清查日期',
  '地块编号',
  '清查时段',
  '清查结论',
  '实查面积',
  '处置去向',
  '撤回说明',
  '登记编号',
  '负责人',
  '生效版本',
  '备注说明',
]
export const REQUIRED_FIELDS = ['清查日期', '地块编号', '清查时段', '清查结论']

/** 清查结论：实查无发现 / 实查有发现 才是有效实查；未覆盖保持未知 */
export const VALID_CONCLUSIONS = ['实查无发现', '实查有发现', '未覆盖'] as const
/** 阳性证据的处置去向：待处置 → 当日实查（并入当日结论）或 另行补报 */
export const VALID_DISPOSITIONS = ['无', '待处置', '当日实查', '另行补报'] as const

export const STATUS_ORDER = ['草稿', '待确认', '已确认', '已撤回']
export const ACTION_RULES: Record<string, string> = {
  提交清查: '待确认',
  确认清查: '已确认',
  撤回实查: '已撤回',
}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  if (missing.length) return missing

  const errors: string[] = []
  const conclusion = values['清查结论']?.trim() ?? ''
  if (!VALID_CONCLUSIONS.includes(conclusion as (typeof VALID_CONCLUSIONS)[number])) {
    errors.push(`清查结论（需为：${VALID_CONCLUSIONS.join('、')}）`)
  }
  const areaText = values['实查面积']?.trim() ?? ''
  const area = Number(areaText)
  if (conclusion === '未覆盖') {
    // 未覆盖没有实查，面积必须为空或 0
    if (areaText && area !== 0) {
      errors.push('实查面积（未覆盖的地块不得填写实查面积）')
    }
  } else if (VALID_CONCLUSIONS.includes(conclusion as (typeof VALID_CONCLUSIONS)[number])) {
    // 实查必须有面积，否则「未见病虫害」没有实查依据
    if (!areaText || Number.isNaN(area) || area <= 0) {
      errors.push('实查面积（实查记录需为大于0的数字）')
    }
  }
  const disposition = values['处置去向']?.trim() ?? ''
  if (disposition && !VALID_DISPOSITIONS.includes(disposition as (typeof VALID_DISPOSITIONS)[number])) {
    errors.push(`处置去向（需为：${VALID_DISPOSITIONS.join('、')}）`)
  }
  return errors
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

/**
 * 动作级规则：已撤回的实查必须保留撤回说明，
 * 没有说明的实查不允许撤回。
 */
export function actionGuard(action: string, row: EntryRow): string | null {
  if (action === '撤回实查' && !String(row['撤回说明'] ?? '').trim()) {
    return '已撤回的实查必须保留撤回说明：请先填写撤回说明再撤回'
  }
  return null
}

export function domainSnapshot(rows: EntryRow[]) {
  const conclusionCounts: Record<string, number> = {}
  for (const row of rows) {
    const conclusion = String(row['清查结论'] ?? '')
    conclusionCounts[conclusion] = (conclusionCounts[conclusion] ?? 0) + 1
  }
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    conclusionCounts,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
