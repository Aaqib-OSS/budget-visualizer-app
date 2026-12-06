import type { Meta, StoryObj } from 'storybook-solidjs-vite'
import { createSignal } from 'solid-js'
import { delay, http, HttpResponse } from 'msw'
import { userEvent, within } from 'storybook/test'
import type { ExchangeResult, FinancialAccount, LinkedItem } from '@types'
import type { OpenPlaidLinkOptions } from '@utils/loadPlaidLink'
import LinkAccountDialog from './LinkAccountDialog'

const linkedItems: LinkedItem[] = [
  { itemId: 'item-old', institutionId: 'ins_109508', institutionName: 'First Platypus Bank' },
  { itemId: 'item-tartan', institutionId: 'ins_109511', institutionName: 'Tartan Bank' },
]

const newAccount = { id: 99, itemId: 'item-new', institutionName: null } as FinancialAccount

type ExchangeMode = { kind: 'ok'; result: ExchangeResult } | { kind: 'duplicate' } | { kind: 'expired' }

/** Plaid endpoints under both `/api/v1` and `/api/gateway`, as the other Storybook handlers serve them. */
function plaidHandlers(exchange: ExchangeMode, accounts: FinancialAccount[] = []) {
  const paths = (suffix: string) => [`/api/v1${suffix}`, `/api/gateway${suffix}`]
  return [
    ...paths('/plaid/items').map((p) => http.get(p, () => HttpResponse.json({ items: linkedItems }))),
    ...paths('/plaid/link-token').map((p) =>
      http.post(p, async () => {
        await delay(400)
        return HttpResponse.json({ linkToken: 'link-sandbox-story' })
      }),
    ),
    ...paths('/plaid/items/discard').map((p) => http.post(p, () => new HttpResponse(null, { status: 204 }))),
    ...paths('/plaid/items').map((p) =>
      http.post(p, async ({ request }) => {
        await delay(400)
        const body = (await request.json()) as { allowDuplicate?: boolean }
        if (exchange.kind === 'duplicate' && !body.allowDuplicate) {
          return HttpResponse.json(
            {
              message: 'Institution already linked',
              existing: { itemId: 'item-old', institutionName: 'First Platypus Bank' },
            },
            { status: 409 },
          )
        }
        if (exchange.kind === 'expired') {
          return HttpResponse.json(
            { message: 'Plaid sign-in expired. Start linking again.' },
            { status: 502 },
          )
        }
        const result: ExchangeResult =
          exchange.kind === 'ok'
            ? exchange.result
            : { itemId: 'item-new', institutionName: 'First Platypus Bank', synced: true }
        return HttpResponse.json(result)
      }),
    ),
    ...paths('/financial-accounts').map((p) => http.get(p, () => HttpResponse.json(accounts))),
  ]
}

/** Stands in for Plaid Link: "signs in" after a moment and hands back a sandbox public token. */
const fakeLinkSuccess = (o: OpenPlaidLinkOptions) => {
  setTimeout(() => o.onSuccess('public-sandbox-story', 'ins_109508'), 300)
  return Promise.resolve()
}

/** Stands in for Plaid Link: the user closes it without finishing. */
const fakeLinkExit = (o: OpenPlaidLinkOptions) => {
  setTimeout(() => o.onExit(), 800)
  return Promise.resolve()
}

/**
 * Stands in for Plaid Link and stays up until a button is pressed: a plain element on <body>,
 * as Plaid's iframe is, so it shows the dialog's modal layer is out of the way.
 */
const fakeLinkManual = (o: OpenPlaidLinkOptions) => {
  const frame = document.createElement('div')
  frame.setAttribute('data-testid', 'fake-plaid-link')
  frame.className =
    'fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-black/70 text-white text-sm'
  frame.textContent = 'Plaid Link (stand-in)'
  const button = (label: string, onClick: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'rounded-md border border-white/40 px-3 py-1.5'
    b.textContent = label
    b.addEventListener('click', () => {
      frame.remove()
      onClick()
    })
    frame.appendChild(b)
  }
  button('Finish sign-in', () => o.onSuccess('public-sandbox-story', 'ins_109508'))
  button('Exit', () => o.onExit())
  document.body.appendChild(frame)
  return Promise.resolve()
}

function Harness(props: {
  openLink: (o: OpenPlaidLinkOptions) => Promise<void>
  importPolling?: { intervalMs?: number; capMs?: number }
}) {
  const [open, setOpen] = createSignal(true)
  return (
    <div>
      <button
        type="button"
        class="rounded-md border border-border bg-secondary px-3 py-1.5 text-sm"
        onClick={() => setOpen(true)}
      >
        Link account
      </button>
      <LinkAccountDialog
        open={open()}
        onOpenChange={setOpen}
        openLink={props.openLink}
        importPolling={props.importPolling}
      />
    </div>
  )
}

/** Pick Investments and press Continue; the fake Link then succeeds. */
async function pickAndContinue() {
  const body = within(document.body)
  await userEvent.click(await body.findByLabelText('Investments — 401(k), IRA, brokerage'))
  await userEvent.click(body.getByRole('button', { name: 'Continue' }))
}

const meta = {
  title: 'NetWorth/LinkAccountDialog',
  component: LinkAccountDialog,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof LinkAccountDialog>

export default meta
type Story = StoryObj

/** No product picked yet, so Continue is disabled. Closing the fake Link returns here. */
export const Pick: Story = {
  parameters: { msw: { handlers: plaidHandlers({ kind: 'duplicate' }) } },
  render: () => <Harness openLink={fakeLinkExit} />,
}

/** The bank is already linked: confirm before a second subscription, or Cancel to discard. */
export const Duplicate: Story = {
  parameters: { msw: { handlers: plaidHandlers({ kind: 'duplicate' }) } },
  render: () => <Harness openLink={fakeLinkSuccess} />,
  play: pickAndContinue,
}

/** The public token expired (the warning sat open over 30 minutes): the server's 502 and Start again. */
export const ExpiredToken: Story = {
  parameters: { msw: { handlers: plaidHandlers({ kind: 'expired' }) } },
  render: () => <Harness openLink={fakeLinkSuccess} />,
  play: pickAndContinue,
}

/** Plaid Link is open: the dialog is hidden so the (stand-in) Link frame takes clicks and focus. */
export const Linking: Story = {
  parameters: { msw: { handlers: plaidHandlers({ kind: 'duplicate' }) } },
  render: () => <Harness openLink={fakeLinkManual} />,
  play: pickAndContinue,
}

/** Linked and synced, but no account of the new Item appeared before the cap (3s here). */
export const TimedOut: Story = {
  parameters: {
    msw: {
      handlers: plaidHandlers({
        kind: 'ok',
        result: { itemId: 'item-new', institutionName: 'First Platypus Bank', synced: true },
      }),
    },
  },
  render: () => <Harness openLink={fakeLinkSuccess} importPolling={{ intervalMs: 1000, capMs: 3000 }} />,
  play: pickAndContinue,
}

/** Linked and synced; the new Item's accounts have not appeared yet (times out after 60s). */
export const Importing: Story = {
  parameters: {
    msw: {
      handlers: plaidHandlers({
        kind: 'ok',
        result: { itemId: 'item-new', institutionName: 'First Platypus Bank', synced: true },
      }),
    },
  },
  render: () => <Harness openLink={fakeLinkSuccess} />,
  play: pickAndContinue,
}

/** An account with the new `itemId` is already listed, so importing resolves on the first poll. */
export const Imported: Story = {
  parameters: {
    msw: {
      handlers: plaidHandlers(
        { kind: 'ok', result: { itemId: 'item-new', institutionName: 'First Platypus Bank', synced: true } },
        [newAccount],
      ),
    },
  },
  render: () => <Harness openLink={fakeLinkSuccess} />,
  play: pickAndContinue,
}

/** The first sync failed (`synced: false`), so the next-sync message shows at once. */
export const LinkedNextSync: Story = {
  parameters: {
    msw: {
      handlers: plaidHandlers({
        kind: 'ok',
        result: { itemId: 'item-new', institutionName: 'First Platypus Bank', synced: false },
      }),
    },
  },
  render: () => <Harness openLink={fakeLinkSuccess} />,
  play: pickAndContinue,
}
