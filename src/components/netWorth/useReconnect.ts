import { createSignal, flush, onCleanup } from 'solid-js'
import { useQueryClient } from '@tanstack/solid-query'
import { invalidateAfterPlaidChange } from '@api/plaid/plaidInvalidation'
import { useCreateUpdateToken } from '@api/plaid/usePlaidMutations'
import { openPlaidLink, type OpenPlaidLinkOptions } from '@utils/loadPlaidLink'

export type Reconnect = {
  reconnect: (itemId: string) => void
  /** From the update-token request until Plaid Link calls back. */
  isPending: () => boolean
  error: () => unknown
  /** The Item whose update-mode Link last succeeded. */
  reconnectedItemId: () => string | null
}

/**
 * Update-mode Link for a linked Item: fetch an update token, then open Plaid Link with it.
 * Success needs no exchange (the Item and its access token are unchanged), so it only
 * invalidates the Plaid queries.
 *
 * `reconnect` is a no-op while one is in progress, so only one flow runs at a time: a second
 * `openPlaidLink` would supersede the open one (whose `onExit` then fires once). Callers disable
 * their buttons on `isPending` too. `openLink` is a seam for tests and Storybook.
 */
export function useReconnect(
  openLink: (opts: OpenPlaidLinkOptions) => Promise<void> = openPlaidLink,
): Reconnect {
  const queryClient = useQueryClient()
  const updateToken = useCreateUpdateToken()

  const [busy, setBusy] = createSignal(false)
  const [openError, setOpenError] = createSignal<unknown>(null)
  const [reconnectedItemId, setReconnectedItemId] = createSignal<string | null>(null)

  /** Bumped on unmount so a late Plaid callback writes nothing. */
  let attempt = 0
  onCleanup(() => {
    attempt += 1
  })

  function reconnect(itemId: string) {
    if (busy() || updateToken.isPending) return
    setBusy(true)
    setOpenError(null)
    setReconnectedItemId(null)
    // Commit these before `mutate()`: under Solid 2 a write still queued when the mutation goes
    // pending is held until it settles, so the buttons would stay enabled through the request.
    flush()
    const mine = attempt
    const current = () => mine === attempt
    void updateToken.mutate(itemId).then(
      (token) =>
        openLink({
          token,
          onSuccess: () => {
            if (!current()) return
            setBusy(false)
            setReconnectedItemId(itemId)
            void invalidateAfterPlaidChange(queryClient)
          },
          onExit: () => {
            if (current()) setBusy(false)
          },
        }).catch((err: unknown) => {
          if (!current()) return
          setOpenError(err)
          setBusy(false)
        }),
      // The error is on `updateToken.error`.
      () => {
        if (current()) setBusy(false)
      },
    )
  }

  return {
    reconnect,
    isPending: () => busy() || updateToken.isPending,
    error: () => (updateToken.isError && updateToken.error) || openError(),
    reconnectedItemId,
  }
}
