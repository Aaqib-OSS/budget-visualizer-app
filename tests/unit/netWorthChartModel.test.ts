import { describe, expect, it } from 'vitest'
import type { NetWorthPoint } from '@types'
import { buildNetWorthChartModel, describeNetWorthDate } from '@charts/netWorthChartModel'

const pt = (date: string, over: Partial<NetWorthPoint> = {}): NetWorthPoint => ({
  date,
  assets: 1000,
  liabilities: 400,
  netWorth: 600,
  staleAccountIds: [],
  newAccountIds: [],
  ...over,
})

describe('buildNetWorthChartModel', () => {
  it('returns empty series for no points', () => {
    expect(buildNetWorthChartModel([])).toEqual({
      netWorthLine: [],
      assetsArea: [],
      debtsArea: [],
      newAccountMarkers: [],
      staleRanges: [],
    })
  })

  it('draws debts negative and keeps assets and net worth as given', () => {
    const m = buildNetWorthChartModel([pt('2026-03-01', { assets: 1000, liabilities: 1500, netWorth: -500 })])
    expect(m.debtsArea[0]?.value).toBe(-1500)
    expect(m.assetsArea[0]?.value).toBe(1000)
    expect(m.netWorthLine[0]?.value).toBe(-500)
  })

  it('merges consecutive stale days into one range', () => {
    const m = buildNetWorthChartModel([
      pt('2026-03-01'),
      pt('2026-03-02', { staleAccountIds: [1] }),
      pt('2026-03-03', { staleAccountIds: [1, 2] }),
      pt('2026-03-04'),
      pt('2026-03-05', { staleAccountIds: [2] }),
    ])
    expect(m.staleRanges.map((r) => [r.start.toISOString(), r.end.toISOString()])).toEqual([
      ['2026-03-02T00:00:00.000Z', '2026-03-03T00:00:00.000Z'],
      ['2026-03-05T00:00:00.000Z', '2026-03-05T00:00:00.000Z'],
    ])
  })

  it('marks only days with new accounts, with the count', () => {
    const m = buildNetWorthChartModel([
      pt('2026-03-01'),
      pt('2026-03-02', { newAccountIds: [7, 8] }),
      pt('2026-03-03'),
    ])
    expect(m.newAccountMarkers).toHaveLength(1)
    expect(m.newAccountMarkers[0]?.count).toBe(2)
    expect(m.newAccountMarkers[0]?.date.toISOString()).toBe('2026-03-02T00:00:00.000Z')
  })

  it('parses dates as calendar days without shifting under America/New_York', () => {
    expect(process.env.TZ).toBe('America/New_York')
    const m = buildNetWorthChartModel([pt('2026-03-08'), pt('2026-11-01')])
    // UTC midnight is the calendar day in every zone; the chart scale is scaleUtc.
    expect(m.netWorthLine.map((p) => p.date.toISOString())).toEqual([
      '2026-03-08T00:00:00.000Z',
      '2026-11-01T00:00:00.000Z',
    ])
  })
})

describe('describeNetWorthDate', () => {
  const model = buildNetWorthChartModel([
    pt('2026-03-01'),
    pt('2026-03-02', { staleAccountIds: [1] }),
    pt('2026-03-03', { staleAccountIds: [1], newAccountIds: [7, 8] }),
    pt('2026-03-04'),
  ])

  it('reports the date and the three totals, with no extra lines on a plain day', () => {
    expect(describeNetWorthDate(model, 0)).toEqual({
      title: 'Mar 01, 2026',
      lines: ['Net worth $600.00 · Assets $1,000.00 · Debts $400.00'],
    })
  })

  it('adds the carried-forward line inside a stale range, including its last day', () => {
    expect(describeNetWorthDate(model, 1)?.lines).toContain('Some balances carried forward')
    expect(describeNetWorthDate(model, 2)?.lines).toContain('Some balances carried forward')
    expect(describeNetWorthDate(model, 3)?.lines).not.toContain('Some balances carried forward')
  })

  it('adds the new-account line with the count on a marker day only', () => {
    expect(describeNetWorthDate(model, 2)?.lines).toContain('New account linked (2)')
    expect(describeNetWorthDate(model, 1)?.lines.join()).not.toContain('New account')
  })

  it('is null outside the series', () => {
    expect(describeNetWorthDate(model, 9)).toBeNull()
  })
})
