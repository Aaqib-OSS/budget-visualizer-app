import { createRoot, flush } from 'solid-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Memo, Transaction } from '@types'

// solid-query 6's `mutate()` returns a promise, and its `.then` runs even after the
// form unmounted. The edit forms' follow-ups navigate (`history.back()`, `navigate()`),
// so a save that landed after the user left pulled them off the page they went to.

let resolveMutation: () => void = () => {}
const mutate = vi.fn(
  () =>
    new Promise<void>((resolve) => {
      resolveMutation = resolve
    }),
)
const mutation = { mutate, isPending: false, isError: false, error: null }
const invalidate = vi.fn(() => Promise.resolve())

vi.mock('@tanstack/solid-query', () => ({ useQueryClient: () => ({}) }))
vi.mock('@api/queryInvalidation', () => ({ invalidateAfterTransactionUpdate: invalidate }))
vi.mock('@api/hooks/memos/mutateMemo', () => ({ default: () => mutation }))
vi.mock('@api/hooks/transactions/mutateTransaction', () => ({ default: () => mutation }))
vi.mock('@api/hooks/transactions/mutatePendingTransaction', () => ({ default: () => mutation }))
vi.mock('@composables/useTimeframeTypeAndValue', () => ({
  default: () => ({ timeFrame: () => 'month', selectedValue: () => '03-2026' }),
}))

const { useMemoEditForm } = await import('@components/memos/forms/useMemoEditForm')
const { useTransactionEditForm } = await import('@components/transactions/forms/useTransactionEditForm')

const MEMO: Memo = { id: 7, name: 'Groceries', recurring: false, necessary: false, ambiguous: false }
const TXN: Transaction = {
  id: 100,
  date: '2026-03-01',
  description: 'POS PURCHASE',
  memo: 'WHOLEFDS',
  amount_debit: '-37.31',
  amount_credit: '',
}

/** Let the resolved mutation promise's `.then` run. */
const settle = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  mutate.mockClear()
  invalidate.mockClear()
})

describe('useMemoEditForm after unmount', () => {
  it('calls onSuccess while mounted', async () => {
    const onSuccess = vi.fn()
    const { state, dispose } = createRoot((dispose) => ({
      state: useMemoEditForm({ memo: MEMO, onSuccess }),
      dispose,
    }))
    flush()
    state.save()
    resolveMutation()
    await settle()
    expect(onSuccess).toHaveBeenCalledOnce()
    dispose()
  })

  it('skips onSuccess when the save lands after unmount', async () => {
    const onSuccess = vi.fn()
    const { state, dispose } = createRoot((dispose) => ({
      state: useMemoEditForm({ memo: MEMO, onSuccess }),
      dispose,
    }))
    flush()
    state.save()
    expect(mutate).toHaveBeenCalledOnce()
    dispose()
    resolveMutation()
    await settle()
    expect(onSuccess).not.toHaveBeenCalled()
  })
})

describe('useTransactionEditForm after unmount', () => {
  it('calls onClose while mounted', async () => {
    const onClose = vi.fn()
    const { state, dispose } = createRoot((dispose) => ({
      state: useTransactionEditForm({ transaction: TXN, onClose }),
      dispose,
    }))
    flush()
    state.saveTransaction()
    resolveMutation()
    await settle()
    expect(onClose).toHaveBeenCalledOnce()
    dispose()
  })

  it('skips onClose but still invalidates when the save lands after unmount', async () => {
    const onClose = vi.fn()
    const { state, dispose } = createRoot((dispose) => ({
      state: useTransactionEditForm({ transaction: TXN, onClose }),
      dispose,
    }))
    flush()
    state.saveTransaction()
    expect(mutate).toHaveBeenCalledOnce()
    dispose()
    resolveMutation()
    await settle()
    expect(onClose).not.toHaveBeenCalled()
    expect(invalidate).toHaveBeenCalledWith({}, { transactionId: 100 })
  })

  it('skips onClose for a pending-row approval that lands after unmount', async () => {
    const onClose = vi.fn()
    const { state, dispose } = createRoot((dispose) => ({
      state: useTransactionEditForm({
        transaction: { ...TXN, budget_category: 'Food - Groceries' },
        isPending: true,
        pendingTransactionId: 9,
        onClose,
      }),
      dispose,
    }))
    flush()
    state.saveTransaction()
    expect(mutate).toHaveBeenCalledOnce()
    dispose()
    resolveMutation()
    await settle()
    expect(onClose).not.toHaveBeenCalled()
  })
})
