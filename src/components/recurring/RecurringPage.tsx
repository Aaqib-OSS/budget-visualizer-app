import { createMemo, Show } from 'solid-js'
import { useMutation, useQuery, useQueryClient } from '@tanstack/solid-query'
import { fetchRecurringSeries } from '@api/recurring/fetchRecurringSeries'
import { refreshRecurringSeries } from '@api/recurring/refreshRecurringSeries'
import { extractApiErrorMessage } from '@api/extractApiErrorMessage'
import { mutationKeys, queryKeys } from '@api/queryKeys'
import { RefreshCwIcon, WarningTriangleIcon } from '@shared/icons'
import { Alert, AlertDescription } from '@components/ui/alert'
import { Button } from '@components/ui/button'
import { Card, CardContent } from '@components/ui/card'
import { Skeleton } from '@components/ui/skeleton'
import RecurringCategoryBreakdown from './RecurringCategoryBreakdown'
import RecurringStatCards from './RecurringStatCards'
import RecurringTable from './RecurringTable'
import RecurringTriageLane from './RecurringTriageLane'
import {
  describeScanAge,
  formatScanTimestamp,
  isScanStale,
  latestDetectedAt,
  seriesTotals,
  todayIso,
} from './recurringPageUtils'
import { settledData } from '@api/helpers/settledData'

/**
 * The shared destructive Alert only tints its text, on the card colour, with the default 10% border,
 * which in light mode reads as red text in an empty box. This page raises it with the `negative`
 * tokens (a tinted surface and a visible border, readable in both themes). Applied here rather than
 * in `ui/alert.tsx` so the other features that use that variant are untouched.
 */
const ERROR_ALERT_CLASS =
  'border-negative bg-negative-muted text-negative-emphasis *:data-[slot=alert-description]:text-negative-emphasis'

/**
 * Recurring-payments audit page: header, stat band, and the mount points for the triage lane,
 * series table and category breakdown (Tasks 12-14).
 *
 * Two clocks, on purpose. `status` (and so the "late" state) is a snapshot from the last
 * server-side scan, whereas stopped-recency decays live. Between scans a series that fell
 * overdue is not flagged. That is only acceptable because the page says so: the header leads
 * with the last-scanned time and a primary Rescan button, and the stat band repeats the caveat.
 */
export default function RecurringPage() {
  const queryClient = useQueryClient()

  // Dismissed series must be fetched: the backend omits them by default, but dismissal only
  // silences the triage lane. Burn, savings and the Active / Stopped counts describe what the user
  // still pays, so they need every series. (`minConfidence`, if ever added, is a 0..1 fraction.)
  const seriesFilters = { includeDismissed: true }
  const seriesQuery = useQuery(() => ({
    queryKey: queryKeys.recurring.list(seriesFilters),
    queryFn: () => fetchRecurringSeries(seriesFilters),
  }))

  const series = () => settledData(seriesQuery) ?? []
  const lastScanned = createMemo(() => latestDetectedAt(series()))
  const totals = createMemo(() => seriesTotals(series()))
  const isStale = () => {
    const instant = lastScanned()
    return instant !== null && isScanStale(instant, new Date())
  }

  const rescan = useMutation(() => ({
    mutationKey: mutationKeys.refreshRecurring,
    mutationFn: refreshRecurringSeries,
    // Returned so the button stays busy until the refetch lands and "last scanned" has moved.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.recurring.all }),
  }))

  /**
   * With no `detectedAt` to show there are four different truths, and the header must not blur them:
   * still loading; the fetch failed (we cannot know, so say so); a scan run from this page found
   * nothing; or an empty list with no scan on record, which reads as "not scanned yet".
   * A scan that ran before this page loaded and found nothing is indistinguishable from the last
   * case, since a scan time is only known from the series it wrote.
   */
  const noScanTimeLabel = () => {
    if (seriesQuery.isPending) return 'Loading…'
    if (seriesQuery.isError) return 'Unavailable'
    return rescan.isSuccess ? 'None detected' : 'Not scanned yet'
  }
  const noScanTimeCaption = () => {
    if (seriesQuery.isError) return 'Could not load scan status.'
    if (rescan.isSuccess) return 'The last scan found no recurring payments.'
    return ''
  }

  return (
    <div class="flex flex-col gap-6" data-testid="recurring-page">
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
          <h2 class="text-foreground mt-0 mb-1 text-2xl font-semibold">Recurring payments</h2>
          <p class="text-muted-foreground m-0 text-sm">
            Subscriptions and other repeating charges detected in your transactions.
          </p>
          <Show when={seriesQuery.isSuccess}>
            <p class="text-muted-foreground mt-1 mb-0 text-sm" data-testid="recurring-totals">
              {totals().seriesCount} series across {totals().transactionCount}{' '}
              {totals().transactionCount === 1 ? 'transaction' : 'transactions'}
            </p>
          </Show>
        </div>

        <div class="flex flex-wrap items-center gap-4 rounded-lg border bg-card px-4 py-3">
          <div data-testid="recurring-last-scanned">
            <p class="text-muted-foreground m-0 text-xs font-medium tracking-wider uppercase">Last scanned</p>
            <Show
              when={lastScanned()}
              fallback={
                <>
                  <p
                    class="text-foreground m-0 text-lg font-semibold"
                    data-testid="recurring-last-scanned-value"
                  >
                    {noScanTimeLabel()}
                  </p>
                  <Show when={noScanTimeCaption()}>
                    <p class="text-muted-foreground m-0 text-xs" data-testid="recurring-last-scanned-age">
                      {noScanTimeCaption()}
                    </p>
                  </Show>
                </>
              }
            >
              {(instant) => (
                <>
                  <p
                    class="text-foreground m-0 text-lg font-semibold"
                    data-testid="recurring-last-scanned-value"
                  >
                    {formatScanTimestamp(instant())}
                  </p>
                  <p class="text-muted-foreground m-0 text-xs" data-testid="recurring-last-scanned-age">
                    {describeScanAge(instant(), new Date())}
                  </p>
                </>
              )}
            </Show>
          </div>
          <Button
            type="button"
            size="lg"
            data-testid="recurring-rescan"
            disabled={rescan.isPending}
            onClick={() => void rescan.mutate()}
          >
            <RefreshCwIcon class={rescan.isPending ? 'size-4 animate-spin' : 'size-4'} />
            {rescan.isPending ? 'Scanning…' : 'Rescan'}
          </Button>
        </div>
      </header>

      <Show when={rescan.isError}>
        <Alert variant="destructive" class={ERROR_ALERT_CLASS} data-testid="recurring-rescan-error">
          <WarningTriangleIcon class="size-4" />
          <AlertDescription>Rescan failed: {extractApiErrorMessage(rescan.error)}</AlertDescription>
        </Alert>
      </Show>
      <Show when={rescan.isSuccess && rescan.data}>
        <p class="text-muted-foreground m-0 text-sm" role="status" data-testid="recurring-rescan-result">
          Scan complete: {rescan.data?.upserted} updated, {rescan.data?.deleted} removed.
        </p>
      </Show>

      <Show when={seriesQuery.isError}>
        <Alert variant="destructive" class={ERROR_ALERT_CLASS} data-testid="recurring-load-error">
          <WarningTriangleIcon class="size-4" />
          <AlertDescription>
            Could not load recurring payments: {extractApiErrorMessage(seriesQuery.error)}
          </AlertDescription>
        </Alert>
      </Show>

      <Show when={seriesQuery.isPending}>
        <div
          class="flex flex-col gap-6"
          role="status"
          aria-busy="true"
          aria-label="Loading recurring payments"
          data-testid="recurring-loading"
        >
          <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Skeleton class="h-24" />
            <Skeleton class="h-24" />
            <Skeleton class="h-24" />
            <Skeleton class="h-24" />
          </div>
          <Skeleton class="h-64" />
        </div>
      </Show>

      <Show when={seriesQuery.isSuccess}>
        <section class="flex flex-col gap-2" aria-label="Summary">
          <RecurringStatCards series={series()} today={todayIso()} />
          <p
            class={[
              'm-0',
              isStale() ? 'text-caution-foreground text-sm font-medium' : 'text-muted-foreground text-xs',
            ]}
            data-testid="recurring-snapshot-note"
            data-stale={String(isStale())}
          >
            <Show when={isStale() && lastScanned()}>
              {(instant) => <>The last scan was {describeScanAge(instant(), new Date())}. </>}
            </Show>
            Figures and statuses are as of the last scan. A payment that has gone overdue since then is not
            flagged until you rescan.
          </p>
        </section>

        <Show
          when={series().length > 0}
          fallback={
            <Card data-testid="recurring-empty-state">
              <CardContent class="pt-5 pb-4">
                <h3 class="text-foreground mt-0 mb-2 text-lg font-semibold">
                  No recurring payments detected yet
                </h3>
                <p class="text-muted-foreground m-0 text-sm">
                  This page audits what you pay on repeat: what it costs each month, which payments changed
                  price or went quiet, and which you have stopped. It builds on your memos, so press Rescan
                  above to look for payments that repeat on a regular cadence.
                </p>
              </CardContent>
            </Card>
          }
        >
          <>
            <RecurringTriageLane series={series()} today={todayIso()} />
            <RecurringTable series={series()} />
            <RecurringCategoryBreakdown series={series()} />
          </>
        </Show>
      </Show>
    </div>
  )
}
