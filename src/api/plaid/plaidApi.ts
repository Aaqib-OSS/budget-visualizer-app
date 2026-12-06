import { httpClient } from '@api/httpClient'
import { HttpError } from '@api/HttpError'
import type { DuplicateConflict, ExchangeResult, LinkProduct, LinkedItem } from '@types'

const itemPath = (itemId: string) => `/plaid/items/${encodeURIComponent(itemId)}`

export async function fetchPlaidItems(): Promise<LinkedItem[]> {
  const res = await httpClient.get<{ items: LinkedItem[] }>('/plaid/items')
  return res.data.items
}

export async function createLinkToken(b: {
  product: LinkProduct
  also?: 'investments' | 'liabilities'
}): Promise<string> {
  const res = await httpClient.post<{ linkToken: string }>('/plaid/link-token', b)
  return res.data.linkToken
}

export async function exchangePublicToken(b: {
  publicToken: string
  institutionId: string | null
  allowDuplicate: boolean
}): Promise<ExchangeResult> {
  const res = await httpClient.post<ExchangeResult>('/plaid/items', b)
  return res.data
}

export async function discardPublicToken(publicToken: string): Promise<void> {
  await httpClient.post('/plaid/items/discard', { publicToken })
}

export async function createUpdateToken(itemId: string): Promise<string> {
  const res = await httpClient.post<{ linkToken: string }>(`${itemPath(itemId)}/update-token`)
  return res.data.linkToken
}

export async function removePlaidItem(itemId: string): Promise<void> {
  await httpClient.delete(itemPath(itemId))
}

/** The 409 body of a duplicate-institution exchange, or `null` for any other error. */
export function duplicateConflict(err: unknown): DuplicateConflict | null {
  if (!(err instanceof HttpError) || err.status !== 409) return null
  const data = err.data
  if (typeof data !== 'object' || data === null) return null
  const { message, existing } = data as { message?: unknown; existing?: unknown }
  if (typeof message !== 'string' || typeof existing !== 'object' || existing === null) return null
  const { itemId, institutionName } = existing as { itemId?: unknown; institutionName?: unknown }
  if (typeof itemId !== 'string') return null
  return {
    message,
    existing: { itemId, institutionName: typeof institutionName === 'string' ? institutionName : null },
  }
}

/**
 * Whether a `GET /plaid/items` failure means this stack has no linking API at all: the dev stack
 * deploys no `/plaid` routes, so API Gateway answers 403 (or 404). Callers hide Link, Reconnect and
 * Remove instead of showing an error. Every other failure is a real error.
 */
export function isLinkingUnavailable(err: unknown): boolean {
  return err instanceof HttpError && (err.status === 403 || err.status === 404)
}
