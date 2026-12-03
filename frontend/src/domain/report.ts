import type { EntryRow } from '@/data/types'
import { buildCoverageReceipt } from '@/services/clearance-coverage'

export const MODULE = 'report'
export const ENTITY = '巡检报告'
export const NAME = '总结报告'
export const OPERATION_TERM = "生成报告"
export const FIELDS = ["报告周期", "覆盖地块", "问题汇总", "建议措施", "清查回执", "登记编号", "负责人", "生效版本", "备注说明"]
export const REQUIRED_FIELDS = ["报告周期", "覆盖地块", "问题汇总"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"生成报告": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

/** 报告进入确认流转的动作，审核时必须关联并核对清查覆盖回执 */
const REVIEW_ACTIONS = ['生成报告', '提交确认']

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

/**
 * 报告审核挂钩：必须关联清查覆盖回执，且回执编号与当前实查覆盖一致。
 * 实查被撤回、迟到阳性翻正结论等变化都会让旧回执失效，审核被拦下重新核对。
 */
export function actionGuard(
  action: string,
  row: EntryRow,
  ctx: { listRows: (key: string) => EntryRow[] },
): string | null {
  if (!REVIEW_ACTIONS.includes(action)) return null
  const linked = String(row['清查回执'] ?? '').trim()
  if (!linked) {
    return '报告审核需关联清查覆盖回执：请先在报告中填写清查回执编号'
  }
  const receipt = buildCoverageReceipt(ctx.listRows('clearance'), ctx.listRows('plot'))
  if (receipt.回执编号 !== linked) {
    return `清查覆盖回执核对失败：报告关联「${linked}」，当前有效回执为「${receipt.回执编号}」，请重新核对实查覆盖`
  }
  return null
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
