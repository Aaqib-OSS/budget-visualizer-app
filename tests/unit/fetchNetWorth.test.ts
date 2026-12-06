import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@api/httpClient', () => ({
  httpClient: { get: vi.fn() },
}))

import { httpClient } from '@api/httpClient'
import { fetchNetWorth } from '@api/netWorth/fetchNetWorth'
import { fetchFinancialAccounts } from '@api/netWorth/fetchFinancialAccounts'
import { fetchLiabilities } from '@api/netWorth/fetchLiabilities'
import { queryKeys } from '@api/queryKeys'

const get = vi.mocked(httpClient.get)

describe('fetchNetWorth', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    get.mockResolvedValue({ data: [] })
  })

  it('GETs /net-worth with from and to and returns the response body', async () => {
    const rows = [{ date: '2026-01-01' }]
    get.mockResolvedValue({ data: rows })
    await expect(fetchNetWorth({ from: '2026-01-01', to: '2026-02-01' })).resolves.toBe(rows)
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith('/net-worth', { params: { from: '2026-01-01', to: '2026-02-01' } })
  })

  it.each(['2026-1-01', '01-01-2026', '2026-01-01T00:00:00Z', '', 'yesterday'])(
    'rejects a from of %j with a RangeError and sends nothing',
    async (from) => {
      await expect(fetchNetWorth({ from, to: '2026-02-01' })).rejects.toBeInstanceOf(RangeError)
      expect(get).not.toHaveBeenCalled()
    },
  )

  it('rejects a malformed to with a RangeError and sends nothing', async () => {
    await expect(fetchNetWorth({ from: '2026-01-01', to: '2026/02/01' })).rejects.toBeInstanceOf(RangeError)
    expect(get).not.toHaveBeenCalled()
  })
})

describe('fetchFinancialAccounts', () => {
  it('GETs /financial-accounts and returns the response body', async () => {
    vi.clearAllMocks()
    const rows = [{ id: 1 }]
    get.mockResolvedValue({ data: rows })
    await expect(fetchFinancialAccounts()).resolves.toBe(rows)
    expect(get).toHaveBeenCalledWith('/financial-accounts')
  })
})

describe('fetchLiabilities', () => {
  it('GETs /liabilities and returns the response body', async () => {
    vi.clearAllMocks()
    const rows = [{ accountId: 1 }]
    get.mockResolvedValue({ data: rows })
    await expect(fetchLiabilities()).resolves.toBe(rows)
    expect(get).toHaveBeenCalledWith('/liabilities')
  })
})

describe('net worth query keys', () => {
  it('has the agreed shapes', () => {
    expect(queryKeys.netWorth.all).toEqual(['net-worth'])
    expect(queryKeys.netWorth.range('2026-01-01', '2026-02-01')).toEqual([
      'net-worth',
      '2026-01-01',
      '2026-02-01',
    ])
    expect(queryKeys.financialAccounts).toEqual(['financial-accounts'])
    expect(queryKeys.liabilities).toEqual(['liabilities'])
  })
})
