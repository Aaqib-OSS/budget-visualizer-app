import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@api/httpClient', () => ({
  httpClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}))

import { httpClient } from '@api/httpClient'
import { HttpError } from '@api/HttpError'
import {
  createLinkToken,
  createUpdateToken,
  discardPublicToken,
  duplicateConflict,
  exchangePublicToken,
  fetchPlaidItems,
  isLinkingUnavailable,
  removePlaidItem,
} from '@api/plaid/plaidApi'

const get = vi.mocked(httpClient.get)
const post = vi.mocked(httpClient.post)
const del = vi.mocked(httpClient.delete)

describe('plaidApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fetchPlaidItems GETs /plaid/items and unwraps items', async () => {
    const items = [{ itemId: 'i1', institutionId: 'ins_1', institutionName: 'Bank' }]
    get.mockResolvedValue({ data: { items } })
    await expect(fetchPlaidItems()).resolves.toBe(items)
    expect(get).toHaveBeenCalledWith('/plaid/items')
  })

  it('createLinkToken POSTs /plaid/link-token and returns the token', async () => {
    post.mockResolvedValue({ data: { linkToken: 'link-1' } })
    await expect(createLinkToken({ product: 'investments', also: 'liabilities' })).resolves.toBe('link-1')
    expect(post).toHaveBeenCalledWith('/plaid/link-token', { product: 'investments', also: 'liabilities' })
  })

  it('exchangePublicToken POSTs /plaid/items with the body', async () => {
    const result = { itemId: 'i1', institutionName: 'Bank', synced: true }
    post.mockResolvedValue({ data: result })
    const body = { publicToken: 'pt', institutionId: 'ins_1', allowDuplicate: false }
    await expect(exchangePublicToken(body)).resolves.toBe(result)
    expect(post).toHaveBeenCalledWith('/plaid/items', body)
  })

  it('discardPublicToken POSTs /plaid/items/discard', async () => {
    post.mockResolvedValue({ data: { ok: true } })
    await expect(discardPublicToken('pt')).resolves.toBeUndefined()
    expect(post).toHaveBeenCalledWith('/plaid/items/discard', { publicToken: 'pt' })
  })

  it('createUpdateToken POSTs the encoded update-token path', async () => {
    post.mockResolvedValue({ data: { linkToken: 'link-2' } })
    await expect(createUpdateToken('a/b c')).resolves.toBe('link-2')
    expect(post).toHaveBeenCalledWith('/plaid/items/a%2Fb%20c/update-token')
  })

  it('removePlaidItem DELETEs the encoded item path', async () => {
    del.mockResolvedValue({ data: { ok: true } })
    await expect(removePlaidItem('a/b c')).resolves.toBeUndefined()
    expect(del).toHaveBeenCalledWith('/plaid/items/a%2Fb%20c')
  })
})

describe('duplicateConflict', () => {
  const body = { message: 'dup', existing: { itemId: 'i1', institutionName: 'Bank' } }
  const err = (status: number | undefined, data: unknown) =>
    new HttpError({ method: 'POST', url: '/plaid/items', status, data })

  it('returns the body for a 409', () => {
    expect(duplicateConflict(err(409, body))).toEqual(body)
  })

  it('returns null for a 500', () => {
    expect(duplicateConflict(err(500, body))).toBeNull()
  })

  it('returns null for a non-HttpError and for a malformed 409 body', () => {
    expect(duplicateConflict(new Error('x'))).toBeNull()
    expect(duplicateConflict(err(409, 'text'))).toBeNull()
    expect(duplicateConflict(err(409, { message: 'dup' }))).toBeNull()
  })
})

describe('isLinkingUnavailable', () => {
  const err = (status: number | undefined) =>
    new HttpError({ method: 'GET', url: '/plaid/items', status, data: { message: 'x' } })

  it('is true for a 403 or 404 (a stack without the /plaid routes)', () => {
    expect(isLinkingUnavailable(err(403))).toBe(true)
    expect(isLinkingUnavailable(err(404))).toBe(true)
  })

  it('is false for other statuses, a transport failure, a non-HttpError and no error', () => {
    for (const status of [400, 401, 500, 502, undefined])
      expect(isLinkingUnavailable(err(status))).toBe(false)
    expect(isLinkingUnavailable(new Error('x'))).toBe(false)
    expect(isLinkingUnavailable(null)).toBe(false)
  })
})
