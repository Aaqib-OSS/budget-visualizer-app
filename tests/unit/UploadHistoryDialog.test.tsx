import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@api/HttpError'
import { fillLongGaps } from '@components/netWorth/helpers/fillLongGaps'
import { parseAidvantageHistory } from '@components/netWorth/helpers/parseAidvantageHistory'
import { formatUsd } from '@utils/formatUsd'

const api = vi.hoisted(() => ({ putManualBalances: vi.fn() }))
vi.mock('@api/netWorth/manualAccountsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/netWorth/manualAccountsApi')>()),
  putManualBalances: api.putManualBalances,
}))

const { default: UploadHistoryDialog } = await import('@components/netWorth/UploadHistoryDialog')

/** The export's shape with made-up amounts; the 2019→2023 gap gets month-start fill points. */
const CSV = [
  '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.0 Transitional//EN">Date,Description,Principal,Interest,Fees,Total,UnpaidPrincipalBalanceValue,',
  '11/05/2026,PAYMENT,-$96.30,-$51.50,$0.00,-$147.80,"$15,077.05",',
  '10/05/2023,PAYMENT,-$97.64,-$50.16,$0.00,-$147.80,"$15,173.35",',
  '01/22/2019,DISBURSEMENT,"$23,220.17",$0.00,$0.00,"$23,220.17","$23,220.17",',
  '',
].join('\n')

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const onOpenChange = vi.fn()
  render(() => (
    <QueryClientProvider client={client}>
      <UploadHistoryDialog account={{ id: 7, name: '1-01 Subsidized' }} open onOpenChange={onOpenChange} />
    </QueryClientProvider>
  ))
  return { onOpenChange }
}

async function choose(text: string) {
  const input = await screen.findByTestId('upload-history-file')
  fireEvent.change(input, { target: { files: [new File([text], 'history.csv', { type: 'text/csv' })] } })
}

describe('UploadHistoryDialog', () => {
  afterEach(() => {
    cleanup()
    vi.resetAllMocks()
  })

  it('previews a valid file: point count, date range and latest balance', async () => {
    renderDialog()
    await choose(CSV)
    const preview = await screen.findByTestId('upload-history-preview')
    expect(preview).toHaveTextContent('3 balances')
    expect(preview).toHaveTextContent('2019-01-22')
    expect(preview).toHaveTextContent('2026-11-05')
    expect(preview).toHaveTextContent(formatUsd(15077.05))
  })

  it('sends the gap-filled points on confirm, then closes', async () => {
    api.putManualBalances.mockResolvedValue({ upserted: 1 })
    const { onOpenChange } = renderDialog()
    await choose(CSV)
    fireEvent.click(await screen.findByTestId('upload-history-confirm'))
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    const parsed = parseAidvantageHistory(CSV)
    if (!parsed.ok) throw new Error('fixture should parse')
    const expected = fillLongGaps(parsed.points)
    expect(expected.length).toBeGreaterThan(3)
    expect(api.putManualBalances.mock.calls[0]![0]).toEqual({ accountId: 7, points: expected })
  })

  it('shows the parser error and no Confirm for a file that is not an Aidvantage history', async () => {
    renderDialog()
    await choose('a,b,c\n1,2,3\n')
    expect(await screen.findByTestId('upload-history-parse-error')).toHaveTextContent(
      "This doesn't look like an Aidvantage loan history file.",
    )
    expect(screen.queryByTestId('upload-history-confirm')).not.toBeInTheDocument()
  })

  it('renders a rejected upload through ApiErrorAlert', async () => {
    api.putManualBalances.mockRejectedValue(
      new HttpError({
        method: 'PUT',
        url: '/manual-accounts/7/balances',
        status: 400,
        data: { message: '2026-11-05 appears more than once.' },
      }),
    )
    const { onOpenChange } = renderDialog()
    await choose(CSV)
    fireEvent.click(await screen.findByTestId('upload-history-confirm'))
    const alert = await screen.findByTestId('upload-history-error')
    expect(alert).toHaveTextContent("Couldn't upload history")
    expect(alert).toHaveTextContent('2026-11-05 appears more than once.')
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })
})
