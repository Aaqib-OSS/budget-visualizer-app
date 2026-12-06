import { createEffect, createMemo, For } from 'solid-js'
import type { JSX } from '@solidjs/web'

/**
 * Card title for "Spending by Category": a dropdown of every budget category.
 * Picking one charts that category's history next to the treemap.
 */
export default function BudgetCategoryTitleSelect(props: {
  /** Full category paths, in any order. */
  categories: readonly string[]
  value: string
  onChange: (category: string) => void
  dataTestId?: string
}): JSX.Element {
  let selectRef: HTMLSelectElement | undefined

  // The default comes from the period's spending, so it may be a category the
  // list doesn't carry (e.g. "Uncategorized"); keep it pickable.
  const options = createMemo(() => {
    const keys = new Set(props.categories.filter(Boolean))
    if (props.value) keys.add(props.value)
    return [...keys].sort((a, b) => a.localeCompare(b))
  })

  // A <select> doesn't re-apply `value` once async <option>s arrive.
  createEffect(
    () => {
      options()
      return props.value
    },
    (value) => {
      if (selectRef) selectRef.value = value
    },
  )

  return (
    <div class="relative inline-flex max-w-full items-center">
      <select
        ref={selectRef}
        aria-label="Budget category"
        data-testid={props.dataTestId ?? 'budget-category-title-select'}
        class="max-w-full cursor-pointer appearance-none truncate rounded-md bg-transparent py-0.5 pl-1 pr-6 font-semibold leading-none text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        value={props.value}
        disabled={options().length === 0}
        onChange={(e) => props.onChange(e.currentTarget.value)}
      >
        <option value="" disabled hidden>
          Spending by Category
        </option>
        <For each={options()}>{(key) => <option value={key}>{key}</option>}</For>
      </select>
      <svg
        class="pointer-events-none absolute right-1 size-4 text-muted-foreground"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  )
}
