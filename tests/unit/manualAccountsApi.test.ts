import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@api/httpClient', () => ({
  httpClient: { post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

import { httpClient } from '@api/httpClient'
import {
  createManualAccount,
  deleteManualAccount,
  putManualBalances,
  putManualDetails,
} from '@api/netWorth/manualAccountsApi'

const post = vi.mocked(httpClient.post)
const put = vi.mocked(httpClient.put)
const del = vi.mocked(httpClient.delete)

describe('manualAccountsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('createManualAccount POSTs /manual-accounts and returns the account', async () => {
    const account = { id: 7, name: '1-01 DL Consolidated - Subsidized', institutionName: 'Aidvantage' }
    post.mockResolvedValue({ data: account })
    await expect(
      createManualAccount({ institutionName: 'Aidvantage', name: '1-01 DL Consolidated - Subsidized' }),
    ).resolves.toBe(account)
    expect(post).toHaveBeenCalledWith('/manual-accounts', {
      institutionName: 'Aidvantage',
      name: '1-01 DL Consolidated - Subsidized',
    })
  })

  it('putManualBalances PUTs the points to the account', async () => {
    put.mockResolvedValue({ data: { upserted: 1 } })
    const points = [{ date: '2026-11-05', balance: 15077.05 }]
    await expect(putManualBalances({ accountId: 7, points })).resolves.toEqual({ upserted: 1 })
    expect(put).toHaveBeenCalledWith('/manual-accounts/7/balances', { points })
  })

  it('putManualDetails PUTs the details and returns the liability', async () => {
    const liability = { accountId: 7, kind: 'student' }
    put.mockResolvedValue({ data: liability })
    const details = {
      interestRatePercentage: 4,
      expectedPayoffDate: '2038-09-05',
      originationPrincipalAmount: null,
    }
    await expect(putManualDetails({ accountId: 7, ...details })).resolves.toBe(liability)
    expect(put).toHaveBeenCalledWith('/manual-accounts/7/details', details)
  })

  it('deleteManualAccount DELETEs the account', async () => {
    del.mockResolvedValue({ data: undefined })
    await expect(deleteManualAccount(7)).resolves.toBeUndefined()
    expect(del).toHaveBeenCalledWith('/manual-accounts/7')
  })
})
