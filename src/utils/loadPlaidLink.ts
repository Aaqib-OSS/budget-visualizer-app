/**
 * On-demand loader for Plaid Link. The script is injected only when the admin
 * clicks Link (never on page load) — it runs on the origin that holds the
 * bearer token, so it is kept off every other code path. The matching CSP
 * allowance lives in `csp.node.ts`.
 */
const PLAID_LINK_SRC = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'

type PlaidMetadata = { institution?: { institution_id: string; name: string } | null }

type PlaidHandler = { open: () => void; destroy: () => void }

type PlaidCreateConfig = {
  token: string
  onSuccess: (publicToken: string, metadata: PlaidMetadata) => void
  onExit: (err: unknown, metadata: unknown) => void
}

type PlaidGlobal = { create: (config: PlaidCreateConfig) => PlaidHandler }

type PlaidWindow = Window & { Plaid?: PlaidGlobal }

export type OpenPlaidLinkOptions = {
  token: string
  onSuccess: (publicToken: string, institutionId: string | null) => void
  onExit: () => void
}

let scriptPromise: Promise<PlaidGlobal> | null = null

/**
 * The live Link flow: how to unwind it if a later call supersedes it (its caller gets `onExit`),
 * and how to close it for a caller that is going away (no callback at all).
 */
let current: { supersede: () => void; close: () => void } | null = null

function loadScript(): Promise<PlaidGlobal> {
  scriptPromise ??= new Promise<PlaidGlobal>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = PLAID_LINK_SRC
    script.async = true
    script.addEventListener('load', () => {
      const plaid = (window as PlaidWindow).Plaid
      if (plaid) {
        resolve(plaid)
      } else {
        script.remove()
        scriptPromise = null
        reject(new Error('Plaid Link loaded but window.Plaid is undefined'))
      }
    })
    script.addEventListener('error', () => {
      // Drop the tag and the memo so a later click retries from scratch.
      script.remove()
      scriptPromise = null
      reject(new Error('Failed to load Plaid Link'))
    })
    document.head.appendChild(script)
  })
  return scriptPromise
}

/**
 * Open Plaid Link. Only one handler lives at a time: a second call destroys the first. Before
 * that, the superseded flow gets its `onExit` (once, and only if Plaid had not already called
 * back), so its caller unwinds instead of waiting forever with its buttons disabled. Any later
 * callback from the destroyed handler is dropped.
 */
export async function openPlaidLink({ token, onSuccess, onExit }: OpenPlaidLinkOptions): Promise<void> {
  const plaid = await loadScript()
  current?.supersede()
  current = null

  /** Set once Plaid calls back or a later call supersedes this flow; later callbacks are dropped. */
  let finished = false
  let superseded = false
  const handler = plaid.create({
    token,
    onSuccess: (publicToken, metadata) => {
      if (superseded) return
      finished = true
      onSuccess(publicToken, metadata.institution?.institution_id ?? null)
    },
    onExit: () => {
      if (superseded) return
      finished = true
      onExit()
    },
  })
  current = {
    supersede: () => {
      superseded = true
      if (!finished) {
        finished = true
        onExit()
      }
      handler.destroy()
    },
    close: () => {
      superseded = true
      finished = true
      handler.destroy()
    },
  }
  handler.open()
}

/**
 * Close the live Link flow, if any, for a caller that is unmounting: destroys the handler and drops
 * every later callback, without calling `onExit` (its owner is gone). Callers must only close a
 * flow they opened.
 */
export function closePlaidLink(): void {
  current?.close()
  current = null
}

/** Test-only: forget the memoised script load and the live handler. */
export function resetPlaidLinkLoaderForTests(): void {
  scriptPromise = null
  current = null
}
