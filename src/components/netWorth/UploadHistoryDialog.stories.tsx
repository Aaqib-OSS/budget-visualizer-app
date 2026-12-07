import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import { createSignal } from 'solid-js'
import { createNetWorthHandlers } from '@mocks/storybookNetWorthHandlers'
import UploadHistoryDialog from './UploadHistoryDialog'

const handlers = createNetWorthHandlers({ points: [], accounts: [], liabilities: [] }, { mode: 'ok' })

const meta = {
  title: 'NetWorth/UploadHistoryDialog',
  component: UploadHistoryDialog,
  parameters: { layout: 'centered', msw: { handlers } },
} satisfies Meta<typeof UploadHistoryDialog>

export default meta
type Story = StoryObj

/** Choose an Aidvantage history CSV to see the preview; Upload appears once it parses. */
export const Default: Story = {
  render: () => {
    const [open, setOpen] = createSignal(true)
    return (
      <UploadHistoryDialog
        account={{ id: 7, name: '1-01 DL Consolidated - Subsidized' }}
        open={open()}
        onOpenChange={setOpen}
      />
    )
  },
}
