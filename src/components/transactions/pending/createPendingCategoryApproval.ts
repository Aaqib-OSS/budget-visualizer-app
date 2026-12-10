import mutatePendingTransaction from '@api/hooks/transactions/mutatePendingTransaction'
import { extractApiErrorMessage } from '@api/extractApiErrorMessage'
import { createSignal } from 'solid-js'
import type { Transaction } from '@types'

/**
 * Category assignment for the pending list: picking a category approves the row.
 * Same shape as `createTransactionsTableCategoryAssignment`, so the list card and
 * category dialog take either. `mutatePendingTransaction`'s own `onSuccess`
 * invalidates, and the refetch drops the approved row from the list. It awaits that
 * invalidation so the row keeps its saving state until it is gone, rather than
 * flashing a live "Assign category" button a second click could re-approve.
 */
export function createPendingCategoryApproval() {
  const mutation = mutatePendingTransaction({ awaitInvalidation: true })

  const [categoryDialogOpen, setCategoryDialogOpen] = createSignal(false)
  const [categoryDialogTarget, setCategoryDialogTarget] = createSignal<Transaction | null>(null)
  const [mutatingTransactionId, setMutatingTransactionId] = createSignal<number | null>(null)
  const [categoryAssignError, setCategoryAssignError] = createSignal<string | null>(null)

  function openCategoryDialog(row: Transaction) {
    setCategoryAssignError(null)
    setCategoryDialogTarget(row)
    setCategoryDialogOpen(true)
  }

  function handleCategorySelect(budgetCategory: string) {
    const target = categoryDialogTarget()
    if (!target || target.id == null) return
    setCategoryAssignError(null)
    setMutatingTransactionId(target.id)
    void mutation.mutate({ pendingTransactionId: target.id, budgetCategory }).then(
      () => {
        setMutatingTransactionId(null)
        setCategoryAssignError(null)
      },
      (err) => {
        setMutatingTransactionId(null)
        setCategoryAssignError(extractApiErrorMessage(err))
        setCategoryDialogOpen(true)
      },
    )
  }

  return {
    categoryDialogOpen,
    setCategoryDialogOpen,
    categoryDialogTarget,
    mutatingTransactionId,
    categoryAssignError,
    setCategoryAssignError,
    openCategoryDialog,
    handleCategorySelect,
  }
}
