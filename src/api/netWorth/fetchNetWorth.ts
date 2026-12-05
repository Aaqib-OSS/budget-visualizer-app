import type { NetWorthPoint } from '@types'
import { httpClient } from '@api/httpClient'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function assertIsoDate(name: string, value: string): void {
  if (!ISO_DATE.test(value)) {
    throw new RangeError(`${name} must be a YYYY-MM-DD date, got ${JSON.stringify(value)}`)
  }
}

export async function fetchNetWorth(range: { from: string; to: string }): Promise<Array<NetWorthPoint>> {
  assertIsoDate('from', range.from)
  assertIsoDate('to', range.to)
  const res = await httpClient.get('/net-worth', { params: { from: range.from, to: range.to } })
  return res.data
}
