/**
 * 清查记录与迟到阳性处置闭环测试
 *
 * 验收流程：手机分别上报实查无发现和未覆盖 → 报告负责人准备确认时补交同一时段阳性照片
 * → 验真后给当地巡检员派发后续处置 → 巡检员从处置入口核对归当日还是续报
 * → 办结后从原区段回查责任人与证据，实查覆盖不翻倍。
 */
import { beforeEach, describe, expect, it } from 'vitest'

import { createEntry, runAction, updateEntry } from '@/api/local-service'
import { listRows, resetRows } from '@/data/local-store'
import * as clearance from '@/domain/clearance'
import { buildCoverageReceipt, computeCoverage } from '@/services/clearance-coverage'
import {
  findSectionForPhoto,
  resolveDisposition,
  traceSection,
  verifyLatePositivePhoto,
} from '@/services/disposition-service'

const MODULES = ['clearance', 'plot', 'report', 'photo_album', 'task_assign', 'pest']

beforeEach(() => {
  window.localStorage.clear()
  for (const key of MODULES) resetRows(key)
})

function seedClearance() {
  return listRows('clearance')
}

function seedPlots() {
  return listRows('plot')
}

describe('clearance 模块登记与校验', () => {
  it('实查无发现必须填写实查面积', () => {
    const errors = clearance.validate({
      清查日期: '2026-09-28',
      地块编号: 'PLOT-A01',
      清查时段: '2026-09-28 上午',
      清查结论: '实查无发现',
      实查面积: '',
    })
    expect(errors).toContain('实查面积（实查记录需为大于0的数字）')
  })

  it('未覆盖不得填写实查面积，留空则通过', () => {
    const withArea = clearance.validate({
      清查日期: '2026-09-28',
      地块编号: 'PLOT-B01',
      清查时段: '2026-09-28 上午',
      清查结论: '未覆盖',
      实查面积: '15',
    })
    expect(withArea).toContain('实查面积（未覆盖的地块不得填写实查面积）')

    const blank = clearance.validate({
      清查日期: '2026-09-28',
      地块编号: 'PLOT-B01',
      清查时段: '2026-09-28 上午',
      清查结论: '未覆盖',
      实查面积: '',
    })
    expect(blank).toEqual([])
  })

  it('非法清查结论被拒绝', () => {
    const errors = clearance.validate({
      清查日期: '2026-09-28',
      地块编号: 'PLOT-A01',
      清查时段: '2026-09-28 上午',
      清查结论: '大概没虫',
      实查面积: '12.5',
    })
    expect(errors).toContain('清查结论（需为：实查无发现、实查有发现、未覆盖）')
  })

  it('从手机分别登记实查无发现和未覆盖', () => {
    const found = createEntry('clearance', {
      清查日期: '2026-10-02',
      地块编号: 'PLOT-C01',
      清查时段: '2026-10-02 上午',
      清查结论: '实查无发现',
      实查面积: '6.8',
      处置去向: '无',
      撤回说明: '',
      登记编号: 'CLEA-0101',
      负责人: '赵六',
      生效版本: 'v1.0',
      备注说明: '',
    })
    expect(found.ok).toBe(true)

    const uncovered = createEntry('clearance', {
      清查日期: '2026-10-02',
      地块编号: 'PLOT-B01',
      清查时段: '2026-10-02 下午',
      清查结论: '未覆盖',
      实查面积: '',
      处置去向: '',
      撤回说明: '',
      登记编号: 'CLEA-0102',
      负责人: '李四',
      生效版本: 'v1.0',
      备注说明: '',
    })
    expect(uncovered.ok).toBe(true)
  })
})

describe('撤回实查必须保留撤回说明', () => {
  it('没有撤回说明时撤回被拦下', () => {
    const result = runAction('clearance', 1, '撤回实查')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('撤回说明')
    expect(listRows('clearance').find((row) => row.id === 1)?.status).toBe('已确认')
  })

  it('填写撤回说明后可撤回，说明随记录保留', () => {
    updateEntry('clearance', 1, { 撤回说明: '面积填报错误，重新实查' })
    const result = runAction('clearance', 1, '撤回实查')
    expect(result.ok).toBe(true)
    const row = listRows('clearance').find((item) => item.id === 1)
    expect(row?.status).toBe('已撤回')
    expect(row?.['撤回说明']).toBe('面积填报错误，重新实查')
  })
})

describe('清查覆盖回执', () => {
  it('未覆盖与无记录的地块保持未知，未见必须有实查记录', () => {
    const stats = computeCoverage(seedClearance(), seedPlots())
    expect(stats.已查地块).toEqual(['PLOT-A01', 'PLOT-A02'])
    expect(stats.未见地块).toEqual(['PLOT-A01', 'PLOT-A02'])
    // B01 只有未覆盖记录、B02 实查已撤回、C01 没有任何记录 → 都保持未知
    expect(stats.未知地块).toEqual(['PLOT-B01', 'PLOT-B02', 'PLOT-C01'])
  })

  it('重复发送同一次实查不会额外增加覆盖面积，回执编号不变', () => {
    const stats = computeCoverage(seedClearance(), seedPlots())
    // A01 上午实查被 CLEA-0001/CLEA-0005 重复发送，面积只计一次
    expect(stats.重复实查).toEqual(['CLEA-0005'])
    expect(stats.覆盖面积).toBeCloseTo(12.5 + 8.2)

    const withoutDuplicate = seedClearance().filter((row) => row['登记编号'] !== 'CLEA-0005')
    const receiptA = buildCoverageReceipt(seedClearance(), seedPlots())
    const receiptB = buildCoverageReceipt(withoutDuplicate, seedPlots())
    expect(receiptA.回执编号).toBe(receiptB.回执编号)
  })

  it('已撤回的实查不纳入覆盖，撤回说明保留在回执里', () => {
    const receipt = buildCoverageReceipt(seedClearance(), seedPlots())
    expect(receipt.撤回记录).toHaveLength(1)
    expect(receipt.撤回记录[0].登记编号).toBe('CLEA-0004')
    expect(receipt.撤回记录[0].撤回说明).toContain('时段填错')
    // B02 上午实查已撤回，面积不计入
    expect(receipt.覆盖面积).toBeCloseTo(20.7)
  })

  it('撤回已确认实查后覆盖缩小，回执编号变化', () => {
    const before = buildCoverageReceipt(seedClearance(), seedPlots())
    updateEntry('clearance', 2, { 撤回说明: 'A02 记录重复，撤回' })
    runAction('clearance', 2, '撤回实查')
    const after = buildCoverageReceipt(listRows('clearance'), seedPlots())
    expect(after.覆盖面积).toBeCloseTo(12.5)
    expect(after.回执编号).not.toBe(before.回执编号)
    expect(after.撤回记录.map((item) => item.登记编号)).toContain('CLEA-0002')
  })
})

describe('报告审核核对清查覆盖回执', () => {
  it('未关联回执的报告不能进入确认流转', () => {
    const result = runAction('report', 3, '生成报告')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('清查覆盖回执')
  })

  it('关联当前回执后审核通过，覆盖变化后旧回执失效', () => {
    const receipt = buildCoverageReceipt(listRows('clearance'), seedPlots())
    updateEntry('report', 3, { 清查回执: receipt.回执编号 })
    const ok = runAction('report', 3, '生成报告')
    expect(ok.ok).toBe(true)
    expect(listRows('report').find((row) => row.id === 3)?.status).toBe('已确认')

    // 实查覆盖变化（B02 下午补查确认）后，旧回执核对失败
    runAction('clearance', 6, '确认清查')
    const stale = runAction('report', 3, '提交确认')
    expect(stale.ok).toBe(false)
    expect(stale.message).toContain('核对失败')
  })
})

describe('迟到阳性照片处置闭环', () => {
  it('照片命中同时段实查无发现的区段', () => {
    const photo = listRows('photo_album').find((row) => row['登记编号'] === 'PHOT-0005')
    expect(photo).toBeTruthy()
    const section = findSectionForPhoto(photo!)
    expect(section?.['登记编号']).toBe('CLEA-0001')
  })

  it('验真后给当地巡检员派发后续处置，且不会重复派发', () => {
    const result = verifyLatePositivePhoto(5)
    expect(result.ok).toBe(true)
    expect(result.message).toContain('张三')

    const section = listRows('clearance').find((row) => row['登记编号'] === 'CLEA-0001')
    expect(section?.['处置去向']).toBe('待处置')
    expect(section?.['阳性证据']).toBe('PHOT-0005')

    const task = listRows('task_assign').find((row) => row['登记编号'] === section?.['处置任务'])
    expect(task).toBeTruthy()
    expect(task?.['执行人员']).toBe('张三')
    expect(task?.['完成状态']).toBe('待办')
    expect(task?.pending).toBe(true)

    // 重复验真被拦下，不会生成第二笔处置
    const again = verifyLatePositivePhoto(5)
    expect(again.ok).toBe(false)
    expect(listRows('task_assign').filter((row) => row['完成状态'] === '待办')).toHaveLength(1)
  })

  it('归当日实查结论：结论翻正、待办解除、覆盖不翻倍、可回查责任人与证据', () => {
    const before = buildCoverageReceipt(listRows('clearance'), seedPlots())
    verifyLatePositivePhoto(5)
    const sectionId = Number(listRows('clearance').find((row) => row['登记编号'] === 'CLEA-0001')!.id)

    const resolved = resolveDisposition(sectionId, '当日实查')
    expect(resolved.ok).toBe(true)

    const section = listRows('clearance').find((row) => row['登记编号'] === 'CLEA-0001')!
    expect(section['清查结论']).toBe('实查有发现')
    expect(section['处置去向']).toBe('当日实查')

    // 后续处置待办明确解除
    const task = listRows('task_assign').find((row) => row['登记编号'] === section['处置任务'])!
    expect(task['完成状态']).toBe('已办结')
    expect(task.pending).toBe(false)

    // 同一地块同一时段只计一次：结论翻正后覆盖面积不翻倍
    const after = buildCoverageReceipt(listRows('clearance'), seedPlots())
    expect(after.覆盖面积).toBe(before.覆盖面积)
    expect(after.回执编号).not.toBe(before.回执编号)
    expect(after.未见地块).toEqual(['PLOT-A02'])

    // 从原区段回查责任人与证据
    const trace = traceSection(sectionId)!
    expect(trace.责任人).toBe('张三')
    expect(trace.阳性证据?.['登记编号']).toBe('PHOT-0005')
    expect(trace.后续处置?.['完成状态']).toBe('已办结')
  })

  it('另行补报：当日结论不变，生成补报草稿并回挂区段', () => {
    verifyLatePositivePhoto(5)
    const sectionId = Number(listRows('clearance').find((row) => row['登记编号'] === 'CLEA-0001')!.id)

    const resolved = resolveDisposition(sectionId, '另行补报')
    expect(resolved.ok).toBe(true)

    const section = listRows('clearance').find((row) => row['登记编号'] === 'CLEA-0001')!
    expect(section['清查结论']).toBe('实查无发现')
    expect(section['处置去向']).toBe('另行补报')
    expect(String(section['补报编号'])).toMatch(/^PEST-/)

    const pest = listRows('pest').find((row) => row['登记编号'] === section['补报编号'])!
    expect(pest.status).toBe('草稿')
    expect(pest['发现日期']).toBe('2026-09-28')
    expect(String(pest['备注说明'])).toContain('CLEA-0001')

    const trace = traceSection(sectionId)!
    expect(trace.补报记录?.['登记编号']).toBe(section['补报编号'])
    expect(trace.后续处置?.['完成状态']).toBe('已办结')
  })

  it('办结后的区段不能重复处置', () => {
    verifyLatePositivePhoto(5)
    const sectionId = Number(listRows('clearance').find((row) => row['登记编号'] === 'CLEA-0001')!.id)
    resolveDisposition(sectionId, '当日实查')
    const again = resolveDisposition(sectionId, '另行补报')
    expect(again.ok).toBe(false)
    expect(again.message).toContain('不在待处置状态')
  })
})
