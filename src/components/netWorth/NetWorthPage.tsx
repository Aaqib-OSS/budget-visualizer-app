import { createMemo, For, Show } from 'solid-js'
import { useQuery } from '@tanstack/solid-query'
import { fetchFinancialAccounts } from '@api/netWorth/fetchFinancialAccounts'
import { fetchLiabilities } from '@api/netWorth/fetchLiabilities'
import { fetchNetWorth } from '@api/netWorth/fetchNetWorth'
import { settledData } from '@api/helpers/settledData'
import { queryKeys } from '@api/queryKeys'
import { extractApiErrorMessage } from '@api/extractApiErrorMessage'
import NetWorthChart from '@charts/NetWorthChart'
import { Alert, AlertDescription } from '@components/ui/alert'
import { Skeleton } from '@components/ui/skeleton'
import { WarningTriangleIcon } from '@shared/icons'
import type { FinancialAccount, Liability } from '@types'
import { formatUsd, formatUsdAbs } from '@utils/formatUsd'
import AccountList from './AccountList'
import { changeSince, groupAccounts, netWorthRange } from './netWorthPageUtils'

/**
 * One warning per Item (not per account): one per institution and error code.
 *
 * "Since" is the latest `latestBalanceDate` in the group (the as-of date of the last successful
 * snapshot, a New York calendar day), not `lastSyncedAt`: the backend also advances that for
 * the error file the fetcher writes each day for a broken Item, so it would always read today.
 */
function itemWarnings(accounts: FinancialAccount[]): string[] {
  // Accounts carry no Item id, so two separate Items at one institution with the same error
  // code collapse into a single row here.
  const groups = new Map<string, { institution: string; code: string; since: string | null }>()
  for (const a of accounts) {
    if (a.itemStatus !== 'error') continue
    const code = a.itemError?.code ?? 'unknown'
    const institution = a.institutionName ?? 'Linked institution'
    const key = `${institution}|${code}`
    const g = groups.get(key) ?? { institution, code, since: null }
    // YYYY-MM-DD strings sort chronologically.
    if (a.latestBalanceDate && (!g.since || a.latestBalanceDate > g.since)) g.since = a.latestBalanceDate
    groups.set(key, g)
  }
  return [...groups.values()].map(({ institution, code, since }) => {
    if (code !== 'ITEM_LOGIN_REQUIRED') return `${institution}: sync failed (${code})`
    const sinceNote = since ? ` (since ${since})` : ''
    return `${institution}: login needed${sinceNote}`
  })
}

export default function NetWorthPage() {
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
  const isPending = () => pointsQuery.isPending || accountsQuery.isPending
  const error = () => {
    if (pointsQuery.isError) return pointsQuery.error
    if (accountsQuery.isError) return accountsQuery.error
    return null
  }

  return (
    <div class="flex flex-col gap-6" data-testid="net-worth-page">
      <header>
        <h2 class="text-foreground mt-0 mb-1 text-2xl font-semibold">Net worth</h2>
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

      <Show when={warnings().length > 0}>
        <output class="block" data-testid="net-worth-warnings">
          <ul class="m-0 flex list-none flex-col gap-1 p-0">
            <For each={warnings()}>
              {(w) => (
                <li class="text-caution-foreground text-sm font-medium">
                  <span aria-hidden="true">⚠</span> {w}
                </li>
              )}
            </For>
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
            <p class="text-muted-foreground m-0 text-sm" data-testid="net-worth-empty-state">
              No linked accounts yet. Run <code>bun run plaid:link</code> in resourceQuerier to add one.
            </p>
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
    </div>
  )
}
