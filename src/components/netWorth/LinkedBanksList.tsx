import { createSignal, For, Show } from 'solid-js'
import { useQuery } from '@tanstack/solid-query'
import { settledData } from '@api/helpers/settledData'
import { fetchPlaidItems } from '@api/plaid/plaidApi'
import { queryKeys } from '@api/queryKeys'
import ApiErrorAlert from '@components/shared/ApiErrorAlert'
import { Button } from '@components/ui/button'
import { Skeleton } from '@components/ui/skeleton'
import type { LinkedItem } from '@types'
import { openPlaidLink, type OpenPlaidLinkOptions } from '@utils/loadPlaidLink'
import type { JSX } from '@solidjs/web'
import ItemWarningRow from './ItemWarningRow'
import type { ItemWarning } from './netWorthPageUtils'
import RemoveBankDialog from './RemoveBankDialog'
import { useReconnect } from './useReconnect'

const RECONNECTED_MESSAGE = 'Reconnected — status updates after the next sync'

/**
 * The linked banks (Plaid Items), each with Reconnect (update-mode Link) and Remove. Rows come
 * from `/plaid/items`, so a bank with no accounts yet still appears.
 *
 * `warnings` (from `itemWarnings`) render above the rows; a login-needed one gets its own
 * Reconnect. Every Reconnect and Remove shares one `useReconnect`, so all of them are disabled
 * while any reconnect is in flight or Plaid is open, so only one flow runs at a time (a second
 * `openPlaidLink` would supersede the open one). Reconnect uses no dialog, so no modal layer sits
 * over Plaid's iframe.
 *
 * `openLink` is a seam for tests and Storybook; the app uses the default.
 */
export default function LinkedBanksList(props: {
  warnings?: ItemWarning[]
  openLink?: (opts: OpenPlaidLinkOptions) => Promise<void>
}): JSX.Element {
  const reconnect = useReconnect((opts) => (props.openLink ?? openPlaidLink)(opts))
  const itemsQuery = useQuery(() => ({
    queryKey: queryKeys.plaidItems,
    queryFn: fetchPlaidItems,
  }))
  const items = () => settledData(itemsQuery) ?? []
  const warnings = () => props.warnings ?? []

  const [removing, setRemoving] = createSignal<LinkedItem | null>(null)

  return (
    <section class="flex flex-col gap-3" aria-label="Linked banks" data-testid="linked-banks">
      <h3 class="text-foreground m-0 text-sm font-semibold">Linked banks</h3>

      <Show when={warnings().length > 0}>
        <output class="block" data-testid="linked-banks-warnings">
          <ul class="m-0 flex list-none flex-col gap-1 p-0">
            <For each={warnings()}>
              {(w) => (
                <ItemWarningRow
                  warning={w}
                  onReconnect={reconnect.reconnect}
                  reconnectDisabled={reconnect.isPending()}
                />
              )}
            </For>
          </ul>
        </output>
      </Show>

      <ApiErrorAlert
        error={reconnect.error()}
        title="Couldn't reconnect bank"
        dataTestId="linked-banks-reconnect-error"
      />
      <ApiErrorAlert
        error={itemsQuery.isError && itemsQuery.error}
        title="Couldn't load linked banks"
        dataTestId="linked-banks-load-error"
      />

      <Show when={itemsQuery.isPending}>
        <output class="block" aria-busy="true" aria-label="Loading linked banks">
          <Skeleton class="h-10" />
        </output>
      </Show>

      <Show when={itemsQuery.isSuccess && items().length === 0}>
        <p class="text-muted-foreground m-0 text-sm" data-testid="linked-banks-empty">
          No banks linked yet.
        </p>
      </Show>

      <Show when={items().length > 0}>
        <ul class="m-0 flex list-none flex-col gap-2 p-0">
          <For each={items()}>
            {(item) => (
              <li
                class="border-border flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
                data-testid={`linked-bank-${item.itemId}`}
              >
                <span class="text-foreground grow text-sm font-medium">
                  {item.institutionName ?? 'Unnamed bank'}
                </span>
                <Show when={reconnect.reconnectedItemId() === item.itemId}>
                  <output class="text-muted-foreground basis-full text-xs sm:order-last">
                    {RECONNECTED_MESSAGE}
                  </output>
                </Show>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={reconnect.isPending()}
                  onClick={() => reconnect.reconnect(item.itemId)}
                  data-testid={`linked-bank-reconnect-${item.itemId}`}
                >
                  Reconnect
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={reconnect.isPending()}
                  onClick={() => setRemoving(item)}
                  data-testid={`linked-bank-remove-${item.itemId}`}
                >
                  Remove
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <Show when={removing()}>
        {(r) => (
          <RemoveBankDialog
            itemId={r().itemId}
            institutionName={r().institutionName}
            open
            onOpenChange={(open) => {
              if (!open) setRemoving(null)
            }}
          />
        )}
      </Show>
    </section>
  )
}
