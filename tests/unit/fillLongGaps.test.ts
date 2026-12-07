import { describe, expect, it } from 'vitest'
import { fillLongGaps } from '@components/netWorth/helpers/fillLongGaps'

describe('fillLongGaps', () => {
  it('fills a 2020-03-31 → 2023-09-01 gap with month-starts at the earlier balance', () => {
    const filled = fillLongGaps([
      { date: '2020-03-31', balance: 18346.23 },
      { date: '2023-09-01', balance: 18346.23 },
      { date: '2023-10-13', balance: 18156.11 },
    ])
    const fills = filled.slice(1, -2)
    expect(filled[0]).toEqual({ date: '2020-03-31', balance: 18346.23 })
    expect(fills[0]).toEqual({ date: '2020-04-01', balance: 18346.23 })
    expect(fills.at(-1)).toEqual({ date: '2023-08-01', balance: 18346.23 })
    expect(fills).toHaveLength(41)
    expect(fills.every((p) => p.balance === 18346.23)).toBe(true)
    expect(filled.slice(-2)).toEqual([
      { date: '2023-09-01', balance: 18346.23 },
      { date: '2023-10-13', balance: 18156.11 },
    ])
  })

  it('leaves gaps of 300 days or less alone', () => {
    const points = [
      { date: '2025-01-05', balance: 2 },
      { date: '2025-11-01', balance: 1 },
    ]
    expect(fillLongGaps(points)).toEqual(points)
  })

  it('does not duplicate a month-start that is already a real point', () => {
    const filled = fillLongGaps([
      { date: '2020-01-01', balance: 5 },
      { date: '2021-03-01', balance: 4 },
    ])
    expect(filled.filter((p) => p.date === '2021-03-01')).toEqual([{ date: '2021-03-01', balance: 4 }])
  })
})
