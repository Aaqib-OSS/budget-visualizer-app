import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ deleteManualAccount: vi.fn() }))
vi.mock('@api/netWorth/manualAccountsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/netWorth/manualAccountsApi')>()),
  deleteManualAccount: api.deleteManualAccount,
}))

const { default: DeleteLoanDialog } = await import('@components/netWorth/DeleteLoanDialog')

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const onOpenChange = vi.fn()
  render(() => (
    <QueryClientProvider client={client}>
      <DeleteLoanDialog account={{ id: 7, name: '1-01 Subsidized' }} open onOpenChange={onOpenChange} />
    </QueryClientProvider>
  ))
  return { onOpenChange }
}

describe('DeleteLoanDialog', () => {
  afterEach(() => {
    cleanup()
    vi.resetAllMocks()
  })

  it('names the loan and says its history is deleted too', async () => {
    renderDialog()
    const dialog = await screen.findByTestId('delete-loan-dialog')
    expect(dialog).toHaveTextContent('1-01 Subsidized')
    expect(dialog).toHaveTextContent(/history is deleted too/i)
  })

  it('deletes the loan, then closes', async () => {
    api.deleteManualAccount.mockResolvedValue(undefined)
    const { onOpenChange } = renderDialog()
    fireEvent.click(await screen.findByTestId('delete-loan-confirm'))
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(api.deleteManualAccount.mock.calls[0]![0]).toBe(7)
  })
})
