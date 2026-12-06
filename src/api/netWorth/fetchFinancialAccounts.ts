import type { FinancialAccount } from '@types'
import { httpClient } from '@api/httpClient'

export async function fetchFinancialAccounts(): Promise<Array<FinancialAccount>> {
  const res = await httpClient.get('/financial-accounts')
  return res.data
}
