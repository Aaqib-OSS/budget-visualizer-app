import type { BudgetCategorySummary } from '@types'

/** The name a summary row is selected and queried by: its full path when present. */
export function budgetCategorySummaryKey(
  row: Pick<BudgetCategorySummary, 'full_path' | 'budget_category' | 'category_name'>,
): string {
  return row.full_path || row.budget_category || row.category_name || ''
}
