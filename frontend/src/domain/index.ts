import type { EntryRow } from '@/data/types'
import * as plot from './plot'
import * as inspection from './inspection'
import * as pest from './pest'
import * as treatment from './treatment'
import * as fertilizer from './fertilizer'
import * as irrigation from './irrigation'
import * as growth from './growth'
import * as sowing from './sowing'
import * as soil from './soil'
import * as harvest from './harvest'
import * as draft from './draft'
import * as sync_queue from './sync_queue'
import * as equipment from './equipment'
import * as task_assign from './task_assign'
import * as marker from './marker'
import * as photo_album from './photo_album'
import * as report from './report'
import * as offline_cache from './offline_cache'
import * as clearance from './clearance'

/** 领域模块契约：validate / actionTarget 必填，actionGuard 按需实现 */
export interface DomainModule {
  validate(values: Record<string, string>): string[]
  actionTarget(action: string): string | undefined
  /**
   * 动作级业务规则：返回错误文案则阻止动作，返回 null 放行。
   * ctx.listRows 可读取其他模块的当前记录，用于跨模块核对（如报告核对清查覆盖回执）。
   */
  actionGuard?: (
    action: string,
    row: EntryRow,
    ctx: { listRows: (key: string) => EntryRow[] },
  ) => string | null
  domainSnapshot?: (rows: EntryRow[]) => unknown
}

const DOMAINS: Record<string, DomainModule> = {
  plot,
  inspection,
  pest,
  treatment,
  fertilizer,
  irrigation,
  growth,
  sowing,
  soil,
  harvest,
  draft,
  sync_queue,
  equipment,
  task_assign,
  marker,
  photo_album,
  report,
  offline_cache,
  clearance,
}

export function domainFor(key: string): DomainModule {
  const domain = DOMAINS[key]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
