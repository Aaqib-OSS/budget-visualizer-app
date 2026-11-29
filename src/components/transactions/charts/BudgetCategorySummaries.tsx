import type { Accessor } from 'solid-js'
import { createEffect, Show } from 'solid-js'
import type { BudgetCategoryColorHelpers } from '@composables/budgetCategoryColors'
import useBudgetCategorySummary from '@api/hooks/budgetCategories/useBudgetCategorySummary'
import useHistoricalSummaryForBudgetCategory from '@api/hooks/budgetCategories/useHistoricalSummaryForBudgetCategory'
import LineChart from '@charts/LineChart'
import LineChartSkeleton from '@charts/LineChartSkeleton'
import type { Timeframe } from '@types'
import ApiErrorAlert from '@components/shared/ApiErrorAlert'
import { setSelectedBudgetCategory } from '@stores/transactionsStore'
import BudgetCategoryTreemap from './BudgetCategoryTreemap'
import type { JSX } from '@solidjs/web'
import { settledData } from '@api/helpers/settledData'
import { queryFlag } from '@api/helpers/queryFlag'
import { budgetCategorySummaryKey } from './budgetCategorySummaryKey'

export default function BudgetCategorySummaries(props: {
  timeFrame: Timeframe
  /** ISO date or app timeframe key (month/week string) */
  date: () => string
  /** Same object as transaction row category pills for matching treemap colors. */
  categoryColors: Accessor<BudgetCategoryColorHelpers>
  /** Category whose history is charted; owned by the card so its title dropdown can drive it. */
  selectedCategory: Accessor<string>
  onSelectCategory: (category: string) => void
  dataTestId?: string
}): JSX.Element | null {
  const summaryQuery = useBudgetCategorySummary(
    () => props.timeFrame,
    () => props.date(),
  )
  const selectedCategory = () => props.selectedCategory()
  const setSelectedCategory = (name: string) => props.onSelectCategory(name)

  const rows = () => settledData(summaryQuery) ?? []

  createEffect(
    () => {
      const top = rows().find((r) => r.parent_id === null && Math.abs(r.total_amount_debit) > 0)
      return { name: top ? budgetCategorySummaryKey(top) : '', selected: selectedCategory() }
    },
    ({ name, selected }) => {
      if (name && !selected) setSelectedCategory(name)
    },
  )

  const historicalQuery = useHistoricalSummaryForBudgetCategory(
    selectedCategory,
    () => props.timeFrame,
    () => props.date(),
  )

  const id = () => props.dataTestId ?? 'budget-category-summaries'

  const enabled = () => {
    const d = props.date()
    return !!d && d.trim() !== ''
  }

  return (
    <Show when={enabled()}>
      <div
        data-testid={id()}
        class="grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1.35fr)_minmax(140px,auto)] gap-3 lg:grid-cols-2 lg:grid-rows-1"
      >
        <ApiErrorAlert
          error={summaryQuery.isError && summaryQuery.error}
          title="Could not load category summary"
          dataTestId={`${id()}-summary-error`}
        />
        <div class="flex h-full min-h-0 min-w-0 flex-col">
          <BudgetCategoryTreemap
            data={rows()}
            categoryColors={props.categoryColors}
            isLoading={queryFlag(summaryQuery, 'isLoading')}
            timeFrame={props.timeFrame}
            date={props.date()}
            dataTestId={`${id()}-treemap`}
            onCellClick={(cat) => {
              const n = budgetCategorySummaryKey(cat)
              if (n) {
                setSelectedCategory(n)
                setSelectedBudgetCategory(n)
              }
            }}
          />
        </div>
        <div class="flex min-h-0 min-w-0 flex-col border-t border-border pt-2 lg:border-t-0 lg:border-l lg:pl-3 lg:pt-0">
          <p class="text-muted-foreground text-center mb-2 text-sm">Historical</p>
          <ApiErrorAlert
            error={historicalQuery.isError && historicalQuery.error}
            title="Could not load category history"
            dataTestId={`${id()}-historical-error`}
          />
          <Show
            when={(settledData(historicalQuery)?.length ?? 0) > 0}
            fallback={
              <Show
                when={
                  queryFlag(historicalQuery, 'isLoading') ||
                  (queryFlag(historicalQuery, 'isFetching') && !settledData(historicalQuery)?.length)
                }
              >
                <LineChartSkeleton class="pt-2" dataTestId={`${id()}-historical-skeleton`} />
              </Show>
            }
          >
            <div>
              <LineChart
                summaries={settledData(historicalQuery) ?? []}
                handleOnClickSelection={() => undefined}
                dataTestId={`${id()}-historical-line`}
                stackedDateLabels
              />
            </div>
          </Show>
        </div>
      </div>
    </Show>
  )
}
