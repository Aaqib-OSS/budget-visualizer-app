import { fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal, flush } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import BudgetCategoryTitleSelect from '@components/transactions/charts/BudgetCategoryTitleSelect'
import type { BudgetCategorySummary } from '@types'

const row = (full_path: string, parent_id: number | null = null): BudgetCategorySummary =>
  ({
    category_id: full_path.length,
    category_name: full_path.split(' - ').at(-1) ?? full_path,
    full_path,
    budget_category: full_path,
    parent_id,
    total_amount_debit: 10,
  }) as BudgetCategorySummary

const tid = 'budget-category-title-select'
const optionValues = () =>
  [...screen.getByTestId<HTMLSelectElement>(tid).querySelectorAll('option')]
    .map((o) => o.value)
    .filter(Boolean)

describe('BudgetCategoryTitleSelect', () => {
  it('lists every category once, sorted by full path', () => {
    render(() => (
      <BudgetCategoryTitleSelect
        rows={[row('Food - Groceries', 1), row('Housing'), row('Food'), row('Food')]}
        value=""
        onChange={() => undefined}
      />
    ))
    expect(optionValues()).toEqual(['Food', 'Food - Groceries', 'Housing'])
  })

  it('reports the picked category', () => {
    const onChange = vi.fn()
    render(() => (
      <BudgetCategoryTitleSelect rows={[row('Food'), row('Housing')]} value="Food" onChange={onChange} />
    ))
    const select = screen.getByTestId<HTMLSelectElement>(tid)
    select.value = 'Housing'
    fireEvent.change(select)
    expect(onChange).toHaveBeenCalledWith('Housing')
  })

  it('re-applies the selected value once options load', () => {
    const [rows, setRows] = createSignal<BudgetCategorySummary[]>([])
    render(() => <BudgetCategoryTitleSelect rows={rows()} value="Housing" onChange={() => undefined} />)
    const select = screen.getByTestId<HTMLSelectElement>(tid)
    expect(select.disabled).toBe(true)
    setRows([row('Food'), row('Housing')])
    flush()
    expect(select.disabled).toBe(false)
    expect(select.value).toBe('Housing')
  })
})
