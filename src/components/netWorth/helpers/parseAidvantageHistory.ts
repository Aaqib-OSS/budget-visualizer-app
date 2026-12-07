/** One day's closing unpaid principal for a loan. `date` is ISO `YYYY-MM-DD`. */
export type BalancePoint = { date: string; balance: number }

export type ParsedHistory = { ok: true; points: BalancePoint[] } | { ok: false; error: string }

export const NOT_AIDVANTAGE_ERROR = "This doesn't look like an Aidvantage loan history file."

const BALANCE_COLUMN = 'UnpaidPrincipalBalanceValue'
const US_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/

/** One CSV line into cells, honouring double quotes (amounts like "$15,077.05" contain commas). */
function splitCsvLine(line: string): string[] {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i)
    if (ch === '"') {
      if (quoted && line.charAt(i + 1) === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      cells.push(cell)
      cell = ''
    } else cell += ch
  }
  cells.push(cell)
  return cells
}

/** `MM/DD/YYYY` → `YYYY-MM-DD` by string slicing (no Date, so no timezone shift); null if not a real date. */
function toIsoDate(us: string): string | null {
  const m = US_DATE.exec(us.trim())
  if (!m) return null
  const [, mm = '', dd = '', yyyy = ''] = m
  const iso = `${yyyy}-${mm}-${dd}`
  const check = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd))).toISOString().slice(0, 10)
  return check === iso ? iso : null
}

/** `"$15,077.05"` / `-$96.30` → number; null if unreadable. */
function toAmount(cell: string): number | null {
  const cleaned = cell.trim().replace(/[$,]/g, '')
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null
  return Number(cleaned)
}

/**
 * Reads an Aidvantage per-loan payment history export. Its first line starts with a stray
 * `<!DOCTYPE …>` glued to the header, rows run newest first, and `UnpaidPrincipalBalanceValue` is
 * the balance *after* each row. A day can hold several rows (payment, reversal, re-post): its
 * closing balance is the day's first row in file order. The balance column is never recomputed
 * from the amounts.
 */
export function parseAidvantageHistory(text: string): ParsedHistory {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const [first = '', ...rest] = lines
  const headerAt = first.indexOf('Date,')
  if (headerAt < 0) return { ok: false, error: NOT_AIDVANTAGE_ERROR }
  const header = splitCsvLine(first.slice(headerAt)).map((h) => h.trim())
  const dateCol = header.indexOf('Date')
  const balanceCol = header.indexOf(BALANCE_COLUMN)
  if (dateCol < 0 || balanceCol < 0) return { ok: false, error: NOT_AIDVANTAGE_ERROR }

  const byDate = new Map<string, number>()
  for (const line of rest) {
    if (line.trim() === '') continue
    const cells = splitCsvLine(line)
    const date = toIsoDate(cells[dateCol] ?? '')
    const balance = toAmount(cells[balanceCol] ?? '')
    if (date === null || balance === null) {
      return { ok: false, error: `${NOT_AIDVANTAGE_ERROR} A row could not be read: ${line.slice(0, 60)}` }
    }
    if (!byDate.has(date)) byDate.set(date, balance)
  }
  if (byDate.size === 0) return { ok: false, error: NOT_AIDVANTAGE_ERROR }

  const points = [...byDate].map(([date, balance]) => ({ date, balance }))
  points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return { ok: true, points }
}
