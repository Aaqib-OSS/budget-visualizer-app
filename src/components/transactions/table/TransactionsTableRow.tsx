import type { Accessor } from 'solid-js'
import type { Transaction } from '@types'
import type { BudgetCategoryColorHelpers } from '@composables/budgetCategoryColors'
import { createTransactionsTableRowMoney } from '@components/transactions/table/createTransactionsTableRowMoney'
import TransactionsTableRowAmounts from '@components/transactions/table/TransactionsTableRowAmounts'
import TransactionsTableRowCategoryColumn from '@components/transactions/table/TransactionsTableRowCategoryColumn'
import TransactionsTableRowPrimaryColumn from '@components/transactions/table/TransactionsTableRowPrimaryColumn'
import { createRowMemoAmbiguity } from '@components/transactions/table/createRowMemoAmbiguity'

export default function TransactionsTableRow(props: {
  row: Transaction
  categoryColors: Accessor<BudgetCategoryColorHelpers>
  mutatingTransactionId: Accessor<number | null>
  openCategoryDialog: (row: Transaction) => void
  openSplitDrawer?: (row: Transaction) => void
  /** Description link target; defaults to the transaction edit page. */
  href?: string
  /** When set, the assign button is disabled and this is shown as the reason. */
  assignDisabledReason?: string
}) {
  const row = () => props.row
  const money = createTransactionsTableRowMoney(row)
  const isMemoAmbiguous = createRowMemoAmbiguity(row)

  return (
    <li
      class="grid grid-cols-[2fr_1fr_150px] items-center gap-4 rounded-lg border border-border p-4 transition-colors hover:bg-accent/50"
      data-testid={row().id != null ? `transaction-row-${row().id}` : undefined}
    >
      <TransactionsTableRowPrimaryColumn
        row={props.row}
        isCredit={money.isCredit}
        isMemoAmbiguous={isMemoAmbiguous}
        href={props.href}
      />

      <TransactionsTableRowCategoryColumn
        row={props.row}
        isCredit={money.isCredit}
        isMemoAmbiguous={isMemoAmbiguous}
        categoryColors={props.categoryColors}
        mutatingTransactionId={props.mutatingTransactionId}
        openCategoryDialog={props.openCategoryDialog}
        openSplitDrawer={props.openSplitDrawer}
        assignDisabledReason={props.assignDisabledReason}
      />

      <TransactionsTableRowAmounts row={props.row} hasDebit={money.hasDebit} hasCredit={money.hasCredit} />
    </li>
  )
}
