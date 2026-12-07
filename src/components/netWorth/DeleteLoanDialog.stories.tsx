import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import { createSignal } from 'solid-js'
import { createNetWorthHandlers } from '@mocks/storybookNetWorthHandlers'
import DeleteLoanDialog from './DeleteLoanDialog'

const handlers = createNetWorthHandlers({ points: [], accounts: [], liabilities: [] }, { mode: 'ok' })

const meta = {
  title: 'NetWorth/DeleteLoanDialog',
  component: DeleteLoanDialog,
  parameters: { layout: 'centered', msw: { handlers } },
} satisfies Meta<typeof DeleteLoanDialog>

export default meta
type Story = StoryObj

/** Names the loan and warns that its history goes with it. */
export const Default: Story = {
  render: () => {
    const [open, setOpen] = createSignal(true)
    return (
      <DeleteLoanDialog
        account={{ id: 7, name: '1-01 DL Consolidated - Subsidized' }}
        open={open()}
        onOpenChange={setOpen}
      />
    )
  },
}
