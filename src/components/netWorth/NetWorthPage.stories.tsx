import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import { http, HttpResponse } from 'msw'
import { createNetWorthHandlers } from '@mocks/storybookNetWorthHandlers'
import type { FinancialAccount, Liability, LinkedItem, NetWorthPoint } from '@types'
import NetWorthPage from './NetWorthPage'
import { netWorthRange } from './netWorthPageUtils'

const DAY_MS = 86_400_000

/** 150 days ending today (New York), so the page's "last 365 days" request and the 30-day change both apply. */
function generatePoints(days: number): NetWorthPoint[] {
  const end = Date.parse(`${netWorthRange().to}T00:00:00Z`)
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(end - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10)
    const assets = Math.round(18000 + i * 45 + Math.sin(i / 7) * 600)
    const liabilities = Math.round(9000 - i * 8 + Math.cos(i / 9) * 300)
    return {
      date,
      assets,
      liabilities,
      netWorth: assets - liabilities,
      staleAccountIds: i >= 40 && i <= 46 ? [2] : [],
      newAccountIds: i === 60 ? [3] : [],
    }
  })
}

const account = (id: number, over: Partial<FinancialAccount>): FinancialAccount => ({
  id,
  itemId: `item-${id}`,
  source: 'plaid',
  name: `Account ${id}`,
  officialName: null,
  mask: '0000',
  type: 'depository',
  subtype: null,
  isoCurrencyCode: 'USD',
  isActive: true,
  closedOn: null,
  latestBalance: 0,
  latestBalanceDate: null,
  institutionName: 'First Platypus Bank',
  itemStatus: 'ok',
  itemError: null,
  lastSyncedAt: new Date(Date.now() - DAY_MS).toISOString(),
  countsTowardNetWorth: true,
  ...over,
})

const accounts: FinancialAccount[] = [
  account(1, { name: 'Plaid Checking', mask: '0000', latestBalance: 4200.5 }),
  account(2, {
    name: 'Plaid Savings',
    mask: '1111',
    latestBalance: 12800,
    institutionName: 'Tartan Bank',
    itemStatus: 'error',
    itemError: { code: 'ITEM_LOGIN_REQUIRED', message: 'the login details of this item have changed' },
    // The last good snapshot is 18 days old; lastSyncedAt stays recent because the fetcher
    // writes an error file for the broken Item every day.
    latestBalanceDate: new Date(Date.now() - 18 * DAY_MS).toISOString().slice(0, 10),
    lastSyncedAt: new Date(Date.now() - DAY_MS).toISOString(),
  }),
  account(3, { name: 'Brokerage', mask: '2222', type: 'investment', latestBalance: 3100 }),
  // New account: no balance snapshot yet.
  account(4, { name: 'New Checking', mask: '3333', latestBalance: null }),
  account(5, { name: 'Plaid Credit Card', mask: '4444', type: 'credit', latestBalance: 410.25 }),
  account(6, { name: 'Student Loan', mask: '5555', type: 'loan', latestBalance: 6200 }),
  account(7, {
    name: 'Euro Savings',
    mask: '6666',
    isoCurrencyCode: 'EUR',
    countsTowardNetWorth: false,
    latestBalance: 900,
  }),
  account(8, { name: 'Closed Account', isActive: false, closedOn: '2026-10-01', latestBalance: 0 }),
]

const liabilities: Liability[] = [
  {
    accountId: 5,
    accountName: 'Plaid Credit Card',
    kind: 'credit',
    interestRatePercentage: 19.9,
    minimumPaymentAmount: 25,
    nextPaymentAmount: 25,
    nextPaymentDueDate: null,
    expectedPayoffDate: null,
    payoffAmount: null,
    loanTermMonths: null,
    maturityDate: null,
    originationPrincipalAmount: null,
    updatedAt: new Date().toISOString(),
  },
  {
    accountId: 6,
    accountName: 'Student Loan',
    kind: 'student',
    interestRatePercentage: 5.25,
    minimumPaymentAmount: 120,
    nextPaymentAmount: 120,
    nextPaymentDueDate: null,
    expectedPayoffDate: null,
    payoffAmount: null,
    loanTermMonths: null,
    maturityDate: null,
    originationPrincipalAmount: null,
    updatedAt: new Date().toISOString(),
  },
]

/** Two Aidvantage federal loans added by hand (no Plaid item), with rate and payoff date saved. */
const manualLoan = (id: number, name: string, latestBalance: number): FinancialAccount =>
  account(id, {
    itemId: null,
    source: 'manual',
    name,
    mask: null,
    type: 'loan',
    subtype: 'student',
    institutionName: 'Aidvantage',
    latestBalance,
    latestBalanceDate: '2026-11-05',
  })

const manualLoanDetails = (accountId: number, accountName: string, rate: number): Liability => ({
  accountId,
  accountName,
  kind: 'student',
  interestRatePercentage: rate,
  minimumPaymentAmount: null,
  nextPaymentAmount: null,
  nextPaymentDueDate: null,
  expectedPayoffDate: '2038-09-05',
  payoffAmount: null,
  loanTermMonths: null,
  maturityDate: null,
  originationPrincipalAmount: null,
  updatedAt: new Date().toISOString(),
})

const manualLoans = [
  manualLoan(20, '1-01 DL Consolidated - Subsidized', 15077.05),
  manualLoan(21, '1-02 DL Consolidated - Unsubsidized', 6848.53),
]
const manualLoanLiabilities = [
  manualLoanDetails(20, '1-01 DL Consolidated - Subsidized', 4),
  manualLoanDetails(21, '1-02 DL Consolidated - Unsubsidized', 4.75),
]

const linkedItems: LinkedItem[] = [
  { itemId: 'item-1', institutionId: 'ins_109508', institutionName: 'First Platypus Bank' },
  { itemId: 'item-2', institutionId: 'ins_109511', institutionName: 'Tartan Bank' },
]

/** `GET /plaid/items` for the admin's linked-banks list, under both API prefixes. */
const plaidItemsHandlers = (items: LinkedItem[]) =>
  ['/api/v1/plaid/items', '/api/gateway/plaid/items'].map((p) =>
    http.get(p, () => HttpResponse.json({ items })),
  )

/** `GET /plaid/items` answering 403, as a stack without the /plaid routes does. */
const plaidItemsUnavailableHandlers = () =>
  ['/api/v1/plaid/items', '/api/gateway/plaid/items'].map((p) =>
    http.get(p, () => HttpResponse.json({ message: 'Forbidden' }, { status: 403 })),
  )

const handlers = (
  data: { points: NetWorthPoint[]; accounts: FinancialAccount[]; liabilities: Liability[] },
  mode: 'ok' | 'loading' | 'error',
  items: LinkedItem[] | 'unavailable' = [],
) => ({
  msw: {
    handlers: [
      ...createNetWorthHandlers(data, { mode }),
      ...(items === 'unavailable' ? plaidItemsUnavailableHandlers() : plaidItemsHandlers(items)),
    ],
  },
})

const meta = {
  title: 'NetWorth/NetWorthPage',
  component: NetWorthPage,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  // Pinned, so a story never depends on who is signed in to Storybook.
  args: { isAdmin: false },
} satisfies Meta<typeof NetWorthPage>

export default meta
type Story = StoryObj<typeof meta>

/** 150 days of history; an Item needing login, a null balance, a EUR account under "Not counted". */
export const Populated: Story = {
  parameters: handlers({ points: generatePoints(150), accounts, liabilities }, 'ok'),
}

/** As an admin: Link account, and the linked banks with Reconnect and Remove (the warning moves there). */
export const PopulatedAdmin: Story = {
  args: { isAdmin: true },
  parameters: handlers({ points: generatePoints(150), accounts, liabilities }, 'ok', linkedItems),
}

/** As an admin on a stack without the linking API: a note instead of Link, Reconnect and Remove. */
export const AdminLinkingUnavailable: Story = {
  args: { isAdmin: true },
  parameters: handlers({ points: generatePoints(150), accounts, liabilities }, 'ok', 'unavailable'),
}

/** Nothing linked: the empty-state hint and no chart. */
export const Empty: Story = {
  parameters: handlers({ points: [], accounts: [], liabilities: [] }, 'ok'),
}

/** Nothing linked, as an admin: points at Link account, plus its button. */
export const EmptyAdmin: Story = {
  args: { isAdmin: true },
  parameters: handlers({ points: [], accounts: [], liabilities: [] }, 'ok'),
}

/** The requests never resolve. */
export const Loading: Story = {
  parameters: handlers({ points: [], accounts: [], liabilities: [] }, 'loading'),
}

/** The requests fail with a 500. */
export const ErrorState: Story = {
  parameters: handlers({ points: [], accounts: [], liabilities: [] }, 'error'),
}

/** Two manual Aidvantage loans in Debts, each with rate, payoff month and a ⋯ menu. */
export const ManualLoans: Story = {
  parameters: handlers(
    {
      points: generatePoints(150),
      accounts: [...accounts, ...manualLoans],
      liabilities: [...liabilities, ...manualLoanLiabilities],
    },
    'ok',
  ),
}
