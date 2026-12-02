import MemoryRouterShell from '@mocks/MemoryRouterShell'
import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import { createMemo } from 'solid-js'
import TimeframeSummaryTable, { type TimeframeSummaryRow } from './TimeframeSummaryTable'
import type { JSX } from '@solidjs/web'

function WithRouter(props: { children: JSX.Element }) {
  return <MemoryRouterShell>{props.children}</MemoryRouterShell>
}

const sampleRows: TimeframeSummaryRow[] = [
  { memo: '42', budget_category: 'Food - Groceries', amount: 12.5, count: 3 },
  { memo: 'Plain text memo', budget_category: null, amount: 3, count: 1 },
  { memo: '7', budget_category: 'Transport', amount: 99, count: 5 },
  { memo: 'Amazon', budget_category: 'Shopping', amount: 245.99, count: 8 },
  { memo: 'Spotify', budget_category: 'Entertainment - Subscriptions', amount: 14.99, count: 1 },
  { memo: 'Rent', budget_category: 'Housing', amount: 1800, count: 1 },
  { memo: 'Electric', budget_category: 'Utilities', amount: 89.5, count: 1 },
  { memo: 'Gas Station', budget_category: 'Transport - Fuel', amount: 55.0, count: 2 },
  { memo: 'Costco', budget_category: 'Food - Groceries', amount: 312.47, count: 4 },
  { memo: 'Netflix', budget_category: 'Entertainment - Subscriptions', amount: 22.99, count: 1 },
]

const meta = {
  title: 'Transactions/TimeframeSummaryTable',
  component: TimeframeSummaryTable,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof TimeframeSummaryTable>

export default meta
type Story = StoryObj // render-only stories build the component directly (no args)

export const MonthWithData: Story = {
  render: () => {
    const rows = createMemo(() => sampleRows)
    return (
      <WithRouter>
        <TimeframeSummaryTable
          dataTestId="story-month-summary"
          titleVerb="Month"
          selectedPeriod={() => '01-2025'}
          amountHeader="Total debit"
          loadingMessage="Loading month summary…"
          memoLinkTestId="story-month-summary-memo-link"
          rows={rows}
          isError={() => false}
          error={() => undefined}
          isLoading={() => false}
          isFetching={() => false}
          showTable={() => true}
        />
      </WithRouter>
    )
  },
}

export const WeekWithData: Story = {
  render: () => {
    const rows = createMemo(() => sampleRows.slice(0, 2))
    return (
      <WithRouter>
        <TimeframeSummaryTable
          dataTestId="story-week-summary"
          titleVerb="Week"
          selectedPeriod={() => '03-2025'}
          amountHeader="Weekly debit"
          loadingMessage="Loading week summary…"
          memoLinkTestId="story-week-summary-memo-link"
          rows={rows}
          isError={() => false}
          error={() => undefined}
          isLoading={() => false}
          isFetching={() => false}
          showTable={() => true}
        />
      </WithRouter>
    )
  },
}

export const Empty: Story = {
  render: () => {
    const rows = createMemo((): TimeframeSummaryRow[] => [])
    return (
      <WithRouter>
        <TimeframeSummaryTable
          dataTestId="story-summary-empty"
          titleVerb="Month"
          selectedPeriod={() => '12-2024'}
          amountHeader="Total debit"
          loadingMessage="Loading…"
          memoLinkTestId="story-empty-memo-link"
          rows={rows}
          isError={() => false}
          error={() => undefined}
          isLoading={() => false}
          isFetching={() => false}
          showTable={() => true}
        />
      </WithRouter>
    )
  },
}

export const Loading: Story = {
  render: () => {
    const rows = createMemo((): TimeframeSummaryRow[] => [])
    return (
      <WithRouter>
        <TimeframeSummaryTable
          dataTestId="story-summary-loading"
          titleVerb="Month"
          selectedPeriod={() => '01-2025'}
          amountHeader="Total debit"
          loadingMessage="Loading month summary…"
          memoLinkTestId="story-loading-memo-link"
          rows={rows}
          isError={() => false}
          error={() => undefined}
          isLoading={() => true}
          isFetching={() => false}
          showTable={() => false}
        />
      </WithRouter>
    )
  },
}

export const ErrorState: Story = {
  render: () => {
    const err = new Error('Network failed')
    const rows = createMemo((): TimeframeSummaryRow[] => [])
    return (
      <WithRouter>
        <TimeframeSummaryTable
          dataTestId="story-summary-error"
          titleVerb="Month"
          selectedPeriod={() => '01-2025'}
          amountHeader="Total debit"
          loadingMessage="Loading…"
          memoLinkTestId="story-error-memo-link"
          rows={rows}
          isError={() => true}
          error={() => err}
          isLoading={() => false}
          isFetching={() => false}
          showTable={() => false}
        />
      </WithRouter>
    )
  },
}

export const NoSelectedPeriod: Story = {
  render: () => {
    const rows = createMemo(() => sampleRows)
    return (
      <WithRouter>
        <div class="text-muted-foreground text-sm">
          <p class="mb-2">Nothing below when `selectedPeriod` is empty:</p>
          <TimeframeSummaryTable
            dataTestId="story-summary-no-period"
            titleVerb="Month"
            selectedPeriod={() => undefined}
            amountHeader="Total debit"
            loadingMessage="Loading…"
            memoLinkTestId="story-no-period-memo-link"
            rows={rows}
            isError={() => false}
            error={() => undefined}
            isLoading={() => false}
            isFetching={() => false}
            showTable={() => true}
          />
        </div>
      </WithRouter>
    )
  },
}
