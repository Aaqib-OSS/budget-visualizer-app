import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import { createSignal } from 'solid-js'
import { createNetWorthHandlers } from '@mocks/storybookNetWorthHandlers'
import AddLoanDialog from './AddLoanDialog'

const handlers = createNetWorthHandlers({ points: [], accounts: [], liabilities: [] }, { mode: 'ok' })

const meta = {
  title: 'NetWorth/AddLoanDialog',
  component: AddLoanDialog,
  parameters: { layout: 'centered', msw: { handlers } },
} satisfies Meta<typeof AddLoanDialog>

export default meta
type Story = StoryObj

/** Servicer pre-filled with Aidvantage; Add enables once the loan has a name. */
export const Default: Story = {
  render: () => {
    const [open, setOpen] = createSignal(true)
    return <AddLoanDialog open={open()} onOpenChange={setOpen} onCreated={() => {}} />
  },
}
