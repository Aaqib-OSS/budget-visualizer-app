import { useInfiniteQuery } from '@tanstack/solid-query'
import { queryKeys } from '@api/queryKeys'
import { fetchPendingTransactions } from '@api/transactions/fetchPendingTransactions'
import { transactionsState } from '@stores/transactionsStore'

/** The pending list is always the unfiltered `status=pending` set, regardless of the Recent filters. */
export default function usePendingTransactions() {
  return useInfiniteQuery(() => {
    const limit = transactionsState.transactionsTableLimit

    return {
      queryKey: queryKeys.pendingTransactions.list(limit),
      initialPageParam: 0,
      queryFn: ({ pageParam }) => {
        const page = Number(pageParam)

        return fetchPendingTransactions({ limit, offset: page, status: 'pending' })
      },
      getNextPageParam: (lastPage, allPages) => {
        if (lastPage.length < limit) return undefined
        return allPages.length * limit
      },
      refetchOnWindowFocus: false,
    }
  })
}
