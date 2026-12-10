import { createStore, flush } from 'solid-js'
import { useLocation } from '@solidjs/router'
import { fireEvent, render, screen } from '@solidjs/testing-library'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MemoryRouterShell from '@mocks/MemoryRouterShell'
import type { Memo } from '@types'
import type { JSX } from '@solidjs/web'
import { clearAllFilters, transactionsState } from '@stores/transactionsStore'

// The page's data and the heavy children are stubbed; the tabs, the selects and
// the real URL sync they host are what's under test.
vi.mock('@components/transactions/table/createTransactionsTableDerivedData', () => ({
  createTransactionsTableDerivedData: () => ({
    query: { isError: false, error: null },
    flattenedData: () => [],
    totals: () => undefined,
    categoryTotals: () => [],
    firstDay: () => undefined,
    chartTimeFrame: () => 'month',
    chartDate: () => '',
    categoryColors: () => undefined,
    cardTitle: () => 'Recent transactions',
    isLoadingCondition: () => false,
    paginatedData: () => [],
  }),
}))
vi.mock('@components/transactions/table/createTransactionsTableCategoryAssignment', () => ({
  createTransactionsTableCategoryAssignment: () => ({
    categoryAssignError: () => null,
    setCategoryAssignError: () => {},
    setMutatingTransactionId: () => {},
    mutatingTransactionId: () => null,
    openCategoryDialog: () => {},
    categoryDialogOpen: () => false,
    setCategoryDialogOpen: () => {},
    categoryDialogTarget: () => null,
    handleCategorySelect: () => {},
  }),
}))
vi.mock('@components/transactions/table/createTransactionsTableSplitDrawer', () => ({
  createTransactionsTableSplitDrawer: () => ({
    target: () => null,
    open: () => false,
    openSplitDrawer: () => {},
    closeSplitDrawer: () => {},
    handleSubmit: () => {},
    handleClear: () => {},
    saving: () => false,
    error: () => null,
    strayError: () => null,
    setStrayError: () => {},
  }),
}))
const stub = (testId?: string) => ({ default: () => (testId ? <div data-testid={testId} /> : null) })
vi.mock('@components/transactions/summaries/PeriodHeader', () => stub())
vi.mock('@components/transactions/summaries/SummaryStatsCards', () => stub())
vi.mock('@components/transactions/summaries/MonthSummaryTable', () => stub())
vi.mock('@components/transactions/summaries/WeekSummaryTable', () => stub())
vi.mock('@components/transactions/table/TransactionsTableChartsRow', () => stub())
vi.mock('@components/transactions/table/TransactionsTableListCard', () => stub('recent-list-card'))
vi.mock('@components/transactions/table/TransactionsTablePagination', () => stub())
vi.mock('@components/transactions/CategoryTreeSelectDialog', () => stub())
vi.mock('@components/transactions/forms/SplitBudgetCategoryDrawer', () => stub())
vi.mock('@components/transactions/pending/PendingTransactionsTab', () => stub('pending-tab-content'))

const ok = <T,>(data: T[]) => ({ data, isError: false })
vi.mock('@api/hooks/timeUnits/years/useYears', () => ({ default: () => ok([]) }))
vi.mock('@api/hooks/timeUnits/months/useMonths', () => ({ default: () => ok([]) }))
vi.mock('@api/hooks/timeUnits/weeks/useWeeks', () => ({ default: () => ok([]) }))
vi.mock('@api/hooks/timeUnits/days/useDays', () => ({ default: () => ok([]) }))
vi.mock('@components/transactions/selects/TransactionMemoFilterField', () => ({ default: () => null }))

const [memoQuery, setMemoQuery] = createStore<{ data: Memo | undefined }>({ data: undefined })
vi.mock('@api/hooks/memos/useMemoById', () => ({ useMemoById: () => memoQuery }))

const { default: TransactionsTable } = await import('@components/transactions/table/TransactionsTable')

function renderAt(path: string) {
  let search = () => ''
  function LocationProbe() {
    const loc = useLocation()
    search = () => loc.search
    return null
  }
  render((): JSX.Element => (
    <MemoryRouterShell initialPath={path}>
      <>
        <TransactionsTable />
        <LocationProbe />
      </>
    </MemoryRouterShell>
  ))
  flush()
  return { search: () => search() }
}

/** Kobalte tabs select on mouse/pointer down, so send the full press. */
function press(el: HTMLElement) {
  fireEvent.pointerDown(el, { pointerType: 'mouse', button: 0 })
  fireEvent.mouseDown(el, { button: 0 })
  fireEvent.pointerUp(el, { pointerType: 'mouse', button: 0 })
  fireEvent.mouseUp(el, { button: 0 })
  fireEvent.click(el, { button: 0 })
  flush()
}

const selectsWrapper = () => screen.getByTestId('transactions-table-selects-wrapper')

describe('TransactionsTable tabs', () => {
  beforeEach(() => {
    clearAllFilters()
    setMemoQuery((s) => {
      s.data = undefined
    })
    flush()
  })

  it('opens on Recent with the selects visible', () => {
    renderAt('/budget-visualizer/transactions')
    expect(screen.getByTestId('transactions-tab-recent')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('recent-list-card')).toBeInTheDocument()
    expect(screen.queryByTestId('pending-tab-content')).not.toBeInTheDocument()
    expect(selectsWrapper()).not.toHaveAttribute('hidden')
  })

  it('opens on Pending from ?tab=pending', () => {
    renderAt('/budget-visualizer/transactions?tab=pending')
    expect(screen.getByTestId('transactions-tab-pending')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('pending-tab-content')).toBeInTheDocument()
    // Recent stays mounted (hidden) so its pager keeps its page.
    expect(screen.getByTestId('recent-list-card').closest('[hidden]')).not.toBeNull()
  })

  it('keeps Recent mounted through a round trip, so its page is not reset', () => {
    renderAt('/budget-visualizer/transactions')
    const recent = screen.getByTestId('recent-list-card')
    expect(recent.closest('[hidden]')).toBeNull()

    press(screen.getByTestId('transactions-tab-pending'))
    expect(recent.isConnected).toBe(true)
    expect(recent.closest('[hidden]')).not.toBeNull()

    press(screen.getByTestId('transactions-tab-recent'))
    // Same node, not a remount: a remounted pager would reset the offset to 0.
    expect(screen.getByTestId('recent-list-card')).toBe(recent)
    expect(recent.closest('[hidden]')).toBeNull()
  })

  it('filters survive a round trip through Pending', () => {
    const loc = renderAt('/budget-visualizer/transactions?memoId=3')
    // The memo loads after mount, as it does from the API.
    setMemoQuery((s) => {
      s.data = { id: 3, name: 'CAFE', recurring: false, necessary: false, ambiguous: false } as Memo
    })
    flush()
    expect(transactionsState.selectedMemoId).toBe(3)
    expect(transactionsState.selectedMemo).toBe('CAFE')

    press(screen.getByTestId('transactions-tab-pending'))
    expect(loc.search()).toBe('?memoId=3&tab=pending')
    expect(screen.getByTestId('pending-tab-content')).toBeInTheDocument()
    // Hidden, but still mounted so its URL sync keeps running.
    expect(selectsWrapper()).toHaveAttribute('hidden')
    expect(screen.getByTestId('transactions-table-selects')).toBeInTheDocument()
    expect(transactionsState.selectedMemoId).toBe(3)

    press(screen.getByTestId('transactions-tab-recent'))
    expect(loc.search()).toBe('?memoId=3')
    expect(selectsWrapper()).not.toHaveAttribute('hidden')
    expect(screen.getByTestId('recent-list-card')).toBeInTheDocument()
    expect(transactionsState.viewMode).toBe('memo')
    expect(transactionsState.selectedMemoId).toBe(3)
    expect(transactionsState.selectedMemo).toBe('CAFE')
  })
})
