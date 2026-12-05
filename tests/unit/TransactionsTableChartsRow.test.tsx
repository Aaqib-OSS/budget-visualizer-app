import { fireEvent, render, screen } from '@solidjs/testing-library'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setSelectedBudgetCategory, transactionsState } from '@stores/transactionsStore'
import type { BudgetCategorySummary } from '@types'

const row = (full_path: string, parent_id: number | null, total_amount_debit: number) =>
  ({
    category_id: full_path.length,
    category_name: full_path,
    full_path,
    budget_category: full_path,
    parent_id,
    total_amount_debit,
  }) as BudgetCategorySummary

const summaryRows = [row('Food', null, 0), row('Housing', null, 900), row('Housing - Rent', 2, 900)]

const historicalCategories: string[] = []

vi.mock('@api/hooks/budgetCategories/useBudgetCategorySummary', () => ({
  default: () => ({ data: summaryRows, isLoading: false, isError: false, error: null }),
}))
vi.mock('@api/hooks/budgetCategories/useHistoricalSummaryForBudgetCategory', () => ({
  default: (category: () => string) => ({
    get data() {
      historicalCategories.push(category())
      return []
    },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
  }),
}))
vi.mock('@components/transactions/charts/DailyIntervalLineChart/DailyIntervalLineChart', () => ({
  default: () => null,
}))
vi.mock('@components/transactions/charts/BudgetCategoryTreemap', () => ({
  default: (props: { onCellClick?: (r: BudgetCategorySummary) => void }) => (
    <button
      type="button"
      data-testid="treemap-cell"
      onClick={() => props.onCellClick?.(row('Food', null, 5))}
    />
  ),
}))

const { default: TransactionsTableChartsRow } =
  await import('@components/transactions/table/TransactionsTableChartsRow')

const selectTid = 'transactions-budget-category-title-select'

const renderRow = () =>
  render(() => (
    <TransactionsTableChartsRow
      firstDay={undefined}
      chartTimeFrame="month"
      chartDate={() => '03-2026'}
      categoryColors={() => ({}) as never}
    />
  ))

describe('TransactionsTableChartsRow category title', () => {
  beforeEach(() => {
    setSelectedBudgetCategory(null)
    historicalCategories.length = 0
  })

  it('defaults the title to the top spending category without filtering the table', () => {
    renderRow()
    expect(screen.getByTestId<HTMLSelectElement>(selectTid).value).toBe('Housing')
    expect(historicalCategories.at(-1)).toBe('Housing')
    expect(transactionsState.selectedBudgetCategory).toBeNull()
  })

  it('loads the picked category and filters the table', () => {
    renderRow()
    const select = screen.getByTestId<HTMLSelectElement>(selectTid)
    select.value = 'Housing - Rent'
    fireEvent.change(select)
    expect(historicalCategories.at(-1)).toBe('Housing - Rent')
    expect(transactionsState.selectedBudgetCategory).toBe('Housing - Rent')
  })

  it('keeps the title in sync with treemap clicks', () => {
    renderRow()
    fireEvent.click(screen.getByTestId('treemap-cell'))
    expect(screen.getByTestId<HTMLSelectElement>(selectTid).value).toBe('Food')
    expect(transactionsState.selectedBudgetCategory).toBe('Food')
  })
})
