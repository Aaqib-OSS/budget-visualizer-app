import type { BalancePoint } from './parseAidvantageHistory'

const DAY_MS = 86_400_000
const toMs = (date: string): number => Date.parse(`${date}T00:00:00Z`)

/**
 * Between consecutive points more than `maxGapDays` apart, adds a point on the 1st of each month
 * carrying the earlier balance. The history file proves nothing changed in such a gap (e.g. the
 * 2020–2023 payment pause), and the net-worth series only carries a balance forward ~400 days, so
 * without these the loan would drop out of the total partway through.
 */
export function fillLongGaps(points: BalancePoint[], maxGapDays = 300): BalancePoint[] {
  const out: BalancePoint[] = []
  points.forEach((point, i) => {
    out.push(point)
    const next = points[i + 1]
    if (!next || toMs(next.date) - toMs(point.date) <= maxGapDays * DAY_MS) return
    const d = new Date(toMs(point.date))
    let month = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
    while (month.getTime() < toMs(next.date)) {
      out.push({ date: month.toISOString().slice(0, 10), balance: point.balance })
      month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1))
    }
  })
  return out
}
