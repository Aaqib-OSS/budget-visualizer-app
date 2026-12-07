import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js'
import { useQuery } from '@tanstack/solid-query'
import { fetchFinancialAccounts } from '@api/netWorth/fetchFinancialAccounts'
import { fetchLiabilities } from '@api/netWorth/fetchLiabilities'
import { fetchNetWorth } from '@api/netWorth/fetchNetWorth'
import { queryFlag } from '@api/helpers/queryFlag'
import { settledData } from '@api/helpers/settledData'
import { fetchPlaidItems, isLinkingUnavailable } from '@api/plaid/plaidApi'
import { queryKeys } from '@api/queryKeys'
import { extractApiErrorMessage } from '@api/extractApiErrorMessage'
import NetWorthChart from '@charts/NetWorthChart'
import { Alert, AlertDescription } from '@components/ui/alert'
import { Button } from '@components/ui/button'
import { Skeleton } from '@components/ui/skeleton'
import { WarningTriangleIcon } from '@shared/icons'
import { authState } from '@stores/authStore'
import type { Liability } from '@types'
import { formatUsd, formatUsdAbs } from '@utils/formatUsd'
import AccountList from './AccountList'
import AddLoanDialog from './AddLoanDialog'
import DeleteLoanDialog from './DeleteLoanDialog'
import EditLoanDetailsDialog from './EditLoanDetailsDialog'
import ItemWarningRow from './ItemWarningRow'
import LinkAccountDialog from './LinkAccountDialog'
import LinkedBanksList from './LinkedBanksList'
import ManualLoanMenu, { type ManualLoanAction } from './ManualLoanMenu'
import UploadHistoryDialog from './UploadHistoryDialog'
import { changeSince, groupAccounts, itemWarnings, netWorthRange } from './netWorthPageUtils'

/**
 * Admins also get Link account (header, or in the empty state) and the linked-banks list with
 * Reconnect and Remove. The list renders the per-Item warnings itself, each login-needed one with
 * a Reconnect, so for admins the page's own warning list is hidden; otherwise every warning would
 * show twice. The admin check is UX only: the backend enforces it with a 403.
 *
 * A stack without the linking API (the dev stack deploys no `/plaid` routes) answers
 * `GET /plaid/items` with 403 or 404. Then linking is "not available in this environment": a muted
 * note replaces Link account and the linked-banks list, and the page shows the warnings itself.
 * The 4xx is never retried (`shouldRetryQuery`).
 *
 * Every user can add manual loans (debts Plaid can't reach, such as Aidvantage federal loans):
 * Add loan in the header, then a ⋯ menu on each manual Debts row for Upload history, Edit details
 * and Delete. Only one loan dialog is open at a time, so one signal says which and for what loan.
 *
 * `isAdmin` overrides the role check for Storybook; the app leaves it unset.
 */
export default function NetWorthPage(props: { isAdmin?: boolean }) {
  const isAdmin = () => props.isAdmin ?? authState.user.role === 'admin'
  const [linkOpen, setLinkOpen] = createSignal(false)
  const [addLoanOpen, setAddLoanOpen] = createSignal(false)
  const [loanDialog, setLoanDialog] = createSignal<{
    action: ManualLoanAction
    account: { id: number; name: string }
  } | null>(null)
  const closeLoanDialog = (open: boolean) => {
    if (!open) setLoanDialog(null)
  }
  const range = netWorthRange()
  const pointsQuery = useQuery(() => ({
    queryKey: queryKeys.netWorth.range(range.from, range.to),
    queryFn: () => fetchNetWorth(range),
  }))
  const accountsQuery = useQuery(() => ({
    queryKey: queryKeys.financialAccounts,
    queryFn: fetchFinancialAccounts,
  }))
  const liabilitiesQuery = useQuery(() => ({
    queryKey: queryKeys.liabilities,
    queryFn: fetchLiabilities,
  }))
  // Shared with LinkedBanksList and the dialog (same key): one request decides availability.
  const plaidItemsQuery = useQuery(() => ({
    queryKey: queryKeys.plaidItems,
    queryFn: fetchPlaidItems,
    enabled: isAdmin(),
  }))
  /** Admin, on a stack that serves the linking API (or has not answered yet). */
  const canLink = () => isAdmin() && !(plaidItemsQuery.isError && isLinkingUnavailable(plaidItemsQuery.error))

  const points = () => settledData(pointsQuery) ?? []
  const groups = createMemo(() => groupAccounts(settledData(accountsQuery) ?? []))
  const warnings = createMemo(() => itemWarnings(settledData(accountsQuery) ?? []))
  const liabilitiesByAccountId = createMemo(
    () => new Map<number, Liability>((settledData(liabilitiesQuery) ?? []).map((l) => [l.accountId, l])),
  )
  // The backend emits a continuous daily series, so when a base point exists it is exactly 30
  // days back; that is why the label below can always say "30 days ago".
  const change = createMemo(() => changeSince(points(), 30))
  const latest = () => points().at(-1)
  const hasAccounts = () => {
    const g = groups()
    return g.assets.length + g.debts.length + g.excluded.length > 0
  }
  const showEmptyState = () => accountsQuery.isSuccess && pointsQuery.isSuccess && !hasAccounts()
  const isPending = () => pointsQuery.isPending || accountsQuery.isPending
  const error = () => {
    if (pointsQuery.isError) return pointsQuery.error
    if (accountsQuery.isError) return accountsQuery.error
    return null
  }

  const linkButton = () => (
    <Button size="sm" onClick={() => setLinkOpen(true)} data-testid="net-worth-link-account">
      Link account
    </Button>
  )

  return (
    <div class="flex flex-col gap-6" data-testid="net-worth-page">
      <header>
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-foreground mt-0 mb-1 text-2xl font-semibold">Net worth</h2>
          <div class="flex items-center gap-2">
            {/* The empty state carries its own button, so the header's stays out of it. */}
            <Show when={canLink() && !showEmptyState()}>{linkButton()}</Show>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAddLoanOpen(true)}
              data-testid="net-worth-add-loan"
            >
              Add loan
            </Button>
          </div>
        </div>
        <Show when={latest()}>
          {(p) => (
            <p class="text-foreground m-0 text-3xl font-semibold tabular-nums" data-testid="net-worth-total">
              {formatUsd(p().netWorth)}
            </p>
          )}
        </Show>
        <Show when={change()}>
          {(c) => (
            <p class="text-muted-foreground m-0 text-sm" data-testid="net-worth-change">
              <span aria-hidden="true">{c().amount >= 0 ? '▲' : '▼'}</span>
              <span class="sr-only">{c().amount >= 0 ? 'up' : 'down'}</span> {formatUsdAbs(c().amount)} since
              30 days ago
            </p>
          )}
        </Show>
      </header>

      <Show when={error()}>
        {(e) => (
          <Alert variant="destructive" data-testid="net-worth-load-error">
            <WarningTriangleIcon class="size-4" />
            <AlertDescription>Could not load net worth: {extractApiErrorMessage(e())}</AlertDescription>
          </Alert>
        )}
      </Show>

      <Show when={isPending()}>
        <output class="block" aria-busy="true" aria-label="Loading net worth" data-testid="net-worth-loading">
          <Skeleton class="h-64" />
        </output>
      </Show>

      <Show when={!canLink() && warnings().length > 0}>
        <output class="block" data-testid="net-worth-warnings">
          <ul class="m-0 flex list-none flex-col gap-1 p-0">
            <For each={warnings()}>{(w) => <ItemWarningRow warning={w} />}</For>
          </ul>
        </output>
      </Show>

      {/* The chart needs only the points query, so a /financial-accounts failure does not hide it.
          With accounts loaded and none present it stays hidden (empty state below). */}
      <Show when={pointsQuery.isSuccess && points().length > 0 && (accountsQuery.isError || hasAccounts())}>
        <NetWorthChart points={points()} dataTestId="net-worth-chart" />
      </Show>

      <Show when={accountsQuery.isSuccess && pointsQuery.isSuccess}>
        <Show
          when={hasAccounts()}
          fallback={
            <div class="flex flex-col items-start gap-2" data-testid="net-worth-empty-state">
              <p class="text-muted-foreground m-0 text-sm">
                No linked accounts yet.{canLink() ? ' Use Link account to add one.' : ''}
              </p>
              <Show when={canLink()}>{linkButton()}</Show>
            </div>
          }
        >
          <div class="grid gap-6 md:grid-cols-2">
            <AccountList
              title="Assets"
              accounts={groups().assets}
              liabilitiesByAccountId={liabilitiesByAccountId()}
              testId="net-worth-assets"
            />
            <div class="flex flex-col gap-2">
              <AccountList
                title="Debts"
                accounts={groups().debts}
                liabilitiesByAccountId={liabilitiesByAccountId()}
                testId="net-worth-debts"
                isDebt
                rowActions={(a) =>
                  a.source === 'manual' ? (
                    <ManualLoanMenu
                      account={a}
                      onAction={(action) => setLoanDialog({ action, account: { id: a.id, name: a.name } })}
                    />
                  ) : undefined
                }
              />
              {/* Non-blocking: the accounts still render, only the APRs are missing. */}
              <Show when={liabilitiesQuery.isError}>
                <p class="text-muted-foreground m-0 text-xs" data-testid="net-worth-liabilities-error">
                  Interest rates unavailable
                </p>
              </Show>
            </div>
          </div>
          <Show when={groups().excluded.length > 0}>
            <section data-testid="net-worth-not-counted" aria-label="Not counted">
              <h3 class="text-foreground mt-0 mb-1 text-sm font-semibold">Not counted</h3>
              <p class="text-muted-foreground m-0 text-xs">
                Listed but left out of the totals (non-USD or another account type); never converted.
              </p>
              <ul class="text-muted-foreground mt-1 mb-0 text-sm">
                <For each={groups().excluded}>
                  {(a) => (
                    <li>
                      {a.name} ({a.isoCurrencyCode ?? a.type})
                    </li>
                  )}
                </For>
              </ul>
            </section>
          </Show>
        </Show>
      </Show>

      {/* Outside the accounts Show: a just-linked bank with no accounts yet still lists here, and
          the dialog stays mounted while its import makes the empty state give way to accounts. */}
      <Show when={canLink()}>
        <LinkedBanksList warnings={warnings()} />
        <LinkAccountDialog open={linkOpen()} onOpenChange={setLinkOpen} />
      </Show>
      <AddLoanDialog
        open={addLoanOpen()}
        onOpenChange={setAddLoanOpen}
        onCreated={(account) => setLoanDialog({ action: 'upload', account })}
      />
      <Show when={loanDialog()}>
        {(d) => (
          <Switch>
            <Match when={d().action === 'upload'}>
              <UploadHistoryDialog account={d().account} open onOpenChange={closeLoanDialog} />
            </Match>
            <Match when={d().action === 'details'}>
              <EditLoanDetailsDialog
                account={d().account}
                liability={liabilitiesByAccountId().get(d().account.id)}
                detailsReady={liabilitiesQuery.isSuccess && !queryFlag(liabilitiesQuery, 'isFetching')}
                open
                onOpenChange={closeLoanDialog}
              />
            </Match>
            <Match when={d().action === 'delete'}>
              <DeleteLoanDialog account={d().account} open onOpenChange={closeLoanDialog} />
            </Match>
          </Switch>
        )}
      </Show>
      <Show when={isAdmin() && !canLink()}>
        <p class="text-muted-foreground m-0 text-sm" data-testid="net-worth-linking-unavailable">
          Linking isn't available in this environment.
        </p>
      </Show>
    </div>
  )
}
