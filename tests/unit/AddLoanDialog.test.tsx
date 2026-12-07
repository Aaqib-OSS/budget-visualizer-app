import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ createManualAccount: vi.fn() }))
vi.mock('@api/netWorth/manualAccountsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/netWorth/manualAccountsApi')>()),
  createManualAccount: api.createManualAccount,
}))

const { default: AddLoanDialog } = await import('@components/netWorth/AddLoanDialog')

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const onCreated = vi.fn()
  const onOpenChange = vi.fn()
  render(() => (
    <QueryClientProvider client={client}>
      <AddLoanDialog open onOpenChange={onOpenChange} onCreated={onCreated} />
    </QueryClientProvider>
  ))
  return { onCreated, onOpenChange }
}

describe('AddLoanDialog', () => {
  afterEach(() => {
    cleanup()
    vi.resetAllMocks()
  })

  it('defaults the institution to Aidvantage', async () => {
    renderDialog()
    expect(await screen.findByTestId('add-loan-institution')).toHaveValue('Aidvantage')
  })

  it('keeps Add disabled while the loan name is blank', async () => {
    renderDialog()
    const submit = await screen.findByTestId('add-loan-submit')
    expect(submit).toBeDisabled()
    fireEvent.input(screen.getByTestId('add-loan-name'), { target: { value: '   ' } })
    expect(submit).toBeDisabled()
    fireEvent.input(screen.getByTestId('add-loan-name'), { target: { value: '1-01 Subsidized' } })
    expect(submit).not.toBeDisabled()
  })

  it('creates the loan and hands it to onCreated', async () => {
    api.createManualAccount.mockResolvedValue({
      id: 42,
      name: '1-01 Subsidized',
      institutionName: 'Aidvantage',
    })
    const { onCreated } = renderDialog()
    fireEvent.input(await screen.findByTestId('add-loan-name'), { target: { value: ' 1-01 Subsidized ' } })
    fireEvent.click(screen.getByTestId('add-loan-submit'))
    await vi.waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({
        id: 42,
        name: '1-01 Subsidized',
        institutionName: 'Aidvantage',
      }),
    )
    expect(api.createManualAccount.mock.calls[0]![0]).toEqual({
      institutionName: 'Aidvantage',
      name: '1-01 Subsidized',
    })
  })
})
