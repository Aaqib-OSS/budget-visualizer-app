import { Show, createStore, flush } from 'solid-js'
import { fireEvent, render, screen } from '@solidjs/testing-library'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MemoryRouterShell from '@mocks/MemoryRouterShell'
import type { PendingTransaction } from '@types'
import type { JSX } from '@solidjs/web'
import { setTransactionsTableLimit, updatePendingTableOffset } from '@stores/transactionsStore'
import { PENDING_NOT_APPROVABLE_REASON } from '@components/transactions/pending/toPendingListRow'

const pendingRow = (id: number, over: Partial<PendingTransaction> = {}) =>
  ({
    id,
    created_at: '2026-12-01T00:00:00Z',
    transaction_number: `T-${id}`,
    transaction_data: {
      description: `Pending ${id}`,
      memo: 'COFFEE',
      date: '2026-12-01',
      budget_category: 'Food',
    },
    amount_debit: '12.50',
    transaction_date: '2026-12-01',
    memo_name: 'COFFEE',
    status: 'pending',
    ...over,
  }) as unknown as PendingTransaction

const [query, setQuery] = createStore({
  data: { pages: [] as PendingTransaction[][] },
  isError: false,
  error: null as unknown,
  isLoading: false,
  isFetching: false,
  isFetchingNextPage: false,
  isFetchingPreviousPage: false,
  hasNextPage: false,
  fetchNextPage: vi.fn(async () => undefined),
})
vi.mock('@api/hooks/transactions/usePendingTransactions', () => ({ default: () => query }))
vi.mock('@api/hooks/transactions/useTransactionsCount', () => ({
  default: () => ({ data: 2, error: null, refetch: vi.fn(async () => undefined) }),
}))
const mutate = vi.fn<(vars: unknown) => Promise<undefined>>(async () => undefined)
vi.mock('@api/hooks/transactions/mutatePendingTransaction', () => ({ default: () => ({ mutate }) }))
vi.mock('@api/hooks/memos/useMemoById', () => ({ useMemoById: () => ({ data: undefined }) }))
vi.mock('@components/transactions/CategoryTreeSelectDialog', () => ({
  default: (props: { open: boolean; onSelect: (v: string) => void; subtitle?: string }) => (
    <Show when={props.open}>
      <div data-testid="category-tree-select-dialog">
        <span data-testid="dialog-subtitle">{props.subtitle}</span>
        <button data-testid="dialog-pick-food" onClick={() => props.onSelect('Food')}>
          Food
        </button>
      </div>
    </Show>
  ),
}))

const { default: PendingTransactionsTab } =
  await import('@components/transactions/pending/PendingTransactionsTab')

function renderTab() {
  render((): JSX.Element => (
    <MemoryRouterShell initialPath="/budget-visualizer/transactions?tab=pending">
      <PendingTransactionsTab />
    </MemoryRouterShell>
  ))
  flush()
}

function setPages(pages: PendingTransaction[][]) {
  setQuery((s) => {
    s.data.pages = pages
  })
  flush()
}

describe('PendingTransactionsTab', () => {
  beforeEach(() => {
    setTransactionsTableLimit(100)
    flush()
    updatePendingTableOffset(0)
    flush()
    setQuery((s) => {
      s.isError = false
      s.error = null
    })
    flush()
    mutate.mockClear()
  })

  it('renders pending rows with assign buttons, linking to the pending edit page', () => {
    setPages([[pendingRow(5), pendingRow(6)]])
    renderTab()
    expect(screen.getByText('Pending review')).toBeInTheDocument()
    const list = screen.getByTestId('pending-transactions-list')
    expect(list.querySelectorAll('li')).toHaveLength(2)
    expect(screen.getByTestId('transaction-link-5')).toHaveAttribute(
      'href',
      '/budget-visualizer/transactions/pending/5/edit',
    )
    // The jsonb category is not shown as a pill: every pending row offers Assign.
    expect(screen.getByTestId('assign-category-5')).not.toBeDisabled()
    expect(screen.getByTestId('assign-category-6')).not.toBeDisabled()
  })

  it("disables an un-approvable row's assign button with the reason", () => {
    setPages([
      [pendingRow(5), pendingRow(7, { transaction_number: null, transaction_data: { memo: 'X' } as never })],
    ])
    renderTab()
    const disabled = screen.getByTestId('assign-category-7')
    expect(disabled).toBeDisabled()
    const reason = screen.getByTestId('assign-disabled-reason-7')
    expect(reason).toHaveTextContent(PENDING_NOT_APPROVABLE_REASON)
    expect(disabled).toHaveAttribute('aria-describedby', reason.id)
    expect(screen.getByTestId('assign-category-5')).not.toBeDisabled()
  })

  it('picking a category approves the pending row', () => {
    setPages([[pendingRow(5)]])
    renderTab()
    fireEvent.click(screen.getByTestId('assign-category-5'))
    expect(screen.getByTestId('dialog-subtitle')).toHaveTextContent('COFFEE')
    fireEvent.click(screen.getByTestId('dialog-pick-food'))
    expect(mutate).toHaveBeenCalledWith({ pendingTransactionId: 5, budgetCategory: 'Food' })
  })

  it('shows the empty message when nothing is pending', () => {
    setPages([[]])
    renderTab()
    expect(screen.getByText('Nothing waiting for review.')).toBeInTheDocument()
  })

  it('shows the load error', () => {
    setPages([])
    setQuery((s) => {
      s.isError = true
      s.error = new Error('boom')
    })
    flush()
    renderTab()
    expect(screen.getByTestId('pending-transactions-error-alert')).toHaveTextContent('boom')
  })
})
