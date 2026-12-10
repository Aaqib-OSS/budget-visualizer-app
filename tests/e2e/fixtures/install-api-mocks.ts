import type { BrowserContext, Route } from '@playwright/test'
import { E2E_AUTH_TOKEN, E2E_AUTH_USER } from './auth-storage'
import { mapCamelToSnake } from '../../../src/api/helpers/fieldMappings'
import { fullMetrics } from '../../../src/components/observability/infrastructure/observabilityStoryFixtures'
import {
  validateCsvImportCreate,
  validateMemoPatch,
  validatePendingTransactionPatch,
  validateTransactionCreate,
  validateTransactionPatch,
} from './apiContracts'

/** The presigned-PUT host resourceQuerier signs against; must match `CSV_UPLOAD_ORIGINS`. */
export const CSV_UPLOAD_ORIGIN = 'https://transactions-bucket.s3.us-east-1.amazonaws.com'

export type ApiMocks = {
  /**
   * Requests the mocks answered 400 because they broke a resourceQuerier contract.
   * `authenticatedTest` fails any test that leaves this non-empty.
   */
  readonly contractViolations: string[]
  /** Origin of the `uploadUrl` returned by POST /transactions/csv. */
  csvUploadOrigin: string
  /** Filenames returned by GET /transactions/csv. */
  csvImports: string[]
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

/**
 * Mirrors resourceQuerier's memo ORDER BY: the requested column with NULLS LAST in
 * both directions, then id; by name when no sort is given.
 */
function sortMemosLikeApi(
  rows: Record<string, unknown>[],
  sortKey: string | null,
  sortDir: string | null,
): Record<string, unknown>[] {
  const key = sortKey || 'name'
  const sign = sortDir?.toLowerCase() === 'desc' ? -1 : 1
  return [...rows].sort((a, b) => {
    const av = a[key]
    const bv = b[key]
    if (av == null || bv == null) {
      if (av != null) return -1
      if (bv != null) return 1
    } else if (av !== bv) {
      return sign * (typeof av === 'string' ? av.localeCompare(String(bv)) : Number(av) - Number(bv))
    }
    return Number(a.id) - Number(b.id)
  })
}

/**
 * Stubs /api/v1/* so the app runs against `vite preview` without a backend.
 * Maintains in-memory state so PATCHes are reflected in subsequent GETs, and
 * answers a mutation that breaks a resourceQuerier contract (see `apiContracts`)
 * with the 400 the real API would send.
 */
export async function installApiMocks(context: BrowserContext): Promise<ApiMocks> {
  const mocks: ApiMocks = {
    contractViolations: [],
    csvUploadOrigin: CSV_UPLOAD_ORIGIN,
    csvImports: ['2025_01.csv', '2024_12.csv'],
  }

  /** Answers 400 and records the violation; returns true when the body was rejected. */
  async function rejectIfInvalid(route: Route, error: string | null): Promise<boolean> {
    if (error === null) return false
    const req = route.request()
    mocks.contractViolations.push(`${req.method()} ${new URL(req.url()).pathname}: ${error}`)
    await json(route, { error }, 400)
    return true
  }

  const transactions: Record<number, Record<string, unknown>> = {
    100: {
      id: 100,
      transaction_number: '100001',
      date: '2025-01-15',
      description: 'POS PURCHASE',
      memo: 'WHOLEFDS',
      amount_debit: '-37.31',
      amount_credit: '0',
      balance: '1000.00',
      budget_category: null,
      memo_id: 200,
      // A pending row for the same purchase exists, so Recent flags it "Needs review".
      review_status: 'pending',
    },
    101: {
      id: 101,
      transaction_number: '100002',
      date: '2025-01-14',
      description: 'DIRECT DEPOSIT',
      memo: 'PAYROLL',
      amount_debit: '0',
      amount_credit: '2000.00',
      balance: '3000.00',
      budget_category: null,
    },
    102: {
      id: 102,
      transaction_number: '100003',
      date: '2025-01-13',
      description: 'COFFEE SHOP',
      memo: 'STARBUCKS',
      amount_debit: '-12.50',
      amount_credit: '0',
      balance: '987.50',
      budget_category: 'Food - Restaurants',
      memo_id: 202,
    },
  }

  /** `status = 'pending'` rows; approving one (PATCH) drops it from the list, like the real API. */
  let pendingRows: Record<string, unknown>[] = [
    {
      id: 500,
      transaction_number: '200001',
      created_at: '2025-01-16T00:00:00Z',
      transaction_data: {
        transaction_number: '200001',
        date: '2025-01-15',
        description: 'POS PURCHASE',
        memo: 'WHOLEFDS',
        amount_debit: '-37.31',
        amount_credit: '0',
      },
      amount_debit: '-37.31',
      transaction_date: '2025-01-15',
      memo_name: 'WHOLEFDS',
      assigned_category: null,
      status: 'pending',
    },
    {
      id: 501,
      transaction_number: null,
      created_at: '2025-01-16T00:00:00Z',
      transaction_data: {
        date: '2025-01-16',
        description: 'MYSTERY CHARGE',
        memo: 'MYSTERY',
        amount_debit: '-9.99',
        amount_credit: '0',
      },
      amount_debit: '-9.99',
      transaction_date: '2025-01-16',
      memo_name: 'MYSTERY',
      assigned_category: null,
      status: 'pending',
    },
  ]

  const memos: Record<number, Record<string, unknown>> = {
    200: {
      id: 200,
      name: 'WHOLEFDS',
      recurring: true,
      necessary: true,
      ambiguous: true,
      budget_category: null,
      total_amount_debit: 150.0,
      transactions_count: 5,
    },
    202: {
      id: 202,
      name: 'STARBUCKS',
      recurring: false,
      necessary: false,
      ambiguous: true,
      budget_category: 'Food - Restaurants',
      total_amount_debit: 12.5,
      transactions_count: 3,
    },
    201: {
      id: 201,
      name: 'NETFLIX',
      recurring: true,
      necessary: false,
      ambiguous: false,
      budget_category: 'Entertainment - Subscriptions',
      total_amount_debit: 15.99,
      transactions_count: 1,
    },
    7: {
      id: 7,
      name: 'Week summary memo',
      recurring: false,
      necessary: true,
      ambiguous: false,
      budget_category: 'Transport',
      total_amount_debit: 99,
      transactions_count: 2,
    },
    42: {
      id: 42,
      name: 'Month summary memo',
      recurring: false,
      necessary: true,
      ambiguous: false,
      budget_category: 'Food - Groceries',
      total_amount_debit: 12.5,
      transactions_count: 1,
    },
  }

  await context.route(/\/api\/v1\//, async (route: Route) => {
    const req = route.request()
    const method = req.method()
    const url = new URL(req.url())
    const path = url.pathname
    const sp = url.searchParams

    if (method === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: { 'Access-Control-Allow-Origin': '*' },
      })
      return
    }

    if (path.endsWith('/observability/metrics') && method === 'GET') {
      const range = sp.get('range')
      if (range !== '1h' && range !== '24h' && range !== '7d' && range !== '30d') {
        await json(route, { message: 'Invalid range' }, 400)
        return
      }
      await json(route, { ...fullMetrics, range })
      return
    }

    if (path.endsWith('/login') && method === 'POST') {
      await json(route, {
        message: 'ok',
        user: JSON.parse(E2E_AUTH_USER),
        token: E2E_AUTH_TOKEN,
      })
      return
    }

    if (path.endsWith('/users') && method === 'POST') {
      const body = (await req.postDataJSON()) as { user?: Record<string, unknown> }
      const u = body.user ?? {}
      await json(route, {
        user: {
          id: 999,
          username: String(u.username ?? ''),
          firstName: String(u.firstName ?? ''),
          lastName: String(u.lastName ?? ''),
          email: String(u.email ?? ''),
          role: 'user',
        },
        token: E2E_AUTH_TOKEN,
      })
      return
    }

    if (path.endsWith('/transactions/csv')) {
      if (method === 'GET') {
        await json(route, mocks.csvImports)
        return
      }
      if (method === 'POST') {
        const body: unknown = req.postDataJSON()
        if (await rejectIfInvalid(route, validateCsvImportCreate(body))) return
        const key = `imports/e2e-user/${(body as { filename: string }).filename}`
        await json(route, {
          uploadUrl: `${mocks.csvUploadOrigin}/${key}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=e2e`,
          key,
          expiresIn: 300,
        })
        return
      }
    }

    if (path.includes('/budget-categories')) {
      await json(route, [
        {
          data: {
            Food: { Groceries: {}, Restaurants: {} },
            Entertainment: { Subscriptions: {}, Hobbies: {} },
          },
        },
      ])
      return
    }

    if (path.match(/\/transactions\/months\/[^/]+\/summary$/)) {
      await json(route, [
        {
          memo: '42',
          total_amount_debit: 12.5,
          budget_category: 'Food - Groceries',
        },
        {
          memo: 'Plain text memo',
          total_amount_debit: 3,
          budget_category: 'Uncategorized',
        },
      ])
      return
    }
    if (path.match(/\/transactions\/weeks\/[^/]+\/summary$/)) {
      await json(route, [
        {
          memo: '7',
          weekly_amount_debit: 99.0,
          budget_category: 'Transport',
        },
      ])
      return
    }
    if (path.match(/\/transactions\/months\/[^/]+\/weeks$/)) {
      await json(route, [])
      return
    }
    if (path.match(/\/transactions\/weeks\/[^/]+\/days$/)) {
      await json(route, [])
      return
    }
    if (path.match(/\/transactions\/days\/[^/]+\/summary$/)) {
      await json(route, [])
      return
    }

    if (path.endsWith('/transactions/days')) {
      await json(route, [{ day: '2025-01-15' }, { day: '2024-12-20' }])
      return
    }
    if (path.endsWith('/transactions/weeks')) {
      await json(route, [{ week_year: '03-2025' }, { week_year: '52-2024' }])
      return
    }
    if (path.endsWith('/transactions/months')) {
      await json(route, [{ month_year: '01-2025' }, { month_year: '12-2024' }])
      return
    }
    if (path.endsWith('/transactions/years')) {
      await json(route, [{ year: '2025' }, { year: '2024' }])
      return
    }

    if (path.includes('/transactions/pending')) {
      if (method === 'GET') {
        const offset = Number(sp.get('offset') ?? 0)
        const limit = Number(sp.get('limit') ?? pendingRows.length)
        await json(route, pendingRows.slice(offset, offset + limit))
        return
      }
      if (method === 'PATCH') {
        if (await rejectIfInvalid(route, validatePendingTransactionPatch(req.postDataJSON()))) return
        const id = Number(path.match(/\/transactions\/pending\/(\d+)$/)?.[1])
        pendingRows = pendingRows.filter((r) => r.id !== id)
        await json(route, { ok: true })
        return
      }
    }

    if (path.match(/\/transactions\/(\d+)$/)) {
      const id = Number(path.match(/\/transactions\/(\d+)$/)![1])
      if (method === 'GET') {
        await json(
          route,
          transactions[id] ?? {
            id,
            date: '2024-01-01',
            description: 'E2E',
            memo: 'm',
            amount_debit: '0',
            amount_credit: '0',
          },
        )
        return
      }
      if (method === 'PATCH' || method === 'PUT') {
        const body = req.postDataJSON()
        if (await rejectIfInvalid(route, validateTransactionPatch(body, id))) return
        const updates = mapCamelToSnake(body)
        if (transactions[id]) {
          Object.assign(transactions[id], updates)
        }
        await json(route, transactions[id] ?? { ...updates, id })
        return
      }
    }

    if (path.endsWith('/transactions') || path.match(/\/transactions$/)) {
      // Memo-scoped filtering (used by aggregates and list).
      const memoFilteredRows = () => {
        let rows = Object.values(transactions)
        const memoId = sp.get('memoId')
        if (memoId) rows = rows.filter((t) => String(t.memo_id) === memoId)
        return rows
      }

      if (sp.get('count') === 'true') {
        await json(route, [{ count: memoFilteredRows().length }])
        return
      }
      if (sp.has('interval') && sp.get('oldestDate') === 'true') {
        await json(route, [{ is_out_of_range: false }])
        return
      }
      if (sp.get('totalAmountDebit') === 'true') {
        // Mirrors resourceQuerier's totals row: signed sums, int counts. Like the rest
        // of this mock it ignores the date range, so a period view gets totals while
        // its list comes back empty, which tells server figures from page ones.
        const rows = memoFilteredRows()
        const debits = rows.filter(
          (t) => Number(t.amount_debit) !== 0 && Number.isFinite(Number(t.amount_debit)),
        )
        const credits = rows.filter((t) => Number(t.amount_credit) > 0)
        await json(route, [
          {
            total_amount_debit: debits.reduce((sum, t) => sum + Number(t.amount_debit), 0),
            total_amount_credit: credits.reduce((sum, t) => sum + Number(t.amount_credit), 0),
            debit_count: debits.length,
            credit_count: credits.length,
          },
        ])
        return
      }
      if (
        sp.get('budgetCategoryHierarchySum') === 'true' ||
        sp.get('budgetCategorySummary') === 'true' ||
        sp.get('historical') === 'true' ||
        sp.get('dailyTotals') === 'true'
      ) {
        await json(route, [])
        return
      }
      if (method === 'POST') {
        if (await rejectIfInvalid(route, validateTransactionCreate(req.postDataJSON()))) return
        await json(route, { id: 1 }, 201)
        return
      }
      if (method === 'GET') {
        // Timeframe-filtered list requests return [] (mock doesn't do date-range matching).
        const hasTimeframeFilter = sp.has('timeFrame') && sp.has('date')
        // Mirrors resourceQuerier: each listed row carries its memo's flag, NULL without one.
        const rows = memoFilteredRows().map((t) => ({
          ...t,
          memo_ambiguous: t.memo_id == null ? null : (memos[Number(t.memo_id)]?.ambiguous ?? null),
        }))
        await json(route, hasTimeframeFilter ? [] : rows)
        return
      }
    }

    if (path.match(/\/memos\/(\d+)$/) && method === 'PATCH') {
      const id = Number(path.match(/\/memos\/(\d+)$/)![1])
      const body = req.postDataJSON()
      if (await rejectIfInvalid(route, validateMemoPatch(body))) return
      const updates = mapCamelToSnake(body)
      if (memos[id]) {
        Object.assign(memos[id], updates)
      }
      await json(route, { memo: memos[id] ?? { ...updates, id } })
      return
    }
    if (path.match(/\/memos\/[^/]+\/summary$/)) {
      await json(route, { sum_amount_debit: 0, transactions_count: 0 })
      return
    }
    if (path.match(/\/memos\/(\d+)$/) && method === 'GET') {
      const id = Number(path.match(/\/memos\/(\d+)$/)![1])
      await json(
        route,
        memos[id] ?? {
          id,
          name: 'E2E Memo',
          recurring: false,
          necessary: false,
          ambiguous: false,
        },
      )
      return
    }
    if (path.includes('/memos')) {
      if (method === 'GET') {
        if (sp.get('count') === 'true') {
          await json(route, [{ count: Object.values(memos).length }])
          return
        }
        const rows = sortMemosLikeApi(Object.values(memos), sp.get('sortKey'), sp.get('sortDir'))
        const offsetParam = Number(sp.get('offset'))
        const limitParam = Number(sp.get('limit'))
        const offset = Number.isInteger(offsetParam) && offsetParam >= 0 ? offsetParam : 0
        const limit = Number.isInteger(limitParam) && limitParam > 0 ? limitParam : null
        await json(route, limit === null ? rows.slice(offset) : rows.slice(offset, offset + limit))
        return
      }
    }

    await json(route, { e2eMock: 'unhandled', path, method }, 404)
  })

  return mocks
}
