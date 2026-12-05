import { describe, expect, it } from 'vitest'
import { budgetCategoryPaths } from '@components/transactions/charts/budgetCategoryPaths'

describe('budgetCategoryPaths', () => {
  it('lists every full path, parents before children', () => {
    expect(
      budgetCategoryPaths([{ data: { Food: { Groceries: {}, Restaurants: { Takeout: {} } }, Housing: {} } }]),
    ).toEqual(['Food', 'Food - Groceries', 'Food - Restaurants', 'Food - Restaurants - Takeout', 'Housing'])
  })

  it('returns nothing for a missing payload', () => {
    expect(budgetCategoryPaths(undefined)).toEqual([])
    expect(budgetCategoryPaths([])).toEqual([])
  })
})
