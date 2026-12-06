import { render, waitFor } from '@solidjs/testing-library'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { JSX } from '@solidjs/web'

const removeMock = vi.fn<(id: string) => Promise<void>>()
const exchangeMock = vi.fn()
vi.mock('@api/plaid/plaidApi', () => ({
  createLinkToken: vi.fn(),
  createUpdateToken: vi.fn(),
  discardPublicToken: vi.fn(),
  exchangePublicToken: (b: unknown) => exchangeMock(b),
  removePlaidItem: (id: string) => removeMock(id),
}))

const { useRemovePlaidItem, useExchangePublicToken } = await import('@api/plaid/usePlaidMutations')
const { queryClient: appClient } = await import('@api/queryClient')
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

describe('usePlaidMutations', () => {
  beforeEach(() => {
    removeMock.mockReset()
    exchangeMock.mockReset()
  })

  it('useRemovePlaidItem success invalidates plaid items, accounts, liabilities and net worth', async () => {
    removeMock.mockResolvedValue(undefined)
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const m = mountHook(() => useRemovePlaidItem(), client)
    await m.mutate('item-1')
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(4))
    const keys = spy.mock.calls.map((c) => c[0]?.queryKey)
    expect(keys).toEqual(
      expect.arrayContaining([
        queryKeys.plaidItems,
        queryKeys.financialAccounts,
        queryKeys.liabilities,
        queryKeys.netWorth.all,
      ]),
    )
  })

  it('useExchangePublicToken success invalidates the same four keys', async () => {
    exchangeMock.mockResolvedValue({ itemId: 'i', institutionName: null, synced: true })
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const m = mountHook(() => useExchangePublicToken(), client)
    await m.mutate({ publicToken: 'pt', institutionId: null, allowDuplicate: false })
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(4))
  })

  it('useExchangePublicToken error still invalidates plaid items (a gateway 504 may hide a linked Item)', async () => {
    exchangeMock.mockRejectedValue(new Error('504'))
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const m = mountHook(() => useExchangePublicToken(), client)
    await m.mutate({ publicToken: 'pt', institutionId: null, allowDuplicate: false }).catch(() => undefined)
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: queryKeys.plaidItems }))
  })

  it('does not retry a failed mutation (app client defaults)', async () => {
    removeMock.mockRejectedValue(new Error('500'))
    const client = new QueryClient({
      mutationCache: new MutationCache(),
      defaultOptions: { mutations: appClient.getDefaultOptions().mutations ?? {} },
    })
    const m = mountHook(() => useRemovePlaidItem(), client)
    void m.mutate('item-1')
    await waitFor(() => expect(m.isError).toBe(true))
    await new Promise((r) => setTimeout(r, 50))
    expect(removeMock).toHaveBeenCalledTimes(1)
  })
})
