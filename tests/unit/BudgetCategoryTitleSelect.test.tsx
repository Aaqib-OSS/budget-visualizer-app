import { fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal, flush } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import BudgetCategoryTitleSelect from '@components/transactions/charts/BudgetCategoryTitleSelect'

const tid = 'budget-category-title-select'
const optionValues = () =>
  [...screen.getByTestId<HTMLSelectElement>(tid).querySelectorAll('option')]
    .map((o) => o.value)
    .filter(Boolean)

describe('BudgetCategoryTitleSelect', () => {
  it('lists every category once, sorted by full path', () => {
    render(() => (
      <BudgetCategoryTitleSelect
        categories={['Housing', 'Food - Groceries', 'Food', 'Food', '']}
        value=""
        onChange={() => undefined}
      />
    ))
    expect(optionValues()).toEqual(['Food', 'Food - Groceries', 'Housing'])
  })

  it('keeps the selected value pickable when the list lacks it', () => {
    render(() => (
      <BudgetCategoryTitleSelect categories={['Food']} value="Uncategorized" onChange={() => undefined} />
    ))
    expect(optionValues()).toEqual(['Food', 'Uncategorized'])
    expect(screen.getByTestId<HTMLSelectElement>(tid).value).toBe('Uncategorized')
  })

  it('reports the picked category', () => {
    const onChange = vi.fn()
    render(() => (
      <BudgetCategoryTitleSelect categories={['Food', 'Housing']} value="Food" onChange={onChange} />
    ))
    const select = screen.getByTestId<HTMLSelectElement>(tid)
    select.value = 'Housing'
    fireEvent.change(select)
    expect(onChange).toHaveBeenCalledWith('Housing')
  })

  it('re-applies the selected value once options load', () => {
    const [categories, setCategories] = createSignal<string[]>([])
    render(() => <BudgetCategoryTitleSelect categories={categories()} value="" onChange={() => undefined} />)
    const select = screen.getByTestId<HTMLSelectElement>(tid)
    expect(select.disabled).toBe(true)
    setCategories(['Food', 'Housing'])
    flush()
    expect(select.disabled).toBe(false)
    expect(select.value).toBe('')
  })
})
