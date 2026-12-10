import ApiErrorAlert from '@components/shared/ApiErrorAlert'
import CategoryTreeSelectDialog from '@components/transactions/CategoryTreeSelectDialog'
import TransactionsTableListCard from '@components/transactions/table/TransactionsTableListCard'
import TransactionsTablePagination from '@components/transactions/table/TransactionsTablePagination'
import { budgetCategoryColorsFromData } from '@composables/budgetCategoryColors'
import type { Transaction } from '@types'
import type { JSX } from '@solidjs/web'
import { createPendingCategoryApproval } from './createPendingCategoryApproval'
import { PENDING_NOT_APPROVABLE_REASON, isApprovable } from './toPendingListRow'
import { usePendingTransactionsList } from './usePendingTransactionsList'

// Pending rows carry no category (`toPendingListRow` blanks it), so no pill needs a color.
const noCategoryColors = budgetCategoryColorsFromData(undefined)

/**
 * The Pending tab of the Transactions page: every `status=pending` row, unfiltered.
 * Picking a category approves the row; rows with no transaction number can't be.
 */
export default function PendingTransactionsTab(): JSX.Element {
  const list = usePendingTransactionsList()
  const approval = createPendingCategoryApproval()

  const assignDisabledReason = (row: Transaction) => {
    const raw = row.id == null ? undefined : list.rawById(row.id)
    return raw && !isApprovable(raw) ? PENDING_NOT_APPROVABLE_REASON : undefined
  }

  return (
    <div class="space-y-6" data-testid="pending-transactions-tab">
      <ApiErrorAlert
        error={list.query.isError && list.query.error}
        title="Could not load pending transactions"
        dataTestId="pending-transactions-error-alert"
      />
      <ApiErrorAlert
        error={approval.categoryAssignError()}
        title="Could not approve transaction"
        dataTestId="pending-transactions-approve-error-alert"
        close={() => approval.setCategoryAssignError(null)}
      />

      <TransactionsTableListCard
        cardTitle={() => 'Pending review'}
        isLoadingCondition={list.isLoadingCondition}
        paginatedData={list.paginatedData}
        categoryColors={() => noCategoryColors}
        mutatingTransactionId={approval.mutatingTransactionId}
        openCategoryDialog={approval.openCategoryDialog}
        rowHref={(r) => `/budget-visualizer/transactions/pending/${r.id}/edit`}
        assignDisabledReason={assignDisabledReason}
        listLabel="Pending review"
        emptyMessage="Nothing waiting for review."
        listTestId="pending-transactions-list"
      />

      <TransactionsTablePagination status="pending" />

      <CategoryTreeSelectDialog
        open={approval.categoryDialogOpen()}
        onOpenChange={approval.setCategoryDialogOpen}
        value=""
        onSelect={approval.handleCategorySelect}
        subtitle={
          approval.categoryDialogTarget()?.memo || approval.categoryDialogTarget()?.description || undefined
        }
      />
    </div>
  )
}
