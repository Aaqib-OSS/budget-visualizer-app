import { delay, http, HttpResponse, type JsonBodyType } from 'msw'
import type { FinancialAccount, Liability, NetWorthPoint } from '@types'

export interface NetWorthHandlerOptions {
  /** `loading` never resolves, so the pending state stays up. */
  mode: 'ok' | 'loading' | 'error'
}

/**
 * MSW handlers for the net worth page in Storybook: net worth series, accounts and liabilities.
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
  ]
}
