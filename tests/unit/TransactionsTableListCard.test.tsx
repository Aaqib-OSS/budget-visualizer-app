import MemoryRouterShell from '@mocks/MemoryRouterShell'
import { render, screen } from '@solidjs/testing-library'
import { describe, expect, it, vi } from 'vitest'
import type { Transaction } from '@types'
import type { JSX } from '@solidjs/web'
import { budgetCategoryColorsFromData } from '@composables/budgetCategoryColors'
import { PENDING_NOT_APPROVABLE_REASON } from '@components/transactions/pending/toPendingListRow'

vi.mock('@api/hooks/memos/useMemoById', () => ({ useMemoById: () => ({ data: undefined }) }))

const { default: TransactionsTableListCard } =
  await import('@components/transactions/table/TransactionsTableListCard')

const categoryColors = budgetCategoryColorsFromData([])

const row = (id: number, fields: Partial<Transaction> = {}): Transaction => ({
  id,
  transaction_number: `T${id}`,
  date: '2026-05-01',
  description: `Row ${id}`,
  memo: 'Cafe',
  amount_debit: '-4.50',
  amount_credit: '0',
  budget_category: '',
  ...fields,
})

type CardProps = Parameters<typeof TransactionsTableListCard>[0]

function renderCard(rows: Transaction[], extra: Partial<CardProps> = {}) {
  const openCategoryDialog = vi.fn()
  const props: CardProps = {
    cardTitle: () => 'Pending review',
    isLoadingCondition: () => false,
    paginatedData: () => rows,
    categoryColors: () => categoryColors,
    mutatingTransactionId: () => null,
    openCategoryDialog,
    ...extra,
  }
  render((): JSX.Element => (
    <MemoryRouterShell>
      <TransactionsTableListCard {...props} />
    </MemoryRouterShell>
  ))
  return { openCategoryDialog }
}

describe('TransactionsTableListCard optional props', () => {
  it('defaults the list test id, link target and empty message', () => {
    renderCard([row(1)])
    expect(screen.getByTestId('transactions-table')).toBeInTheDocument()
    expect(screen.getByTestId('transaction-link-1')).toHaveAttribute(
      'href',
      '/budget-visualizer/transactions/1/edit',
    )
    expect(screen.getByTestId('assign-category-1')).not.toBeDisabled()
  })

  it('uses rowHref and listTestId when given', () => {
    renderCard([row(1)], {
      rowHref: (r) => `/budget-visualizer/pending-transactions/${r.id}/edit`,
      listTestId: 'pending-transactions-list',
    })
    expect(screen.getByTestId('pending-transactions-list')).toBeInTheDocument()
    expect(screen.queryByTestId('transactions-table')).not.toBeInTheDocument()
    expect(screen.getByTestId('transaction-link-1')).toHaveAttribute(
      'href',
      '/budget-visualizer/pending-transactions/1/edit',
    )
  })

  it('disables assign with the reason as muted text linked by aria-describedby', () => {
    const reason = PENDING_NOT_APPROVABLE_REASON
    const { openCategoryDialog } = renderCard([row(1), row(2)], {
      assignDisabledReason: (r) => (r.id === 1 ? reason : undefined),
    })
    const disabled = screen.getByTestId('assign-category-1')
    expect(disabled).toBeDisabled()
    const reasonEl = screen.getByTestId('assign-disabled-reason-1')
    expect(reasonEl).toHaveTextContent(reason)
    expect(reasonEl.id).not.toBe('')
    expect(disabled).toHaveAttribute('aria-describedby', reasonEl.id)
    disabled.click()
    expect(openCategoryDialog).not.toHaveBeenCalled()

    expect(screen.getByTestId('assign-category-2')).not.toBeDisabled()
    expect(screen.queryByTestId('assign-disabled-reason-2')).not.toBeInTheDocument()
    expect(screen.getByTestId('assign-category-2')).not.toHaveAttribute('aria-describedby')
  })

  it('labels the list "Transactions" by default and with listLabel when given', () => {
    renderCard([row(1)])
    expect(screen.getByRole('list', { name: 'Transactions' })).toBeInTheDocument()
  })

  it('uses listLabel as the list accessible name', () => {
    renderCard([row(1)], { listLabel: 'Pending review' })
    expect(screen.getByRole('list', { name: 'Pending review' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Transactions' })).not.toBeInTheDocument()
  })

  it('shows emptyMessage when there are no rows', () => {
    renderCard([], { emptyMessage: 'Nothing waiting for review.' })
    expect(screen.getByText('Nothing waiting for review.')).toBeInTheDocument()
  })

  it('falls back to the default empty message', () => {
    renderCard([])
    expect(screen.getByText('No transactions for the current filters.')).toBeInTheDocument()
  })
})
