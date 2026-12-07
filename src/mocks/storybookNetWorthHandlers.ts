import { delay, http, HttpResponse, type JsonBodyType } from 'msw'
import type { FinancialAccount, Liability, NetWorthPoint } from '@types'

export interface NetWorthHandlerOptions {
  /** `loading` never resolves, so the pending state stays up. */
  mode: 'ok' | 'loading' | 'error'
}

/** The id the mocked `POST /manual-accounts` hands back. */
export const MOCK_MANUAL_ACCOUNT_ID = 900

/**
 * MSW handlers for the net worth page in Storybook: net worth series, accounts and liabilities,
 * plus the manual-account writes (which always succeed, whatever the mode).
 * Each path is served under both `/api/v1` (the Vite proxy) and `/api/gateway`, as the other
 * Storybook handlers do.
 */
export function createNetWorthHandlers(
  data: { points: NetWorthPoint[]; accounts: FinancialAccount[]; liabilities: Liability[] },
  options: NetWorthHandlerOptions,
) {
  const respond = (body: JsonBodyType) => async () => {
    if (options.mode === 'loading') await delay('infinite')
    if (options.mode === 'error') {
      return HttpResponse.json({ message: 'Net worth service is unavailable' }, { status: 500 })
    }
    return HttpResponse.json(body)
  }
  const paths = (suffix: string) => [`/api/v1${suffix}`, `/api/gateway${suffix}`]

  return [
    http.head('/api/v1', () => new HttpResponse(null, { status: 200 })),
    http.head('/api/gateway', () => new HttpResponse(null, { status: 200 })),
    ...paths('/net-worth').map((p) => http.get(p, respond(data.points))),
    ...paths('/financial-accounts').map((p) => http.get(p, respond(data.accounts))),
    ...paths('/liabilities').map((p) => http.get(p, respond(data.liabilities))),
    ...paths('/manual-accounts').map((p) =>
      http.post(p, async ({ request }) => {
        const body = (await request.json()) as { institutionName: string; name: string }
        return HttpResponse.json({ id: MOCK_MANUAL_ACCOUNT_ID, ...body }, { status: 201 })
      }),
    ),
    ...paths('/manual-accounts/:accountId/balances').map((p) =>
      http.put(p, async ({ request }) => {
        const body = (await request.json()) as { points: unknown[] }
        return HttpResponse.json({ upserted: body.points.length })
      }),
    ),
    ...paths('/manual-accounts/:accountId/details').map((p) =>
      http.put(p, async ({ request, params }) => {
        const details = (await request.json()) as Pick<
          Liability,
          'interestRatePercentage' | 'expectedPayoffDate' | 'originationPrincipalAmount'
        >
        const accountId = Number(params.accountId)
        const liability: Liability = {
          accountId,
          accountName: data.accounts.find((a) => a.id === accountId)?.name ?? 'Loan',
          kind: 'student',
          minimumPaymentAmount: null,
          nextPaymentAmount: null,
          nextPaymentDueDate: null,
          payoffAmount: null,
          loanTermMonths: null,
          maturityDate: null,
          updatedAt: new Date().toISOString(),
          ...details,
        }
        return HttpResponse.json(liability)
      }),
    ),
    ...paths('/manual-accounts/:accountId').map((p) =>
      http.delete(p, () => new HttpResponse(null, { status: 204 })),
    ),
  ]
}
