import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@api/HttpError'
import { queryKeys } from '@api/queryKeys'

const api = vi.hoisted(() => ({ removePlaidItem: vi.fn() }))
vi.mock('@api/plaid/plaidApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/plaid/plaidApi')>()),
  removePlaidItem: api.removePlaidItem,
}))

const { default: RemoveBankDialog } = await import('@components/netWorth/RemoveBankDialog')

function httpError(status: number) {
  return new HttpError({
    method: 'DELETE',
    url: '/plaid/items/item-a',
    status,
    data: { message: status === 404 ? 'Item not found' : 'Server error' },
  })
}

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(() => (
    <QueryClientProvider client={client}>
      <RemoveBankDialog itemId="item-a" institutionName="First Platypus Bank" open onOpenChange={() => {}} />
    </QueryClientProvider>
  ))
  return { invalidate }
}

describe('RemoveBankDialog', () => {
  afterEach(() => {
    cleanup()
    vi.resetAllMocks()
  })

  it('on a 404 keeps the alert and refetches the linked banks so the gone row disappears', async () => {
    api.removePlaidItem.mockRejectedValue(httpError(404))
    const { invalidate } = renderDialog()
    fireEvent.click(await screen.findByTestId('remove-bank-confirm'))
    const alert = await screen.findByTestId('remove-bank-error')
    expect(alert).toHaveTextContent("Couldn't remove bank")
    expect(alert).toHaveTextContent('Item not found')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.plaidItems })
    expect(screen.getByTestId('remove-bank-dialog')).toBeInTheDocument()
  })

  it('on another failure shows the alert without refetching', async () => {
    api.removePlaidItem.mockRejectedValue(httpError(500))
    const { invalidate } = renderDialog()
    fireEvent.click(await screen.findByTestId('remove-bank-confirm'))
    expect(await screen.findByTestId('remove-bank-error')).toHaveTextContent("Couldn't remove bank")
    expect(invalidate).not.toHaveBeenCalled()
  })
})
