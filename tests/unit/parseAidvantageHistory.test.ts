import { describe, expect, it } from 'vitest'
import { parseAidvantageHistory } from '@components/netWorth/helpers/parseAidvantageHistory'

/** The real export's shape (doctype glued to the header, trailing commas, newest first); made-up amounts. */
const DOCTYPE = '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.0 Transitional//EN">'
const HEADER = 'Date,Description,Principal,Interest,Fees,Total,UnpaidPrincipalBalanceValue,'
const file = (rows: string[], eol = '\n') => [DOCTYPE + HEADER, ...rows, ''].join(eol)

const rows = [
  '11/05/2026,PAYMENT,-$96.30,-$51.50,$0.00,-$147.80,"$15,077.05",',
  '10/05/2026,PAYMENT,-$97.64,-$50.16,$0.00,-$147.80,"$15,173.35",',
  '07/03/2018,PAYMENT,-$36.23,-$51.23,$0.00,-$87.46,"$8,877.10",',
  '07/03/2018,PAYMENT,$15.48,$51.23,$0.00,$66.71,"$8,913.33",',
  '07/03/2018,PAYMENT,-$163.26,-$51.25,$0.00,-$214.51,"$8,750.07",',
  '01/22/2014,DISBURSEMENT,"$23,220.17",$0.00,$0.00,"$23,220.17","$23,220.17",',
]

describe('parseAidvantageHistory', () => {
  it('strips the doctype prefix and parses quoted thousands', () => {
    const result = parseAidvantageHistory(file(rows))
    expect(result.ok && result.points.at(-1)).toEqual({ date: '2026-11-05', balance: 15077.05 })
  })

  it('uses the first row in file order for a date with several rows', () => {
    const result = parseAidvantageHistory(file(rows))
    expect(result.ok && result.points.find((p) => p.date === '2018-07-03')).toEqual({
      date: '2018-07-03',
      balance: 8877.1,
    })
  })

  it('returns points oldest first, one per date', () => {
    const result = parseAidvantageHistory(file(rows))
    expect(result.ok && result.points.map((p) => p.date)).toEqual([
      '2014-01-22',
      '2018-07-03',
      '2026-10-05',
      '2026-11-05',
    ])
  })

  it('rejects a file without UnpaidPrincipalBalanceValue', () => {
    const combined = [
      DOCTYPE + 'Date,Description,Principal,Interest,Fees,Total,',
      '11/05/2026,PAYMENT,-$139.63,-$74.88,$0.00,-$214.51,',
    ].join('\n')
    expect(parseAidvantageHistory(combined)).toEqual({
      ok: false,
      error: "This doesn't look like an Aidvantage loan history file.",
    })
  })

  it('rejects a file with no data rows', () => {
    expect(parseAidvantageHistory(file([])).ok).toBe(false)
  })

  it('rejects a row with an unreadable date or balance', () => {
    expect(parseAidvantageHistory(file(['13/45/2026,PAYMENT,$0,$0,$0,$0,"$1.00",'])).ok).toBe(false)
    expect(parseAidvantageHistory(file(['11/05/2026,PAYMENT,$0,$0,$0,$0,"n/a",'])).ok).toBe(false)
  })

  it('accepts CRLF line endings and a UTF-8 BOM', () => {
    const result = parseAidvantageHistory('\uFEFF' + file(rows, '\r\n'))
    expect(result.ok && result.points).toHaveLength(4)
  })

  it('converts 01/22/2014 to 2014-01-22 without shifting the day', () => {
    const result = parseAidvantageHistory(file(rows))
    expect(result.ok && result.points[0]).toEqual({ date: '2014-01-22', balance: 23220.17 })
  })
})
