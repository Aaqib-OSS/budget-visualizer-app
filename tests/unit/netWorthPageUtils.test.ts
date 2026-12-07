import { describe, expect, it } from 'vitest'
import type { FinancialAccount, NetWorthPoint } from '@types'
import {
  changeSince,
  groupAccounts,
  itemWarnings,
  netWorthRange,
} from '@components/netWorth/netWorthPageUtils'

const pt = (date: string, netWorth: number): NetWorthPoint => ({
  date,
  assets: netWorth,
  liabilities: 0,
  netWorth,
  staleAccountIds: [],
  newAccountIds: [],
})

const acct = (id: number, over: Partial<FinancialAccount> = {}): FinancialAccount => ({
  id,
  itemId: `item-${id}`,
  source: 'plaid',
  name: `Account ${id}`,
  officialName: null,
  mask: null,
  type: 'depository',
  subtype: null,
  isoCurrencyCode: 'USD',
  isActive: true,
  closedOn: null,
  latestBalance: 100,
  latestBalanceDate: '2026-12-01',
  institutionName: 'Bank',
  itemStatus: 'ok',
  itemError: null,
  lastSyncedAt: null,
  countsTowardNetWorth: true,
  ...over,
})

describe('changeSince', () => {
  it('uses the point exactly `days` before the last one', () => {
    const points = [pt('2026-11-01', 1000), pt('2026-11-15', 1100), pt('2026-12-01', 1500)]
    expect(changeSince(points, 30)).toEqual({ amount: 500, fromDate: '2026-11-01' })
  })

  it('falls back to the latest point at least `days` before when there is a gap', () => {
    const points = [pt('2026-10-01', 900), pt('2026-10-20', 1000), pt('2026-12-01', 1500)]
    expect(changeSince(points, 30)).toEqual({ amount: 500, fromDate: '2026-10-20' })
  })

  it('is null when history is shorter than `days`', () => {
    const points = [pt('2026-11-20', 1000), pt('2026-12-01', 1500)]
    expect(changeSince(points, 30)).toBeNull()
    expect(changeSince([], 30)).toBeNull()
  })

  it('reports a negative change', () => {
    expect(changeSince([pt('2026-11-01', 1000), pt('2026-12-01', 400)], 30)).toEqual({
      amount: -600,
      fromDate: '2026-11-01',
    })
  })
})

describe('groupAccounts', () => {
  it('splits assets, debts and excluded, and hides closed accounts', () => {
    const accounts = [
      acct(1, { type: 'depository' }),
      acct(2, { type: 'investment' }),
      acct(3, { type: 'credit' }),
      acct(4, { type: 'loan' }),
      acct(5, { isoCurrencyCode: 'EUR', countsTowardNetWorth: false }),
      acct(6, { isActive: false, closedOn: '2026-10-01' }),
      acct(7, { itemStatus: 'removed', isActive: false }),
    ]
    const g = groupAccounts(accounts)
    expect(g.assets.map((a) => a.id)).toEqual([1, 2])
    expect(g.debts.map((a) => a.id)).toEqual([3, 4])
    expect(g.excluded.map((a) => a.id)).toEqual([5])
  })
})

describe('netWorthRange', () => {
  it('uses the New York date, 365 days back', () => {
    // 03:00 UTC on Dec 2 is still Dec 1 in New York.
    expect(netWorthRange(new Date('2026-12-02T03:00:00Z'))).toEqual({ from: '2025-12-01', to: '2026-12-01' })
  })
})

describe('itemWarnings', () => {
  it('itemWarnings ignores manual accounts', () => {
    const manual = acct(9, {
      itemId: null,
      source: 'manual',
      itemStatus: 'error',
      itemError: { code: 'X', message: 'x' },
    })
    expect(itemWarnings([manual])).toEqual([])
  })

  const loginNeeded = { code: 'ITEM_LOGIN_REQUIRED', message: 'login' }

  it('itemWarnings keeps two Items at one institution separate', () => {
    const warnings = itemWarnings([
      acct(1, {
        itemId: 'item-a',
        institutionName: 'First Bank',
        itemStatus: 'error',
        itemError: loginNeeded,
      }),
      acct(2, {
        itemId: 'item-b',
        institutionName: 'First Bank',
        itemStatus: 'error',
        itemError: loginNeeded,
      }),
    ])
    expect(warnings.map((w) => w.itemId)).toEqual(['item-a', 'item-b'])
  })

  it('groups the accounts of one Item into a single warning dated by its latest balance', () => {
    expect(
      itemWarnings([
        acct(1, {
          itemId: 'item-a',
          institutionName: 'First Bank',
          itemStatus: 'error',
          itemError: loginNeeded,
          latestBalanceDate: '2026-11-12',
        }),
        acct(2, {
          itemId: 'item-a',
          institutionName: 'First Bank',
          itemStatus: 'error',
          itemError: loginNeeded,
          latestBalanceDate: '2026-11-20',
        }),
        acct(3, { itemId: 'item-ok' }),
      ]),
    ).toEqual([
      { itemId: 'item-a', text: 'First Bank: login needed (since 2026-11-20)', loginRequired: true },
    ])
  })

  it('keeps the sync-failed format for other codes and omits "since" without a balance date', () => {
    expect(
      itemWarnings([
        acct(1, {
          itemId: 'item-a',
          institutionName: null,
          itemStatus: 'error',
          itemError: { code: 'INSTITUTION_DOWN', message: 'down' },
        }),
        acct(2, {
          itemId: 'item-b',
          institutionName: 'Tartan',
          itemStatus: 'error',
          itemError: loginNeeded,
          latestBalanceDate: null,
        }),
      ]),
    ).toEqual([
      { itemId: 'item-a', text: 'Linked institution: sync failed (INSTITUTION_DOWN)', loginRequired: false },
      { itemId: 'item-b', text: 'Tartan: login needed', loginRequired: true },
    ])
  })
})
