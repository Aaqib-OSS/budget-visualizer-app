import { describe, expect, it } from 'vitest'
import type { NetWorthPoint } from '@types'
import { buildNetWorthChartModel } from '@charts/netWorthChartModel'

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
