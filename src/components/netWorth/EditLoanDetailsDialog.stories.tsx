import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import { createSignal } from 'solid-js'
import { createNetWorthHandlers } from '@mocks/storybookNetWorthHandlers'
import type { Liability } from '@types'
import EditLoanDetailsDialog from './EditLoanDetailsDialog'

const handlers = createNetWorthHandlers({ points: [], accounts: [], liabilities: [] }, { mode: 'ok' })
const account = { id: 7, name: '1-01 DL Consolidated - Subsidized' }

const liability: Liability = {
  accountId: 7,
  accountName: account.name,
  kind: 'student',
  interestRatePercentage: 4,
  minimumPaymentAmount: null,
  nextPaymentAmount: null,
  nextPaymentDueDate: null,
  expectedPayoffDate: '2038-09-05',
  payoffAmount: null,
  loanTermMonths: null,
  maturityDate: null,
  originationPrincipalAmount: 23218.27,
  updatedAt: '2026-12-06T00:00:00Z',
}

const meta = {
  title: 'NetWorth/EditLoanDetailsDialog',
  component: EditLoanDetailsDialog,
  parameters: { layout: 'centered', msw: { handlers } },
} satisfies Meta<typeof EditLoanDetailsDialog>

export default meta
type Story = StoryObj

/** Pre-filled from saved details. */
export const Prefilled: Story = {
  render: () => {
    const [open, setOpen] = createSignal(true)
    return (
      <EditLoanDetailsDialog
        account={account}
        liability={liability}
        detailsReady
        open={open()}
        onOpenChange={setOpen}
      />
    )
  },
}

/** No details saved yet: every field blank. */
export const Empty: Story = {
  render: () => {
    const [open, setOpen] = createSignal(true)
    return (
      <EditLoanDetailsDialog
        account={account}
        liability={undefined}
        detailsReady
        open={open()}
        onOpenChange={setOpen}
      />
    )
  },
}
