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

const summaryRows = [row('Food', null, 0), row('Housing', null, 900), row('Housing - Rent', 7, 900)]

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
vi.mock('@api/hooks/budgetCategories/useBudgetCategories', () => ({
  default: () => ({
    data: [{ data: { Food: {}, Housing: { Rent: {} }, Travel: {} } }],
    isPending: false,
    isError: false,
  }),
}))
vi.mock('@components/transactions/charts/DailyIntervalLineChart/DailyIntervalLineChart', () => ({
  default: () => null,
}))
vi.mock('@components/transactions/charts/BudgetCategoryTreemap', () => ({
  default: (props: { data: BudgetCategorySummary[]; onCellClick?: (r: BudgetCategorySummary) => void }) => (
    <button
      type="button"
      data-testid="treemap-cell"
      data-paths={props.data.map((r) => r.full_path).join('|')}
      onClick={() => props.onCellClick?.(row('Housing - Rent', 7, 900))}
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

  const select = () => screen.getByTestId<HTMLSelectElement>(selectTid)
  const pick = (category: string) => {
    select().value = category
    fireEvent.change(select())
  }
  const treemapPaths = () => screen.getByTestId('treemap-cell').getAttribute('data-paths')

  it('lists every budget category, including ones with no spending', () => {
    renderRow()
    const options = [...select().querySelectorAll('option')].map((o) => o.value).filter(Boolean)
    expect(options).toEqual(['Food', 'Housing', 'Housing - Rent', 'Travel'])
  })

  it('defaults to the top spending category, with the treemap showing every category', () => {
    renderRow()
    expect(select().value).toBe('Housing')
    expect(treemapPaths()).toBe('Food|Housing|Housing - Rent')
    expect(historicalCategories.at(-1)).toBe('Housing')
    expect(transactionsState.selectedBudgetCategory).toBeNull()
  })

  it('charts the picked category without narrowing the treemap or filtering the table', () => {
    renderRow()
    pick('Travel')
    expect(historicalCategories.at(-1)).toBe('Travel')
    expect(treemapPaths()).toBe('Food|Housing|Housing - Rent')
    expect(transactionsState.selectedBudgetCategory).toBeNull()
  })

  it('a treemap click charts that category and filters the table', () => {
    renderRow()
    fireEvent.click(screen.getByTestId('treemap-cell'))
    expect(select().value).toBe('Housing - Rent')
    expect(historicalCategories.at(-1)).toBe('Housing - Rent')
    expect(transactionsState.selectedBudgetCategory).toBe('Housing - Rent')
  })
})
