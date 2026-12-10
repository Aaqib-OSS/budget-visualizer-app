import { useMutation, useQueryClient } from '@tanstack/solid-query'
import { mutationKeys } from '@api/queryKeys'
import { invalidateAfterPendingTransactionApprove } from '@api/queryInvalidation'
import { updatePendingTransaction } from '@api/transactions/updatePendingTransaction'

/**
 * @param options.awaitInvalidation - Keep the mutation pending until the pending
 *   list has refetched, so a row that was just approved stays in its saving state
 *   until the refetch drops it (the Pending tab). Leave it off where a `mutate()`
 *   callback navigates (the edit page's `history.back()`): TanStack holds those
 *   callbacks until `onSuccess` settles.
 */
export default function mutatePendingTransaction(options: { awaitInvalidation?: boolean } = {}) {
  const queryClient = useQueryClient()

  return useMutation(() => ({
    mutationKey: mutationKeys.mutatePendingTransaction,
    mutationFn: async ({
      pendingTransactionId,
      budgetCategory,
    }: {
      pendingTransactionId: number
      budgetCategory: string
    }) => updatePendingTransaction(pendingTransactionId, budgetCategory),
    // Assigning a category approves the row, which writes a transaction. Not awaited by default:
    // TanStack holds the `mutate()` callbacks (the edit form's `history.back()`) until this settles.
    onSuccess: (_data, { pendingTransactionId }) => {
      const invalidation = invalidateAfterPendingTransactionApprove(queryClient, { pendingTransactionId })
      if (options.awaitInvalidation) return invalidation
      void invalidation
    },
  }))
}
