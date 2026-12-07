import type { FinancialAccount, NetWorthPoint } from '@types'

const DAY_MS = 86_400_000

const toUtcMs = (isoDate: string): number => Date.parse(`${isoDate}T00:00:00Z`)

/**
 * Change in net worth between the last point and the latest point at least `days` earlier.
 * Null when the history is shorter than that, so the page shows no figure rather than a
 * misleading one.
 */
export function changeSince(
  points: NetWorthPoint[],
  days: number,
): { amount: number; fromDate: string } | null {
  const last = points.at(-1)
  if (!last) return null
  const cutoff = toUtcMs(last.date) - days * DAY_MS
  const base = points.findLast((p) => toUtcMs(p.date) <= cutoff)
  if (!base) return null
  return { amount: last.netWorth - base.netWorth, fromDate: base.date }
}

export function groupAccounts(accounts: FinancialAccount[]): {
  assets: FinancialAccount[]
  debts: FinancialAccount[]
  excluded: FinancialAccount[]
} {
  const assets: FinancialAccount[] = []
  const debts: FinancialAccount[] = []
  const excluded: FinancialAccount[] = []
  for (const a of accounts) {
    // Closed accounts and accounts of removed Items stay in the API response but not on the page.
    if (!a.isActive || a.closedOn !== null || a.itemStatus === 'removed') continue
    if (!a.countsTowardNetWorth) excluded.push(a)
    else if (a.type === 'credit' || a.type === 'loan') debts.push(a)
    else assets.push(a)
  }
  return { assets, debts, excluded }
}

/** `from` and `to` (YYYY-MM-DD) for "last 365 days", with today taken in New York. */
export function netWorthRange(now: Date = new Date()): { from: string; to: string } {
  // en-CA formats as YYYY-MM-DD.
  const to = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
  const from = new Date(toUtcMs(to) - 365 * DAY_MS).toISOString().slice(0, 10)
  return { from, to }
}

/** One warning per broken Plaid Item. `loginRequired` marks the ones update-mode Link can fix. */
export type ItemWarning = { itemId: string; text: string; loginRequired: boolean }

/**
 * One warning per Item (not per account), so two Items at one institution stay separate.
 *
 * "Since" is the latest `latestBalanceDate` among the Item's accounts (the as-of date of the
 * last successful snapshot, a New York calendar day), not `lastSyncedAt`: the backend also
 * advances that for the error file the fetcher writes each day for a broken Item, so it would
 * always read today.
 */
export function itemWarnings(accounts: FinancialAccount[]): ItemWarning[] {
  const groups = new Map<string, { institution: string; code: string; since: string | null }>()
  for (const a of accounts) {
    // Manual accounts (imported loans) have no Plaid item to warn about.
    if (a.itemStatus !== 'error' || a.itemId === null) continue
    const g = groups.get(a.itemId) ?? {
      institution: a.institutionName ?? 'Linked institution',
      code: a.itemError?.code ?? 'unknown',
      since: null,
    }
    // YYYY-MM-DD strings sort chronologically.
    if (a.latestBalanceDate && (!g.since || a.latestBalanceDate > g.since)) g.since = a.latestBalanceDate
    groups.set(a.itemId, g)
  }
  return [...groups].map(([itemId, { institution, code, since }]) => {
    if (code !== 'ITEM_LOGIN_REQUIRED') {
      return { itemId, text: `${institution}: sync failed (${code})`, loginRequired: false }
    }
    const sinceNote = since ? ` (since ${since})` : ''
    return { itemId, text: `${institution}: login needed${sinceNote}`, loginRequired: true }
  })
}
