import { createRoot, flush } from 'solid-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@api/HttpError'
import type { Transaction } from '@types'

type Settle = { onSuccess: () => Promise<void>; onError: (err: unknown) => Promise<void> }

/** `mutate` returns a promise; each call's settle functions resolve or reject it, then flush. */
const settles: Settle[] = []
const mutate = vi.fn<(vars: unknown) => Promise<unknown>>(
  () =>
    new Promise((resolve, reject) => {
      const settled = async () => {
        await Promise.resolve()
        await Promise.resolve()
        flush()
      }
      settles.push({
        onSuccess: () => (resolve(undefined), settled()),
        onError: (err) => (reject(err), settled()),
      })
    }),
)
const mutateHook = vi.hoisted(() => vi.fn())
vi.mock('@api/hooks/transactions/mutatePendingTransaction', () => ({
  default: (opts?: unknown) => (mutateHook(opts), { mutate }),
}))
const invalidation = vi.hoisted(() => ({
  invalidateAfterPendingTransactionApprove: vi.fn(),
  invalidateAfterTransactionUpdate: vi.fn(),
}))
vi.mock('@api/queryInvalidation', () => invalidation)

const { createPendingCategoryApproval } =
  await import('@components/transactions/pending/createPendingCategoryApproval')

const row = { id: 7, budget_category: '' } as unknown as Transaction

function setup() {
  const a = createRoot(() => createPendingCategoryApproval())
  a.openCategoryDialog(row)
  flush()
  a.handleCategorySelect('Food')
  flush()
  return { a, cbs: settles.at(-1)! }
}

beforeEach(() => {
  mutate.mockClear()
  mutateHook.mockClear()
  settles.length = 0
  invalidation.invalidateAfterPendingTransactionApprove.mockClear()
  invalidation.invalidateAfterTransactionUpdate.mockClear()
})

describe('createPendingCategoryApproval', () => {
  it('approves the pending row with the picked category', async () => {
    const { a, cbs } = setup()
    expect(mutate).toHaveBeenCalledWith({ pendingTransactionId: 7, budgetCategory: 'Food' })
    expect(a.mutatingTransactionId()).toBe(7)

    await cbs.onSuccess()
    expect(a.mutatingTransactionId()).toBeNull()
    expect(a.categoryAssignError()).toBeNull()
    // The hook's own onSuccess invalidates; the call site must not do it again.
    expect(invalidation.invalidateAfterPendingTransactionApprove).not.toHaveBeenCalled()
    expect(invalidation.invalidateAfterTransactionUpdate).not.toHaveBeenCalled()
  })

  it('opts into awaiting invalidation so the row stays saving until the list refetches', () => {
    setup()
    expect(mutateHook).toHaveBeenCalledWith({ awaitInvalidation: true })
  })

  it("reopens the dialog with the server's message on failure", async () => {
    const { a, cbs } = setup()
    a.setCategoryDialogOpen(false)
    flush()
    await cbs.onError(
      new HttpError({
        method: 'PATCH',
        url: '/x',
        status: 422,
        data: { message: 'Pending transaction has no transaction number' },
      }),
    )
    expect(a.categoryAssignError()).toBe('Pending transaction has no transaction number')
    expect(a.mutatingTransactionId()).toBeNull()
    expect(a.categoryDialogOpen()).toBe(true)
  })

  it('ignores a pick with no target', () => {
    const a = createRoot(() => createPendingCategoryApproval())
    a.handleCategorySelect('Food')
    expect(mutate).not.toHaveBeenCalled()
  })
})
