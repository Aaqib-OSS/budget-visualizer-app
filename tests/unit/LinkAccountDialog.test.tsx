import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { queryKeys } from '@api/queryKeys'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@api/HttpError'
import type { OpenPlaidLinkOptions } from '@utils/loadPlaidLink'

const api = vi.hoisted(() => ({
  fetchPlaidItems: vi.fn(),
  createLinkToken: vi.fn(),
  exchangePublicToken: vi.fn(),
  discardPublicToken: vi.fn(),
  fetchFinancialAccounts: vi.fn(),
  closePlaidLink: vi.fn(),
}))
vi.mock('@api/plaid/plaidApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/plaid/plaidApi')>()),
  fetchPlaidItems: api.fetchPlaidItems,
  createLinkToken: api.createLinkToken,
  exchangePublicToken: api.exchangePublicToken,
  discardPublicToken: api.discardPublicToken,
}))
vi.mock('@api/netWorth/fetchFinancialAccounts', () => ({
  fetchFinancialAccounts: api.fetchFinancialAccounts,
}))
vi.mock('@utils/loadPlaidLink', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@utils/loadPlaidLink')>()),
  closePlaidLink: api.closePlaidLink,
}))

const { default: LinkAccountDialog } = await import('@components/netWorth/LinkAccountDialog')

const DUPLICATE_COPY =
  'You already linked First Platypus Bank. Linking it again adds a second subscription. Link anyway?'
const NEXT_SYNC = 'Linked. Accounts will appear after the next sync.'
const ALSO_COST = 'Plaid bills this too wherever the bank supports it, which may add a second subscription.'

let linkOpts: OpenPlaidLinkOptions | undefined
const openLink = vi.fn((o: OpenPlaidLinkOptions) => {
  linkOpts = o
  return Promise.resolve()
})

function renderDialog(importPolling?: { intervalMs?: number; capMs?: number }) {
  const onOpenChange = vi.fn()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(() => (
    <QueryClientProvider client={client}>
      <LinkAccountDialog open onOpenChange={onOpenChange} openLink={openLink} importPolling={importPolling} />
    </QueryClientProvider>
  ))
  return { onOpenChange, client }
}

/** TanStack calls `mutationFn(variables, context)`, so assert on the first argument only. */
const firstArg = (fn: { mock: { calls: unknown[][] } }) => fn.mock.calls[0]![0]

const continueButton = () => screen.getByRole('button', { name: 'Continue' })

/** Pick a product, press Continue, and wait for the stubbed Plaid Link to open. */
async function openPlaid(product = 'Investments — 401(k), IRA, brokerage') {
  fireEvent.click(screen.getByLabelText(product))
  fireEvent.click(continueButton())
  await waitFor(() => expect(openLink).toHaveBeenCalledTimes(1))
  return linkOpts!
}

function conflict409() {
  return new HttpError({
    method: 'POST',
    url: '/plaid/items',
    status: 409,
    data: {
      message: 'Institution already linked',
      existing: { itemId: 'item-old', institutionName: 'First Platypus Bank' },
    },
  })
}

describe('LinkAccountDialog', () => {
  beforeEach(() => {
    linkOpts = undefined
    api.fetchPlaidItems.mockResolvedValue([
      { itemId: 'item-old', institutionId: 'ins_1', institutionName: 'First Platypus Bank' },
    ])
    api.createLinkToken.mockResolvedValue('link-sandbox-token')
    api.fetchFinancialAccounts.mockResolvedValue([])
    api.discardPublicToken.mockResolvedValue(undefined)
  })
  afterEach(() => {
    cleanup()
    // Reset, not clear: a test that fails early must not leak its queued *Once values.
    vi.resetAllMocks()
    openLink.mockImplementation((o: OpenPlaidLinkOptions) => {
      linkOpts = o
      return Promise.resolve()
    })
  })

  it('lists the banks already linked', async () => {
    renderDialog()
    expect(await screen.findByText('Already linked:')).toBeInTheDocument()
    expect(screen.getByText('First Platypus Bank')).toBeInTheDocument()
  })

  it('Continue is disabled until a product is picked', () => {
    renderDialog()
    for (const label of [
      'Investments — 401(k), IRA, brokerage',
      'Loans — mortgage, student, credit card',
      'Checking only',
    ]) {
      expect(screen.getByLabelText(label)).not.toBeChecked()
    }
    expect(continueButton()).toBeDisabled()
    fireEvent.click(screen.getByLabelText('Checking only'))
    expect(continueButton()).toBeEnabled()
  })

  it('also checkbox is unchecked by default and hidden for identity', async () => {
    renderDialog()
    expect(screen.queryByRole('checkbox')).toBeNull()

    fireEvent.click(screen.getByLabelText('Investments — 401(k), IRA, brokerage'))
    expect(screen.getByLabelText('Also add Loans')).not.toBeChecked()

    fireEvent.click(screen.getByLabelText('Loans — mortgage, student, credit card'))
    expect(screen.getByLabelText('Also add Investments')).not.toBeChecked()

    fireEvent.click(screen.getByLabelText('Checking only'))
    expect(screen.queryByRole('checkbox')).toBeNull()

    fireEvent.click(continueButton())
    await waitFor(() => expect(api.createLinkToken).toHaveBeenCalledTimes(1))
    expect(firstArg(api.createLinkToken)).toEqual({ product: 'identity' })
  })

  it('explains under the also checkbox that it may add a second subscription', () => {
    renderDialog()
    expect(screen.queryByText(ALSO_COST)).toBeNull()
    fireEvent.click(screen.getByLabelText('Investments — 401(k), IRA, brokerage'))
    expect(screen.getByTestId('link-account-also-cost')).toHaveTextContent(ALSO_COST)
    fireEvent.click(screen.getByLabelText('Checking only'))
    expect(screen.queryByText(ALSO_COST)).toBeNull()
  })

  it('sends the other product as also when the box is checked', async () => {
    renderDialog()
    fireEvent.click(screen.getByLabelText('Loans — mortgage, student, credit card'))
    fireEvent.click(screen.getByLabelText('Also add Investments'))
    fireEvent.click(continueButton())
    await waitFor(() => expect(api.createLinkToken).toHaveBeenCalledTimes(1))
    expect(firstArg(api.createLinkToken)).toEqual({ product: 'liabilities', also: 'investments' })
    await waitFor(() => expect(openLink).toHaveBeenCalledTimes(1))
    expect(linkOpts?.token).toBe('link-sandbox-token')
  })

  it('onExit returns to pick with no exchange call', async () => {
    renderDialog()
    const link = await openPlaid()
    link.onExit()
    await waitFor(() => expect(continueButton()).toBeEnabled())
    expect(api.exchangePublicToken).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('409 shows the exact duplicate copy; Link anyway disabled until confirm is checked; resend has allowDuplicate true', async () => {
    api.exchangePublicToken.mockRejectedValueOnce(conflict409())
    api.exchangePublicToken.mockResolvedValueOnce({
      itemId: 'item-new',
      institutionName: 'First Platypus Bank',
      synced: false,
    })
    renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-1', 'ins_1')

    expect(await screen.findByText(DUPLICATE_COPY)).toBeInTheDocument()
    expect(firstArg(api.exchangePublicToken)).toEqual({
      publicToken: 'public-sandbox-1',
      institutionId: 'ins_1',
      allowDuplicate: false,
    })
    const linkAnyway = screen.getByRole('button', { name: 'Link anyway' })
    expect(linkAnyway).toBeDisabled()
    fireEvent.click(screen.getByLabelText('I understand this adds a second subscription'))
    expect(linkAnyway).toBeEnabled()
    fireEvent.click(linkAnyway)

    await waitFor(() => expect(api.exchangePublicToken).toHaveBeenCalledTimes(2))
    expect(api.exchangePublicToken.mock.calls[1]![0]).toEqual({
      publicToken: 'public-sandbox-1',
      institutionId: 'ins_1',
      allowDuplicate: true,
    })
    expect(await screen.findByText(NEXT_SYNC)).toBeInTheDocument()
  })

  it('Cancel on duplicate calls discard with the same public token', async () => {
    api.exchangePublicToken.mockRejectedValueOnce(conflict409())
    renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-2', null)
    await screen.findByText(DUPLICATE_COPY)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(api.discardPublicToken).toHaveBeenCalledTimes(1))
    expect(firstArg(api.discardPublicToken)).toBe('public-sandbox-2')
    expect(api.exchangePublicToken).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByText(DUPLICATE_COPY)).toBeNull())
    expect(screen.getByLabelText('Checking only')).toBeInTheDocument()
  })

  it('Cancel closes the warning at once while the discard is in flight, and never discards twice', async () => {
    api.exchangePublicToken.mockRejectedValueOnce(conflict409())
    let resolveDiscard!: () => void
    api.discardPublicToken.mockReturnValueOnce(new Promise<void>((r) => (resolveDiscard = r)))
    renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-10', null)
    await screen.findByText(DUPLICATE_COPY)

    const cancel = screen.getByRole('button', { name: 'Cancel' })
    fireEvent.click(cancel)
    // No waitFor: the reset must not be held behind the pending discard.
    expect(screen.queryByText(DUPLICATE_COPY)).toBeNull()
    expect(screen.getByLabelText('Checking only')).toBeInTheDocument()
    fireEvent.click(cancel)
    await waitFor(() => expect(api.discardPublicToken).toHaveBeenCalledTimes(1))

    resolveDiscard()
    await Promise.resolve()
    expect(api.discardPublicToken).toHaveBeenCalledTimes(1)
  })

  it('a failed discard says the bank may still be linked and billed, with the server message', async () => {
    api.exchangePublicToken.mockRejectedValueOnce(conflict409())
    const serverMessage =
      'Plaid created Item item-dup but removing it failed (INTERNAL_SERVER_ERROR). It may still be linked and billed: remove it in the Plaid dashboard.'
    api.discardPublicToken.mockRejectedValueOnce(
      new HttpError({
        method: 'POST',
        url: '/plaid/items/discard',
        status: 502,
        data: { message: serverMessage },
      }),
    )
    renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-11', null)
    await screen.findByText(DUPLICATE_COPY)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // Still shown after the warning has closed (back at pick).
    const alert = await screen.findByTestId('link-account-discard-error')
    expect(screen.queryByText(DUPLICATE_COPY)).toBeNull()
    // The title says so itself, whatever the server message (an older backend's says less).
    expect(alert).toHaveTextContent(
      "Couldn't discard the duplicate link. The bank may still be linked and billed.",
    )
    expect(alert).toHaveTextContent(serverMessage)
  })

  it('expired-token 502 shows ApiErrorAlert and a Start again button that returns to pick', async () => {
    api.exchangePublicToken.mockRejectedValueOnce(
      new HttpError({
        method: 'POST',
        url: '/plaid/items',
        status: 502,
        data: { message: 'Plaid sign-in expired. Start linking again.' },
      }),
    )
    renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-3', 'ins_1')

    const alert = await screen.findByTestId('link-account-error')
    expect(alert).toHaveTextContent("Couldn't link bank")
    expect(alert).toHaveTextContent('Plaid sign-in expired. Start linking again.')

    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    await waitFor(() => expect(screen.queryByTestId('link-account-error')).toBeNull())
    expect(screen.getByLabelText('Checking only')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Checking only'))
    expect(continueButton()).toBeEnabled()
  })

  it('Continue and Link anyway are disabled while pending', async () => {
    let resolveToken!: (t: string) => void
    api.createLinkToken.mockReturnValueOnce(new Promise<string>((r) => (resolveToken = r)))
    renderDialog()
    fireEvent.click(screen.getByLabelText('Checking only'))
    fireEvent.click(continueButton())
    await waitFor(() => expect(continueButton()).toBeDisabled())
    fireEvent.click(continueButton())
    expect(api.createLinkToken).toHaveBeenCalledTimes(1)

    resolveToken('link-sandbox-token')
    await waitFor(() => expect(openLink).toHaveBeenCalledTimes(1))
    // Plaid is open: the dialog (and its Continue) is gone until Plaid calls back.
    await waitFor(() => expect(screen.queryByTestId('link-account-dialog')).toBeNull())

    api.exchangePublicToken.mockRejectedValueOnce(conflict409())
    linkOpts!.onSuccess('public-sandbox-4', null)
    await screen.findByText(DUPLICATE_COPY)
    api.exchangePublicToken.mockReturnValueOnce(new Promise(() => {}))
    fireEvent.click(screen.getByLabelText('I understand this adds a second subscription'))
    const linkAnyway = screen.getByRole('button', { name: 'Link anyway' })
    fireEvent.click(linkAnyway)
    await waitFor(() => expect(linkAnyway).toBeDisabled())
    fireEvent.click(linkAnyway)
    expect(api.exchangePublicToken).toHaveBeenCalledTimes(2)
  })

  it('synced false skips importing and shows the next-sync message', async () => {
    api.exchangePublicToken.mockResolvedValueOnce({
      itemId: 'item-new',
      institutionName: 'Tartan Bank',
      synced: false,
    })
    renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-5', 'ins_2')
    expect(await screen.findByText(NEXT_SYNC)).toBeInTheDocument()
    expect(screen.queryByText(/Importing/)).toBeNull()
    expect(api.fetchFinancialAccounts).not.toHaveBeenCalled()
  })

  it('synced true shows Importing, then the bank once its accounts appear', async () => {
    api.exchangePublicToken.mockResolvedValueOnce({
      itemId: 'item-new',
      institutionName: 'Tartan Bank',
      synced: true,
    })
    let resolveAccounts!: (a: unknown[]) => void
    api.fetchFinancialAccounts.mockReturnValueOnce(new Promise((r) => (resolveAccounts = r)))
    renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-6', 'ins_2')
    expect(await screen.findByText('Importing Tartan Bank…')).toBeInTheDocument()
    resolveAccounts([{ id: 9, itemId: 'item-new', institutionName: null }])
    expect(await screen.findByText('Linked Tartan Bank. Its accounts are listed now.')).toBeInTheDocument()
  })

  it('keeps polling for the new accounts after the dialog is closed mid-import', async () => {
    api.exchangePublicToken.mockResolvedValueOnce({
      itemId: 'item-new',
      institutionName: 'Tartan Bank',
      synced: true,
    })
    api.fetchFinancialAccounts.mockResolvedValueOnce([])
    let resolveAccounts!: (a: unknown[]) => void
    api.fetchFinancialAccounts.mockReturnValueOnce(new Promise((r) => (resolveAccounts = r)))
    const { onOpenChange, client } = renderDialog({ intervalMs: 20, capMs: 5000 })
    const link = await openPlaid()
    link.onSuccess('public-sandbox-12', 'ins_2')
    expect(await screen.findByText('Importing Tartan Bank…')).toBeInTheDocument()
    await waitFor(() => expect(api.fetchFinancialAccounts).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)

    await waitFor(() => expect(api.fetchFinancialAccounts).toHaveBeenCalledTimes(2))
    resolveAccounts([{ id: 9, itemId: 'item-new', institutionName: null }])
    await waitFor(() =>
      expect(client.getQueryData(queryKeys.financialAccounts)).toEqual([
        { id: 9, itemId: 'item-new', institutionName: null },
      ]),
    )
  })

  it('unmounting while Plaid is open closes Link and drops its late callbacks', async () => {
    renderDialog()
    const link = await openPlaid()
    expect(api.closePlaidLink).not.toHaveBeenCalled()
    cleanup()
    expect(api.closePlaidLink).toHaveBeenCalledTimes(1)
    link.onSuccess('public-sandbox-13', null)
    await Promise.resolve()
    expect(api.exchangePublicToken).not.toHaveBeenCalled()
  })

  it('unmounting outside a Plaid flow leaves Link alone', async () => {
    renderDialog()
    await screen.findByText('Already linked:')
    cleanup()
    expect(api.closePlaidLink).not.toHaveBeenCalled()
  })

  it('hides the modal layer while Plaid is open and comes back at pick on exit', async () => {
    const { onOpenChange } = renderDialog()
    await screen.findByTestId('link-account-dialog')
    // Precondition: the open modal does lock pointer events on <body>.
    expect(document.body.style.pointerEvents).toBe('none')

    const link = await openPlaid()
    await waitFor(() => expect(screen.queryByTestId('link-account-dialog')).toBeNull())
    expect(document.body.style.pointerEvents).not.toBe('none')
    // Kobalte closing the root this way must not count as the user closing the dialog.
    expect(onOpenChange).not.toHaveBeenCalled()

    link.onExit()
    expect(await screen.findByTestId('link-account-dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Investments — 401(k), IRA, brokerage')).toBeChecked()
    expect(continueButton()).toBeEnabled()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('ignores a close request while the first exchange is in flight', async () => {
    api.exchangePublicToken.mockReturnValueOnce(new Promise(() => {}))
    const { onOpenChange } = renderDialog()
    const link = await openPlaid()
    await waitFor(() => expect(screen.queryByTestId('link-account-dialog')).toBeNull())
    link.onSuccess('public-sandbox-8', null)
    expect(await screen.findByText('Linking…')).toBeInTheDocument()
    fireEvent.keyDown(continueButton(), { key: 'Escape' })
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(api.discardPublicToken).not.toHaveBeenCalled()
  })

  it('refuses to close while Link anyway is pending, so discard never races the exchange', async () => {
    api.exchangePublicToken.mockRejectedValueOnce(conflict409())
    let resolveExchange!: (r: unknown) => void
    api.exchangePublicToken.mockReturnValueOnce(new Promise((r) => (resolveExchange = r)))
    const { onOpenChange } = renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-9', null)
    await screen.findByText(DUPLICATE_COPY)
    fireEvent.click(screen.getByLabelText('I understand this adds a second subscription'))
    const linkAnyway = screen.getByRole('button', { name: 'Link anyway' })
    fireEvent.click(linkAnyway)
    await waitFor(() => expect(linkAnyway).toBeDisabled())

    fireEvent.keyDown(linkAnyway, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(api.discardPublicToken).not.toHaveBeenCalled()

    resolveExchange({ itemId: 'item-new', institutionName: 'First Platypus Bank', synced: false })
    expect(await screen.findByText(NEXT_SYNC)).toBeInTheDocument()
    expect(api.discardPublicToken).not.toHaveBeenCalled()
  })

  it('closing on the duplicate warning discards the public token', async () => {
    api.exchangePublicToken.mockRejectedValueOnce(conflict409())
    const { onOpenChange } = renderDialog()
    const link = await openPlaid()
    link.onSuccess('public-sandbox-7', null)
    await screen.findByText(DUPLICATE_COPY)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
    await waitFor(() => expect(api.discardPublicToken).toHaveBeenCalledTimes(1))
    expect(firstArg(api.discardPublicToken)).toBe('public-sandbox-7')
  })

  it('a failed link-token request returns to pick with an error', async () => {
    api.createLinkToken.mockRejectedValueOnce(
      new HttpError({ method: 'POST', url: '/plaid/link-token', status: 500, data: { message: 'boom' } }),
    )
    renderDialog()
    fireEvent.click(screen.getByLabelText('Checking only'))
    fireEvent.click(continueButton())
    const alert = await screen.findByTestId('link-account-start-error')
    expect(alert).toHaveTextContent('boom')
    expect(openLink).not.toHaveBeenCalled()
    expect(continueButton()).toBeEnabled()
  })
})
