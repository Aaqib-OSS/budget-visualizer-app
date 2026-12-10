import { createEffect, createMemo } from 'solid-js'
import type { Accessor } from 'solid-js'
import usePendingTransactions from '@api/hooks/transactions/usePendingTransactions'
import { fetchInfinitePagesUntilCount } from '@composables/infiniteQueryPagePrefetch'
import { rowsForPage } from '@components/transactions/table/transactionsTablePageWindow'
import { transactionsState } from '@stores/transactionsStore'
import type { PendingTransaction, Transaction } from '@types'
import { settledData } from '@api/helpers/settledData'
import { queryFlag } from '@api/helpers/queryFlag'
import { toPendingListRow } from './toPendingListRow'

export function usePendingTransactionsList() {
  const query = usePendingTransactions()

  // Same rule as the transactions table: a background refetch keeps the rows on screen.
  const isInitialLoading = () =>
    queryFlag(query, 'isLoading') || (queryFlag(query, 'isFetching') && !settledData(query)?.pages?.length)
  const isLoadingCondition = () =>
    isInitialLoading() || queryFlag(query, 'isFetchingNextPage') || queryFlag(query, 'isFetchingPreviousPage')

  /** Pages exactly as the server returned them, in offset order. */
  const loadedPages = createMemo(() => settledData(query)?.pages ?? [])

  const currentPage = () =>
    Math.floor(transactionsState.pendingTableOffset / transactionsState.transactionsTableLimit) + 1

  // Render the page the server returned for this offset — the same rule as the
  // main table (see `createTransactionsTableDerivedData`), so the rows and the
  // pager's server count can't drift apart.
  const pageRows = createMemo(() => rowsForPage(loadedPages(), currentPage()))
  const paginatedData: Accessor<readonly Transaction[]> = createMemo(() => pageRows().map(toPendingListRow))

  const rawRowsById = createMemo(() => {
    const byId = new Map<number, PendingTransaction>()
    for (const page of loadedPages()) for (const row of page) byId.set(row.id, row)
    return byId
  })
  const rawById = (id: number): PendingTransaction | undefined => rawRowsById().get(id)

  // The query only appends, so reaching page N means fetching pages 1..N.
  createEffect(currentPage, (page) => {
    void fetchInfinitePagesUntilCount(query, {
      currentCount: () => loadedPages().length,
      requiredCount: page,
    })
  })

  return { query, isLoadingCondition, paginatedData, rawById }
}
