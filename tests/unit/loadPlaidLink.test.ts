import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openPlaidLink, resetPlaidLinkLoaderForTests } from '@utils/loadPlaidLink'

const SCRIPT_SRC = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'

type PlaidConfig = {
  token: string
  onSuccess: (
    publicToken: string,
    metadata: { institution: { institution_id: string; name: string } | null },
  ) => void
  onExit: (err: unknown, metadata: unknown) => void
}

function plaidScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>('script')).filter(
    (s) => s.src === SCRIPT_SRC,
  )
}

function installPlaidDouble() {
  const open = vi.fn()
  const destroy = vi.fn()
  const create = vi.fn<(config: PlaidConfig) => { open: () => void; destroy: () => void }>(() => ({
    open,
    destroy,
  }))
  ;(window as unknown as { Plaid: unknown }).Plaid = { create }
  return { create, open, destroy }
}

const opts = { token: 'link-sandbox-1', onSuccess: vi.fn(), onExit: vi.fn() }

describe('openPlaidLink', () => {
  beforeEach(() => {
    resetPlaidLinkLoaderForTests()
    plaidScripts().forEach((s) => s.remove())
    delete (window as unknown as { Plaid?: unknown }).Plaid
    opts.onSuccess.mockReset()
    opts.onExit.mockReset()
  })
  afterEach(() => {
    plaidScripts().forEach((s) => s.remove())
    delete (window as unknown as { Plaid?: unknown }).Plaid
  })

  it('injects the script once across two calls', async () => {
    const double = installPlaidDouble()
    const first = openPlaidLink(opts)
    const second = openPlaidLink(opts)
    expect(plaidScripts()).toHaveLength(1)
    plaidScripts()[0]!.dispatchEvent(new Event('load'))
    await Promise.all([first, second])
    expect(plaidScripts()).toHaveLength(1)
    expect(double.create).toHaveBeenCalledTimes(2)
    expect(double.open).toHaveBeenCalledTimes(2)
    expect(double.destroy).toHaveBeenCalledTimes(1)
  })

  it('rejects when the script fails to load and a later call retries', async () => {
    const failed = openPlaidLink(opts)
    plaidScripts()[0]!.dispatchEvent(new Event('error'))
    await expect(failed).rejects.toThrow()
    expect(plaidScripts()).toHaveLength(0)

    const double = installPlaidDouble()
    const retry = openPlaidLink(opts)
    expect(plaidScripts()).toHaveLength(1)
    plaidScripts()[0]!.dispatchEvent(new Event('load'))
    await retry
    expect(double.open).toHaveBeenCalledTimes(1)
  })

  it('passes institution_id from metadata to onSuccess', async () => {
    const double = installPlaidDouble()
    const p = openPlaidLink(opts)
    plaidScripts()[0]!.dispatchEvent(new Event('load'))
    await p
    const config = double.create.mock.calls[0]![0]
    expect(config.token).toBe('link-sandbox-1')
    config.onSuccess('public-sandbox-x', {
      institution: { institution_id: 'ins_109508', name: 'First Platypus' },
    })
    expect(opts.onSuccess).toHaveBeenLastCalledWith('public-sandbox-x', 'ins_109508')
    config.onSuccess('public-sandbox-y', { institution: null })
    expect(opts.onSuccess).toHaveBeenLastCalledWith('public-sandbox-y', null)
    config.onExit(null, {})
    expect(opts.onExit).toHaveBeenCalledTimes(1)
  })
})
