import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@api/HttpError'
import type { OpenPlaidLinkOptions } from '@utils/loadPlaidLink'
import type { ItemWarning } from '@components/netWorth/netWorthPageUtils'

const api = vi.hoisted(() => ({
  fetchPlaidItems: vi.fn(),
  createUpdateToken: vi.fn(),
  removePlaidItem: vi.fn(),
}))
vi.mock('@api/plaid/plaidApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/plaid/plaidApi')>()),
  fetchPlaidItems: api.fetchPlaidItems,
  createUpdateToken: api.createUpdateToken,
  removePlaidItem: api.removePlaidItem,
}))

const { default: LinkedBanksList } = await import('@components/netWorth/LinkedBanksList')

const RECONNECTED = 'Reconnected — status updates after the next sync'

let linkOpts: OpenPlaidLinkOptions | undefined
const openLink = vi.fn((o: OpenPlaidLinkOptions) => {
  linkOpts = o
  return Promise.resolve()
})

function renderList(warnings: ItemWarning[] = []) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(() => (
    <QueryClientProvider client={client}>
      <LinkedBanksList warnings={warnings} openLink={openLink} />
    </QueryClientProvider>
  ))
  return { client }
}

const firstArg = (fn: { mock: { calls: unknown[][] } }) => fn.mock.calls[0]![0]

const row = (itemId: string) => screen.findByTestId(`linked-bank-${itemId}`)

function notFound404() {
  return new HttpError({
    method: 'DELETE',
    url: '/plaid/items/item-a',
    status: 404,
    data: { message: 'Item not found' },
  })
}

describe('LinkedBanksList', () => {
  beforeEach(() => {
    linkOpts = undefined
    api.fetchPlaidItems.mockResolvedValue([
      { itemId: 'item-a', institutionId: 'ins_1', institutionName: 'First Platypus Bank' },
      { itemId: 'item-b', institutionId: 'ins_2', institutionName: 'Tartan Bank' },
    ])
    api.createUpdateToken.mockResolvedValue('link-update-token')
  })
  afterEach(() => {
    cleanup()
    vi.resetAllMocks()
    openLink.mockImplementation((o: OpenPlaidLinkOptions) => {
      linkOpts = o
      return Promise.resolve()
    })
  })

  it('a bank with no accounts still appears in LinkedBanksList with Reconnect and Remove', async () => {
    // No warnings and no financial accounts: the rows come from /plaid/items alone.
    renderList()
    const r = within(await row('item-b'))
    expect(r.getByText('Tartan Bank')).toBeInTheDocument()
    expect(r.getByRole('button', { name: 'Reconnect' })).toBeEnabled()
    expect(r.getByRole('button', { name: 'Remove' })).toBeEnabled()
  })

  it('a login-needed warning renders a Reconnect button for its itemId', async () => {
    renderList([
      { itemId: 'item-b', text: 'Tartan Bank: login needed', loginRequired: true },
      { itemId: 'item-a', text: 'First Platypus Bank: sync failed (INSTITUTION_DOWN)', loginRequired: false },
    ])
    const warning = await screen.findByTestId('item-warning-item-b')
    expect(warning).toHaveTextContent('Tartan Bank: login needed')
    expect(screen.getByTestId('item-warning-item-a')).toBeInTheDocument()
    expect(screen.queryByTestId('item-warning-reconnect-item-a')).toBeNull()

    await waitFor(() => expect(screen.getByTestId('item-warning-reconnect-item-b')).toBeEnabled())
    fireEvent.click(screen.getByTestId('item-warning-reconnect-item-b'))
    await waitFor(() => expect(api.createUpdateToken).toHaveBeenCalledTimes(1))
    expect(firstArg(api.createUpdateToken)).toBe('item-b')
    await waitFor(() => expect(openLink).toHaveBeenCalledTimes(1))
    expect(linkOpts?.token).toBe('link-update-token')
  })

  it('after reconnect success the row shows "Reconnected — status updates after the next sync"', async () => {
    renderList()
    fireEvent.click(within(await row('item-a')).getByRole('button', { name: 'Reconnect' }))
    await waitFor(() => expect(openLink).toHaveBeenCalledTimes(1))
    expect(firstArg(api.createUpdateToken)).toBe('item-a')

    linkOpts!.onSuccess('public-ignored', 'ins_1')
    expect(await within(await row('item-a')).findByText(RECONNECTED)).toBeInTheDocument()
    expect(within(await row('item-b')).queryByText(RECONNECTED)).toBeNull()
  })

  it('disables every Reconnect while Link is open, and re-enables on exit without a message', async () => {
    renderList([{ itemId: 'item-b', text: 'Tartan Bank: login needed', loginRequired: true }])
    fireEvent.click(within(await row('item-a')).getByRole('button', { name: 'Reconnect' }))
    await waitFor(() => expect(openLink).toHaveBeenCalledTimes(1))

    for (const b of screen.getAllByRole('button', { name: 'Reconnect' })) expect(b).toBeDisabled()
    for (const b of screen.getAllByRole('button', { name: 'Remove' })) expect(b).toBeDisabled()

    linkOpts!.onExit()
    await waitFor(() => {
      for (const b of screen.getAllByRole('button', { name: 'Reconnect' })) expect(b).toBeEnabled()
    })
    expect(screen.queryByText(RECONNECTED)).toBeNull()
  })

  it('shows the update-token failure', async () => {
    api.createUpdateToken.mockRejectedValue(
      new HttpError({ method: 'POST', url: '/x', status: 502, data: { message: 'Plaid is down' } }),
    )
    renderList()
    fireEvent.click(within(await row('item-a')).getByRole('button', { name: 'Reconnect' }))
    const alert = await screen.findByTestId('linked-banks-reconnect-error')
    expect(alert).toHaveTextContent("Couldn't reconnect bank")
    expect(alert).toHaveTextContent('Plaid is down')
    expect(openLink).not.toHaveBeenCalled()
  })

  it('Remove confirm is disabled while pending', async () => {
    let resolveRemove: () => void = () => undefined
    api.removePlaidItem.mockImplementation(() => new Promise<void>((r) => (resolveRemove = r)))
    renderList()
    fireEvent.click(within(await row('item-a')).getByRole('button', { name: 'Remove' }))

    const dialog = await screen.findByTestId('remove-bank-dialog')
    expect(dialog).toHaveTextContent(
      'Remove First Platypus Bank? It stops syncing and stops Plaid billing for this bank. Its history stays.',
    )
    const confirm = within(dialog).getByTestId('remove-bank-confirm')
    fireEvent.click(confirm)
    await waitFor(() => expect(confirm).toBeDisabled())
    expect(firstArg(api.removePlaidItem)).toBe('item-a')

    // Escape is refused while the request is in flight.
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByTestId('remove-bank-dialog')).toBeInTheDocument()

    resolveRemove()
    await waitFor(() => expect(screen.queryByTestId('remove-bank-dialog')).toBeNull())
  })

  it('Remove 404 shows ApiErrorAlert titled "Couldn\'t remove bank"', async () => {
    api.removePlaidItem.mockRejectedValue(notFound404())
    renderList()
    fireEvent.click(within(await row('item-a')).getByRole('button', { name: 'Remove' }))
    fireEvent.click(await screen.findByTestId('remove-bank-confirm'))
    const alert = await screen.findByTestId('remove-bank-error')
    expect(alert).toHaveTextContent("Couldn't remove bank")
    expect(alert).toHaveTextContent('Item not found')
    expect(screen.getByTestId('remove-bank-confirm')).toBeEnabled()
  })
})
