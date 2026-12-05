import { describe, expect, it } from 'vitest'
import { budgetCategorySummaryKey } from '@components/transactions/charts/budgetCategorySummaryKey'

describe('budgetCategorySummaryKey', () => {
  it('prefers full_path, then budget_category, then category_name', () => {
    expect(budgetCategorySummaryKey({ full_path: 'A - B', budget_category: 'B', category_name: 'b' })).toBe(
      'A - B',
    )
    expect(budgetCategorySummaryKey({ full_path: '', budget_category: 'B', category_name: 'b' })).toBe('B')
    expect(budgetCategorySummaryKey({ full_path: '', budget_category: '', category_name: 'b' })).toBe('b')
    expect(budgetCategorySummaryKey({ full_path: '', budget_category: '', category_name: '' })).toBe('')
  })
})
