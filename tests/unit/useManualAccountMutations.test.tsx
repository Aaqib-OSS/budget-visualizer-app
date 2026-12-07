import { render, waitFor } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { JSX } from '@solidjs/web'

const apiMocks = {
  createManualAccount: vi.fn(),
  putManualBalances: vi.fn(),
  putManualDetails: vi.fn(),
  deleteManualAccount: vi.fn(),
}
vi.mock('@api/netWorth/manualAccountsApi', () => ({
  createManualAccount: (b: unknown) => apiMocks.createManualAccount(b),
  putManualBalances: (b: unknown) => apiMocks.putManualBalances(b),
  putManualDetails: (b: unknown) => apiMocks.putManualDetails(b),
  deleteManualAccount: (id: number) => apiMocks.deleteManualAccount(id),
}))

const hooks = await import('@api/netWorth/useManualAccountMutations')
const { queryKeys } = await import('@api/queryKeys')

function mountHook<T>(hook: () => T, client: QueryClient): T {
  let result!: T
  function Probe(): JSX.Element {
    result = hook()
    return null
  }
  render(() => (
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>
  ))
  return result
}

const cases = [
  ['useCreateManualAccount', 'createManualAccount', { institutionName: 'Aidvantage', name: 'Loan' }],
  [
    'usePutManualBalances',
    'putManualBalances',
    { accountId: 7, points: [{ date: '2026-11-05', balance: 1 }] },
  ],
  [
    'usePutManualDetails',
    'putManualDetails',
    { accountId: 7, interestRatePercentage: 4, expectedPayoffDate: null, originationPrincipalAmount: null },
  ],
  ['useDeleteManualAccount', 'deleteManualAccount', 7],
] as const

describe('useManualAccountMutations', () => {
  beforeEach(() => {
    Object.values(apiMocks).forEach((m) => m.mockReset())
  })

  it.each(cases)(
    '%s success invalidates accounts, liabilities and net worth',
    async (hookName, apiName, vars) => {
      apiMocks[apiName].mockResolvedValue({})
      const client = new QueryClient()
      const spy = vi.spyOn(client, 'invalidateQueries')
      const m = mountHook(
        () => (hooks[hookName] as () => { mutate: (v: unknown) => Promise<unknown> })(),
        client,
      )
      await m.mutate(vars)
      await waitFor(() => expect(spy).toHaveBeenCalledTimes(3))
      expect(spy.mock.calls.map((c) => c[0]?.queryKey)).toEqual(
        expect.arrayContaining([queryKeys.financialAccounts, queryKeys.liabilities, queryKeys.netWorth.all]),
      )
    },
  )

  it('a failed write invalidates nothing', async () => {
    apiMocks.putManualBalances.mockRejectedValue(new Error('boom'))
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const m = mountHook(() => hooks.usePutManualBalances(), client)
    await m.mutate({ accountId: 7, points: [] }).catch(() => {})
    expect(spy).not.toHaveBeenCalled()
  })
})
