import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import { delay, http, HttpResponse } from 'msw'
import { userEvent, within } from 'storybook/test'
import type { LinkedItem } from '@types'
import type { OpenPlaidLinkOptions } from '@utils/loadPlaidLink'
import LinkedBanksList from './LinkedBanksList'
import type { ItemWarning } from './netWorthPageUtils'

const linkedItems: LinkedItem[] = [
  { itemId: 'item-platypus', institutionId: 'ins_109508', institutionName: 'First Platypus Bank' },
  { itemId: 'item-tartan', institutionId: 'ins_109511', institutionName: 'Tartan Bank' },
]

const warnings: ItemWarning[] = [
  { itemId: 'item-tartan', text: 'Tartan Bank: login needed (since 2026-11-20)', loginRequired: true },
  {
    itemId: 'item-platypus',
    text: 'First Platypus Bank: sync failed (INSTITUTION_DOWN)',
    loginRequired: false,
  },
]

type RemoveMode = 'ok' | 'not-found'

/** Plaid endpoints under both `/api/v1` and `/api/gateway`, as the other Storybook handlers serve them. */
function plaidHandlers(remove: RemoveMode = 'ok', items: LinkedItem[] = linkedItems) {
  const paths = (suffix: string) => [`/api/v1${suffix}`, `/api/gateway${suffix}`]
  return [
    ...paths('/plaid/items').map((p) => http.get(p, () => HttpResponse.json({ items }))),
    ...paths('/plaid/items/:itemId/update-token').map((p) =>
      http.post(p, async () => {
        await delay(400)
        return HttpResponse.json({ linkToken: 'link-sandbox-update' })
      }),
    ),
    ...paths('/plaid/items/:itemId').map((p) =>
      http.delete(p, async () => {
        await delay(800)
        if (remove === 'not-found') return HttpResponse.json({ message: 'Item not found' }, { status: 404 })
        return new HttpResponse(null, { status: 204 })
      }),
    ),
  ]
}

/** Stands in for update-mode Plaid Link: "signs in" after a moment. */
const fakeLinkSuccess = (o: OpenPlaidLinkOptions) => {
  setTimeout(() => o.onSuccess('public-sandbox-story', 'ins_109511'), 600)
  return Promise.resolve()
}

const meta = {
  title: 'NetWorth/LinkedBanksList',
  component: LinkedBanksList,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof LinkedBanksList>

export default meta
type Story = StoryObj

/** Two linked banks; the login-needed one has a Reconnect on its warning too. */
export const Default: Story = {
  parameters: { msw: { handlers: plaidHandlers() } },
  render: () => <LinkedBanksList warnings={warnings} openLink={fakeLinkSuccess} />,
}

/** Reconnect succeeded: the row says the status updates after the next sync. */
export const Reconnected: Story = {
  parameters: { msw: { handlers: plaidHandlers() } },
  render: () => <LinkedBanksList warnings={warnings} openLink={fakeLinkSuccess} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByTestId('linked-bank-reconnect-item-tartan'))
  },
}

/** Remove confirmation. */
export const RemoveConfirm: Story = {
  parameters: { msw: { handlers: plaidHandlers() } },
  render: () => <LinkedBanksList openLink={fakeLinkSuccess} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByTestId('linked-bank-remove-item-platypus'))
  },
}

/** The server no longer has the Item: the 404 shows in the dialog. */
export const RemoveNotFound: Story = {
  parameters: { msw: { handlers: plaidHandlers('not-found') } },
  render: () => <LinkedBanksList openLink={fakeLinkSuccess} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByTestId('linked-bank-remove-item-platypus'))
    await userEvent.click(await within(document.body).findByTestId('remove-bank-confirm'))
  },
}

/** No banks linked yet. */
export const Empty: Story = {
  parameters: { msw: { handlers: plaidHandlers('ok', []) } },
  render: () => <LinkedBanksList openLink={fakeLinkSuccess} />,
}
