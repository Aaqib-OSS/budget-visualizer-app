import { convertToTree } from '@api/helpers/convertToTree'
import { extractBudgetCategoriesData } from '@api/helpers/extractBudgetCategoriesData'
import type { CategoryNode } from '@types'

/** Every category's full path from a `/budget-categories` payload, parents before their children. */
export function budgetCategoryPaths(raw: unknown): string[] {
  const data = extractBudgetCategoriesData(raw)
  if (!data || typeof data !== 'object') return []
  const out: string[] = []
  const walk = (nodes: CategoryNode[]) => {
    for (const n of nodes) {
      out.push(n.value)
      if (n.children) walk(n.children)
    }
  }
  walk(convertToTree(data))
  return out
}
