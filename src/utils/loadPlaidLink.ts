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
let currentHandler: PlaidHandler | null = null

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

export async function openPlaidLink({ token, onSuccess, onExit }: OpenPlaidLinkOptions): Promise<void> {
  const plaid = await loadScript()
  currentHandler?.destroy()
  currentHandler = plaid.create({
    token,
    onSuccess: (publicToken, metadata) =>
      onSuccess(publicToken, metadata.institution?.institution_id ?? null),
    onExit: () => onExit(),
  })
  currentHandler.open()
}

/** Test-only: forget the memoised script load and the live handler. */
export function resetPlaidLinkLoaderForTests(): void {
  scriptPromise = null
  currentHandler = null
}
