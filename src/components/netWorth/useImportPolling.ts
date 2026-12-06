import { createEffect, createSignal } from 'solid-js'
import { useQueryClient } from '@tanstack/solid-query'
import { fetchFinancialAccounts } from '@api/netWorth/fetchFinancialAccounts'
import { queryKeys } from '@api/queryKeys'

export type ImportStatus = 'idle' | 'importing' | 'done' | 'timed_out'

/**
 * After a link, refetch `/financial-accounts` until an account of the new Item shows up.
 *
 * The match is by `itemId`, never by institution name: Plaid may return no name, and a
 * second Item at the same bank would match the old one's accounts. Polling stops on a
 * match (`done`), at the cap (`timed_out`), when `itemId` goes back to `null`, and on
 * unmount. Each fetch goes through the shared `financialAccounts` cache entry, so the
 * net-worth page updates from the same response.
 */
export function useImportPolling(
  itemId: () => string | null,
  opts: { intervalMs?: number; capMs?: number } = {},
): () => ImportStatus {
  const queryClient = useQueryClient()
  const [status, setStatus] = createSignal<ImportStatus>('idle')

  createEffect(itemId, (id) => {
    if (!id) {
      setStatus('idle')
      return
    }
    setStatus('importing')
    // Read per run, so getter-backed options (component props) apply to the next link.
    const intervalMs = opts.intervalMs ?? 3000
    const capMs = opts.capMs ?? 60_000
    let stopped = false
    let inFlight = false

    const stop = (final: ImportStatus) => {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      clearTimeout(cap)
      setStatus(final)
    }

    const check = () => {
      if (stopped || inFlight) return
      inFlight = true
      void queryClient
        .fetchQuery({ queryKey: queryKeys.financialAccounts, queryFn: fetchFinancialAccounts, staleTime: 0 })
        .then(
          (accounts) => {
            if (accounts.some((a) => a.itemId === id)) stop('done')
          },
          // A failed poll is not fatal: the next tick tries again until the cap.
          () => undefined,
        )
        .finally(() => {
          inFlight = false
        })
    }

    const timer = setInterval(check, intervalMs)
    const cap = setTimeout(() => stop('timed_out'), capMs)
    check()

    return () => {
      stopped = true
      clearInterval(timer)
      clearTimeout(cap)
    }
  })

  return status
}
