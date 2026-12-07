import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Liability } from '@types'

const api = vi.hoisted(() => ({ putManualDetails: vi.fn() }))
vi.mock('@api/netWorth/manualAccountsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/netWorth/manualAccountsApi')>()),
  putManualDetails: api.putManualDetails,
}))

const { default: EditLoanDetailsDialog } = await import('@components/netWorth/EditLoanDetailsDialog')

const liability: Liability = {
  accountId: 7,
  accountName: '1-01 Subsidized',
  kind: 'student',
  interestRatePercentage: 4,
  minimumPaymentAmount: null,
  nextPaymentAmount: null,
  nextPaymentDueDate: null,
  expectedPayoffDate: '2038-09-05',
  payoffAmount: null,
  loanTermMonths: null,
  maturityDate: null,
  originationPrincipalAmount: 23218.27,
  updatedAt: '2026-12-06T00:00:00Z',
}

function renderDialog(l: Liability | undefined, detailsReady = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const onOpenChange = vi.fn()
  render(() => (
    <QueryClientProvider client={client}>
      <EditLoanDetailsDialog
        account={{ id: 7, name: '1-01 Subsidized' }}
        liability={l}
        detailsReady={detailsReady}
        open
        onOpenChange={onOpenChange}
      />
    </QueryClientProvider>
  ))
  return { onOpenChange }
}

const set = (testId: string, value: string) =>
  fireEvent.input(screen.getByTestId(testId), { target: { value } })

describe('EditLoanDetailsDialog', () => {
  afterEach(() => {
    cleanup()
    vi.resetAllMocks()
  })

  it('pre-fills from the liability', async () => {
    renderDialog(liability)
    expect(await screen.findByTestId('loan-details-rate')).toHaveValue(4)
    expect(screen.getByTestId('loan-details-payoff')).toHaveValue('2038-09-05')
    expect(screen.getByTestId('loan-details-principal')).toHaveValue(23218.27)
  })

  it('sends empty fields as null', async () => {
    api.putManualDetails.mockResolvedValue(liability)
    const { onOpenChange } = renderDialog(undefined)
    fireEvent.click(await screen.findByTestId('loan-details-save'))
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(api.putManualDetails.mock.calls[0]![0]).toEqual({
      accountId: 7,
      interestRatePercentage: null,
      expectedPayoffDate: null,
      originationPrincipalAmount: null,
    })
  })

  it('sends a rate of 4.75 as the number 4.75', async () => {
    api.putManualDetails.mockResolvedValue(liability)
    renderDialog(liability)
    set('loan-details-rate', '4.75')
    fireEvent.click(screen.getByTestId('loan-details-save'))
    await vi.waitFor(() => expect(api.putManualDetails).toHaveBeenCalled())
    expect(api.putManualDetails.mock.calls[0]![0]).toEqual({
      accountId: 7,
      interestRatePercentage: 4.75,
      expectedPayoffDate: '2038-09-05',
      originationPrincipalAmount: 23218.27,
    })
  })

  it('blocks saving while the saved details are unknown, so blank fields cannot wipe them', async () => {
    renderDialog(undefined, false)
    expect(await screen.findByTestId('loan-details-save')).toBeDisabled()
    expect(screen.getByTestId('loan-details-not-ready')).toHaveTextContent(/saved details/i)
    fireEvent.submit(screen.getByTestId('loan-details-save').closest('form')!)
    expect(api.putManualDetails).not.toHaveBeenCalled()
  })
})
