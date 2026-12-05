import { cleanup, render, screen } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FinancialAccount, Liability, NetWorthPoint } from '@types'

const mocks = vi.hoisted(() => ({
  fetchNetWorth: vi.fn(),
  fetchFinancialAccounts: vi.fn(),
  fetchLiabilities: vi.fn(),
}))
vi.mock('@api/netWorth/fetchNetWorth', () => ({ fetchNetWorth: mocks.fetchNetWorth }))
vi.mock('@api/netWorth/fetchFinancialAccounts', () => ({
  fetchFinancialAccounts: mocks.fetchFinancialAccounts,
}))
vi.mock('@api/netWorth/fetchLiabilities', () => ({ fetchLiabilities: mocks.fetchLiabilities }))

// jsdom has no ResizeObserver; the chart's size hook needs one. It never fires, so no svg is drawn.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

const { default: NetWorthPage } = await import('@components/netWorth/NetWorthPage')

const point = (date: string, netWorth: number): NetWorthPoint => ({
  date,
  assets: netWorth + 500,
  liabilities: 500,
  netWorth,
  staleAccountIds: [],
  newAccountIds: [],
})

const acct = (id: number, over: Partial<FinancialAccount> = {}): FinancialAccount => ({
  id,
  name: `Account ${id}`,
  officialName: null,
  mask: '0000',
  type: 'depository',
  subtype: null,
  isoCurrencyCode: 'USD',
  isActive: true,
  closedOn: null,
  latestBalance: 100,
  latestBalanceDate: '2026-12-01',
  institutionName: 'Bank',
  itemStatus: 'ok',
  itemError: null,
  lastSyncedAt: null,
  countsTowardNetWorth: true,
  ...over,
})

function renderPage() {
  return render(() => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NetWorthPage />
    </QueryClientProvider>
  ))
}

describe('NetWorthPage', () => {
  beforeEach(() => {
    mocks.fetchLiabilities.mockResolvedValue([] as Liability[])
  })
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('shows one login-needed row per errored Item with the institution name', async () => {
    mocks.fetchNetWorth.mockResolvedValue([point('2026-11-01', 1000), point('2026-12-01', 1500)])
    mocks.fetchFinancialAccounts.mockResolvedValue([
      acct(1, {
        institutionName: 'First Bank',
        itemStatus: 'error',
        itemError: { code: 'ITEM_LOGIN_REQUIRED', message: 'login' },
        lastSyncedAt: '2026-11-20T12:00:00Z',
      }),
      acct(2, {
        institutionName: 'First Bank',
        itemStatus: 'error',
        itemError: { code: 'ITEM_LOGIN_REQUIRED', message: 'login' },
        lastSyncedAt: '2026-11-20T12:00:00Z',
      }),
    ])
    renderPage()
    const warnings = await screen.findAllByText(/First Bank: login needed \(since 2026-11-20\)/)
    expect(warnings).toHaveLength(1)
  })

  it('shows the empty state and no chart when there are no accounts', async () => {
    mocks.fetchNetWorth.mockResolvedValue([])
    mocks.fetchFinancialAccounts.mockResolvedValue([])
    const { container } = renderPage()
    expect(await screen.findByText(/No linked accounts yet/)).toBeInTheDocument()
    expect(screen.getByText(/bun run plaid:link/)).toBeInTheDocument()
    expect(container.querySelector('svg')).toBeNull()
  })

  it('shows a dash for a null balance, the 30-day change, and a Not counted list', async () => {
    mocks.fetchNetWorth.mockResolvedValue([point('2026-11-01', 1000), point('2026-12-01', 1500)])
    mocks.fetchFinancialAccounts.mockResolvedValue([
      acct(1, { name: 'New Checking', latestBalance: null }),
      acct(2, { name: 'Euro Account', isoCurrencyCode: 'EUR', countsTowardNetWorth: false }),
      acct(3, { name: 'Visa', type: 'credit', latestBalance: 250 }),
    ])
    mocks.fetchLiabilities.mockResolvedValue([
      { accountId: 3, accountName: 'Visa', kind: 'credit', interestRatePercentage: 19.9 } as Liability,
    ])
    renderPage()
    expect(await screen.findByText('New Checking')).toBeInTheDocument()
    expect(screen.getByTestId('net-worth-account-1')).toHaveTextContent('—')
    expect(screen.getByTestId('net-worth-account-1')).not.toHaveTextContent('$0')
    expect(screen.getByTestId('net-worth-account-3')).toHaveTextContent('19.9%')
    expect(screen.getByTestId('net-worth-not-counted')).toHaveTextContent('Euro Account')
    expect(screen.getByTestId('net-worth-total')).toHaveTextContent('$1,500.00')
    expect(screen.getByTestId('net-worth-chart-svg')).toBeInTheDocument()
    expect(screen.getByTestId('net-worth-change')).toHaveTextContent('▲ $500.00 since 30 days ago')
  })

  it('shows the empty state and no chart for accounts [] even when points exist', async () => {
    mocks.fetchNetWorth.mockResolvedValue([point('2026-11-01', 0), point('2026-12-01', 0)])
    mocks.fetchFinancialAccounts.mockResolvedValue([])
    const { container } = renderPage()
    expect(await screen.findByText(/No linked accounts yet/)).toBeInTheDocument()
    expect(container.querySelector('svg')).toBeNull()
  })

  it('keeps the sign on an overdrawn asset and marks a debt overpayment as a credit', async () => {
    mocks.fetchNetWorth.mockResolvedValue([point('2026-11-01', 1000), point('2026-12-01', 1500)])
    mocks.fetchFinancialAccounts.mockResolvedValue([
      acct(1, { name: 'Overdrawn', latestBalance: -50 }),
      acct(2, { name: 'Overpaid Card', type: 'credit', latestBalance: -20 }),
      acct(3, { name: 'Owed Card', type: 'credit', latestBalance: 75 }),
    ])
    renderPage()
    await screen.findByText('Overdrawn')
    expect(screen.getByTestId('net-worth-account-1')).toHaveTextContent('-$50.00')
    expect(screen.getByTestId('net-worth-account-2')).toHaveTextContent('$20.00 credit')
    expect(screen.getByTestId('net-worth-account-2')).not.toHaveTextContent('-$20.00')
    expect(screen.getByTestId('net-worth-account-3')).toHaveTextContent('$75.00')
    expect(screen.getByTestId('net-worth-account-3')).not.toHaveTextContent('credit')
  })
})
