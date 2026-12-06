import * as d3 from 'd3'
import type { NetWorthPoint } from '@types'
import { formatUsd } from '@utils/formatUsd'

export interface NetWorthDatum {
  date: Date
  value: number
}

export interface NetWorthChartModel {
  netWorthLine: NetWorthDatum[]
  assetsArea: NetWorthDatum[]
  /** Debts are negated so the area is drawn below zero. */
  debtsArea: NetWorthDatum[]
  newAccountMarkers: { date: Date; count: number }[]
  /** Consecutive days with any stale account, merged. `end` is the last stale day. */
  staleRanges: { start: Date; end: Date }[]
}

/**
 * `YYYY-MM-DD` as a calendar day. Anchored to UTC midnight, the app's chart
 * convention (the scales are `d3.scaleUtc()`): it is the same calendar day in
 * every zone, whereas local midnight would not survive a UTC scale.
 */
function parseCalendarDay(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (!m) return null
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
}

export function buildNetWorthChartModel(points: NetWorthPoint[]): NetWorthChartModel {
  const model: NetWorthChartModel = {
    netWorthLine: [],
    assetsArea: [],
    debtsArea: [],
    newAccountMarkers: [],
    staleRanges: [],
  }
  let open: { start: Date; end: Date } | null = null

  for (const p of points) {
    const date = parseCalendarDay(p.date)
    if (!date) continue
    model.netWorthLine.push({ date, value: p.netWorth })
    model.assetsArea.push({ date, value: p.assets })
    model.debtsArea.push({ date, value: -p.liabilities })
    if (p.newAccountIds.length > 0) model.newAccountMarkers.push({ date, count: p.newAccountIds.length })

    if (p.staleAccountIds.length > 0) {
      if (open) open.end = date
      else {
        open = { start: date, end: date }
        model.staleRanges.push(open)
      }
    } else {
      open = null
    }
  }
  return model
}

const fmtDay = d3.utcFormat('%b %d, %Y')

/**
 * What the hover tooltip says for the date at `index`: the date, the three totals, and a line
 * for each flag that applies to that day (carried-forward balances, newly linked accounts).
 * Null when `index` is outside the series.
 */
export function describeNetWorthDate(
  model: NetWorthChartModel,
  index: number,
): { title: string; lines: string[] } | null {
  const nw = model.netWorthLine[index]
  const a = model.assetsArea[index]
  const dbt = model.debtsArea[index]
  if (!nw || !a || !dbt) return null
  const t = nw.date.getTime()
  const lines = [
    `Net worth ${formatUsd(nw.value)} · Assets ${formatUsd(a.value)} · Debts ${formatUsd(-dbt.value)}`,
  ]
  if (model.staleRanges.some((r) => t >= r.start.getTime() && t <= r.end.getTime())) {
    lines.push('Some balances carried forward')
  }
  const marker = model.newAccountMarkers.find((m) => m.date.getTime() === t)
  if (marker) lines.push(`New account linked (${marker.count})`)
  return { title: fmtDay(nw.date), lines }
}
