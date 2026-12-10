import type { Accessor } from 'solid-js'
import { For, Show } from 'solid-js'
import type { Transaction } from '@types'
import type { BudgetCategoryColorHelpers } from '@composables/budgetCategoryColors'
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card'
import { Skeleton } from '@components/ui/skeleton'
import TransactionsTableRow from '@components/transactions/table/TransactionsTableRow'
import type { JSX } from '@solidjs/web'

export default function TransactionsTableListCard(props: {
  cardTitle: Accessor<string>
  isLoadingCondition: Accessor<boolean>
  /** Read-only: these are the query's stored page rows, not a copy to mutate. */
  paginatedData: Accessor<readonly Transaction[]>
  categoryColors: Accessor<BudgetCategoryColorHelpers>
  mutatingTransactionId: Accessor<number | null>
  openCategoryDialog: (row: Transaction) => void
  openSplitDrawer?: (row: Transaction) => void
  /** Description link target per row; defaults to the transaction edit page. */
  rowHref?: (row: Transaction) => string
  /** A string disables the row's assign button and is shown as the reason. */
  assignDisabledReason?: (row: Transaction) => string | undefined
  /** Defaults to "No transactions for the current filters." */
  emptyMessage?: string
  /** Accessible name of the list. Defaults to "Transactions". */
  listLabel?: string
  /** Defaults to `transactions-table`. */
  listTestId?: string
}): JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{props.cardTitle()}</CardTitle>
      </CardHeader>
      <CardContent>
        <Show when={props.isLoadingCondition()}>
          <div class="space-y-3">
            <For each={Array.from({ length: 6 })}>
              {() => (
                <div class="flex items-center justify-between rounded-lg border border-border p-4">
                  <div class="flex items-center gap-4">
                    <Skeleton class="size-10 rounded-full" />
                    <div class="space-y-2">
                      <Skeleton class="h-4 w-[200px]" />
                      <Skeleton class="h-3 w-[140px]" />
                    </div>
                  </div>
                  <Skeleton class="h-4 w-[80px]" />
                </div>
              )}
            </For>
          </div>
        </Show>

        <Show when={!props.isLoadingCondition() && props.paginatedData().length > 0}>
          <ul
            // Preflight's list-style: none drops list semantics in Safari/VoiceOver; the role restores them.
            role="list" // NOSONAR
            aria-label={props.listLabel ?? 'Transactions'}
            class="space-y-2"
            data-testid={props.listTestId ?? 'transactions-table'}
          >
            <For each={props.paginatedData()}>
              {(row) => (
                <TransactionsTableRow
                  row={row}
                  categoryColors={props.categoryColors}
                  mutatingTransactionId={props.mutatingTransactionId}
                  openCategoryDialog={props.openCategoryDialog}
                  openSplitDrawer={props.openSplitDrawer}
                  href={props.rowHref?.(row)}
                  assignDisabledReason={props.assignDisabledReason?.(row)}
                />
              )}
            </For>
          </ul>
        </Show>

        <Show when={!props.isLoadingCondition() && props.paginatedData().length === 0}>
          <div class="py-8 text-center text-muted-foreground">
            {props.emptyMessage ?? 'No transactions for the current filters.'}
          </div>
        </Show>
      </CardContent>
    </Card>
  )
}
