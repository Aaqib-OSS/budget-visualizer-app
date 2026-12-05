import type { Liability } from '@types'
import { httpClient } from '@api/httpClient'

export async function fetchLiabilities(): Promise<Array<Liability>> {
  const res = await httpClient.get('/liabilities')
  return res.data
}
