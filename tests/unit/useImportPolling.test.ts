import { QueryClient } from '@tanstack/solid-query'
import { createRoot, createSignal, flush } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FinancialAccount } from '@types'

const mocks = vi.hoisted(() => ({ fetchFinancialAccounts: vi.fn() }))
vi.mock('@api/netWorth/fetchFinancialAccounts', () => ({
  fetchFinancialAccounts: mocks.fetchFinancialAccounts,
}))
const client = vi.hoisted(() => ({ current: undefined as unknown }))
vi.mock('@tanstack/solid-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/solid-query')>()),
  useQueryClient: () => client.current,
}))

const { useImportPolling } = await import('@components/netWorth/useImportPolling')

const account = (itemId: string, institutionName: string | null) =>
  ({ id: 1, itemId, institutionName }) as FinancialAccount

function mount(opts?: { intervalMs?: number; capMs?: number }) {
  const [itemId, setItemId] = createSignal<string | null>(null)
  let status!: () => string
  const dispose = createRoot((d) => {
    status = useImportPolling(itemId, opts)
    return d
  })
  return {
    status: () => status(),
    setItemId: (v: string | null) => {
      setItemId(v)
      flush()
    },
    dispose,
  }
}

describe('useImportPolling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    client.current = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('stays idle without an item id and does not fetch', async () => {
    const h = mount()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(h.status()).toBe('idle')
    expect(mocks.fetchFinancialAccounts).not.toHaveBeenCalled()
    h.dispose()
  })

  it('resolves done when an account with the matching itemId appears even if institutionName is null', async () => {
    mocks.fetchFinancialAccounts
      .mockResolvedValueOnce([account('item-other', 'Tartan Bank')])
      .mockResolvedValueOnce([account('item-other', 'Tartan Bank')])
      .mockResolvedValue([account('item-other', 'Tartan Bank'), account('item-new', null)])
    const h = mount({ intervalMs: 3000, capMs: 60_000 })
    h.setItemId('item-new')
    expect(h.status()).toBe('importing')

    await vi.advanceTimersByTimeAsync(3000)
    expect(h.status()).toBe('importing')
    await vi.advanceTimersByTimeAsync(3000)
    expect(h.status()).toBe('done')

    const calls = mocks.fetchFinancialAccounts.mock.calls.length
    await vi.advanceTimersByTimeAsync(30_000)
    expect(mocks.fetchFinancialAccounts.mock.calls).toHaveLength(calls)
    h.dispose()
  })

  it('times out after the cap and stops polling', async () => {
    mocks.fetchFinancialAccounts.mockResolvedValue([account('item-other', 'Item New Bank')])
    const h = mount({ intervalMs: 3000, capMs: 60_000 })
    h.setItemId('item-new')
    await vi.advanceTimersByTimeAsync(59_000)
    expect(h.status()).toBe('importing')
    await vi.advanceTimersByTimeAsync(1000)
    expect(h.status()).toBe('timed_out')

    const calls = mocks.fetchFinancialAccounts.mock.calls.length
    await vi.advanceTimersByTimeAsync(30_000)
    expect(mocks.fetchFinancialAccounts.mock.calls).toHaveLength(calls)
    h.dispose()
  })

  it('stops polling on unmount', async () => {
    mocks.fetchFinancialAccounts.mockResolvedValue([])
    const h = mount({ intervalMs: 3000, capMs: 60_000 })
    h.setItemId('item-new')
    await vi.advanceTimersByTimeAsync(3000)
    h.dispose()
    const calls = mocks.fetchFinancialAccounts.mock.calls.length
    await vi.advanceTimersByTimeAsync(30_000)
    expect(mocks.fetchFinancialAccounts.mock.calls).toHaveLength(calls)
  })

  it('returns to idle when the item id is cleared', async () => {
    mocks.fetchFinancialAccounts.mockResolvedValue([])
    const h = mount()
    h.setItemId('item-new')
    expect(h.status()).toBe('importing')
    h.setItemId(null)
    expect(h.status()).toBe('idle')
    const calls = mocks.fetchFinancialAccounts.mock.calls.length
    await vi.advanceTimersByTimeAsync(30_000)
    expect(mocks.fetchFinancialAccounts.mock.calls).toHaveLength(calls)
    h.dispose()
  })
})
