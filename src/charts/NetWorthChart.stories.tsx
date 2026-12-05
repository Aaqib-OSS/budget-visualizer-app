import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import type { NetWorthPoint } from '@types'
import NetWorthChart from './NetWorthChart'

/** Deterministic 120 days: a stale stretch, two new-account days, and a negative-net-worth stretch. */
// Day index → accounts first seen that day.
const NEW_ACCOUNTS_BY_DAY = new Map<number, number[]>([
  [35, [3]],
  [80, [4, 5]],
])

function generatePoints(days: number): NetWorthPoint[] {
  const base = Date.UTC(2026, 0, 1)
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(base + i * 86_400_000).toISOString().slice(0, 10)
    const assets = Math.round(9000 + i * 60 + Math.sin(i / 6) * 800)
    // Liabilities peak mid-range so net worth dips below zero around days 40-70.
    const liabilities = Math.round(12000 - Math.abs(i - 55) * 20 + Math.cos(i / 9) * 400 - 1000)
    return {
      date,
      assets,
      liabilities,
      netWorth: assets - liabilities,
      staleAccountIds: (i >= 20 && i <= 27) || i === 90 ? [2] : [],
      newAccountIds: NEW_ACCOUNTS_BY_DAY.get(i) ?? [],
    }
  })
}

const points = generatePoints(120)

const meta = {
  title: 'Charts/NetWorthChart',
  component: NetWorthChart,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div style={{ width: '700px' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NetWorthChart>

export default meta
type Story = StoryObj<typeof meta>

export const OneHundredTwentyDays: Story = {
  args: { points, dataTestId: 'story-net-worth-chart' },
}

export const Empty: Story = {
  args: { points: [], dataTestId: 'story-net-worth-chart-empty' },
}
