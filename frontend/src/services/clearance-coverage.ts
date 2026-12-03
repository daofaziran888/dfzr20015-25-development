/**
 * 清查覆盖回执
 *
 * 从清查记录（clearance）汇总实查覆盖：
 * - 「未见病虫害」必须有该地块及时段的已确认实查记录，没巡查过的地块保持未知；
 * - 同一地块同一时段重复发送的实查只计一次面积，不会额外增加覆盖；
 * - 已撤回的实查不纳入覆盖，但保留撤回说明供审计；
 * - 回执编号由有效覆盖内容决定，内容不变编号不变，报告审核据此核对。
 */
import type { EntryRow } from '@/data/types'

export const CLEARANCE_MODULE = 'clearance'
export const PLOT_MODULE = 'plot'

/** 实查区段的去重键：同一地块同一时段视为同一次实查 */
export function surveyKeyOf(row: EntryRow): string {
  return `${String(row['地块编号'] ?? '')}@${String(row['清查时段'] ?? '')}`
}

export type CoveredSection = {
  key: string
  登记编号: string
  地块编号: string
  清查时段: string
  清查结论: string
  实查面积: number
}

export type WithdrawnSection = {
  登记编号: string
  地块编号: string
  清查时段: string
  撤回说明: string
}

export type CoverageStats = {
  /** 去重后的实查覆盖面积（亩），重复实查只计一次 */
  覆盖面积: number
  /** 有已确认实查记录的地块 */
  已查地块: string[]
  /** 实查均为无发现的地块（「未见病虫害」成立） */
  未见地块: string[]
  /** 未覆盖或没有任何已确认实查记录的地块，保持未知 */
  未知地块: string[]
  /** 去重后纳入覆盖的实查区段 */
  实查区段: CoveredSection[]
  /** 重复发送的实查登记编号（面积不重复计） */
  重复实查: string[]
  /** 已撤回的实查及撤回说明，不纳入覆盖 */
  撤回记录: WithdrawnSection[]
}

export function computeCoverage(clearanceRows: EntryRow[], plotRows: EntryRow[]): CoverageStats {
  const confirmed = clearanceRows.filter((row) => row.status === '已确认')
  const withdrawn = clearanceRows.filter((row) => row.status === '已撤回')

  // 同一地块同一时段只认第一次实查，重复发送不额外增加覆盖面积
  const firstByKey = new Map<string, EntryRow>()
  const 重复实查: string[] = []
  for (const row of confirmed) {
    const key = surveyKeyOf(row)
    if (firstByKey.has(key)) {
      重复实查.push(String(row['登记编号'] ?? ''))
      continue
    }
    firstByKey.set(key, row)
  }

  const 实查区段: CoveredSection[] = []
  for (const [key, row] of firstByKey) {
    if (row['清查结论'] === '未覆盖') continue // 未覆盖不计面积，地块保持未知
    实查区段.push({
      key,
      登记编号: String(row['登记编号'] ?? ''),
      地块编号: String(row['地块编号'] ?? ''),
      清查时段: String(row['清查时段'] ?? ''),
      清查结论: String(row['清查结论'] ?? ''),
      实查面积: Number(row['实查面积']) || 0,
    })
  }

  const 覆盖面积 = 实查区段.reduce((sum, section) => sum + section.实查面积, 0)
  const 已查地块 = [...new Set(实查区段.map((section) => section.地块编号))]
  // 未见地块：该地块所有实查区段结论都是无发现
  const 未见地块 = 已查地块.filter((code) =>
    实查区段.filter((section) => section.地块编号 === code).every((section) => section.清查结论 === '实查无发现'),
  )
  const plotCodes = plotRows.map((row) => String(row['地块编号'] ?? '')).filter(Boolean)
  const 未知地块 = plotCodes.filter((code) => !已查地块.includes(code))

  const 撤回记录: WithdrawnSection[] = withdrawn.map((row) => ({
    登记编号: String(row['登记编号'] ?? ''),
    地块编号: String(row['地块编号'] ?? ''),
    清查时段: String(row['清查时段'] ?? ''),
    撤回说明: String(row['撤回说明'] ?? '') || '（未填写撤回说明）',
  }))

  return { 覆盖面积, 已查地块, 未见地块, 未知地块, 实查区段, 重复实查, 撤回记录 }
}

/** 内容寻址的稳定散列：同样的覆盖内容得到同样的回执编号 */
function stableHash(text: string): string {
  let hash = 5381
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0
  }
  return hash.toString(36)
}

export type CoverageReceipt = CoverageStats & {
  回执编号: string
  统计时点: string
}

/**
 * 生成清查覆盖回执。回执编号只取决于有效覆盖内容：
 * 重复发送同一次实查编号不变；撤回、结论翻正等变化都会得到新编号，
 * 因此报告上关联的旧回执会在审核时核对失败。
 */
export function buildCoverageReceipt(
  clearanceRows: EntryRow[],
  plotRows: EntryRow[],
  now: Date = new Date(),
): CoverageReceipt {
  const stats = computeCoverage(clearanceRows, plotRows)
  const canonical = JSON.stringify({
    covered: stats.实查区段
      .map((section) => [section.key, section.清查结论, section.实查面积])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    unknown: [...stats.未知地块].sort(),
    withdrawn: stats.撤回记录.map((item) => item.登记编号).sort(),
  })
  return { ...stats, 回执编号: `COVR-${stableHash(canonical)}`, 统计时点: now.toISOString() }
}
