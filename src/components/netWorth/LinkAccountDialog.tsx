import { createSignal, flush, For, Match, onCleanup, Show, Switch } from 'solid-js'
import { useQuery } from '@tanstack/solid-query'
import { settledData } from '@api/helpers/settledData'
import { duplicateConflict, fetchPlaidItems } from '@api/plaid/plaidApi'
import {
  useCreateLinkToken,
  useDiscardPublicToken,
  useExchangePublicToken,
} from '@api/plaid/usePlaidMutations'
import { queryKeys } from '@api/queryKeys'
import ApiErrorAlert from '@components/shared/ApiErrorAlert'
import { Button } from '@components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog'
import { Label } from '@components/ui/label'
import type { DuplicateConflict, ExchangeResult, LinkProduct } from '@types'
import { closePlaidLink, openPlaidLink, type OpenPlaidLinkOptions } from '@utils/loadPlaidLink'
import type { JSX } from '@solidjs/web'
import DuplicateBankWarning from './DuplicateBankWarning'
import { useImportPolling } from './useImportPolling'

/**
 * `starting`: fetching the link token. `linking`: Plaid Link is open (the dialog is hidden).
 * `exchanging`: Plaid handed back a public token and the exchange is in flight.
 */
type Step = 'pick' | 'starting' | 'linking' | 'exchanging' | 'duplicate' | 'failed' | 'linked'

/** Steps with a request or Plaid in progress: the dialog refuses to close during them. */
const BUSY_STEPS: ReadonlySet<Step> = new Set(['starting', 'linking', 'exchanging'])

const PRODUCTS: { value: LinkProduct; label: string }[] = [
  { value: 'investments', label: 'Investments — 401(k), IRA, brokerage' },
  { value: 'liabilities', label: 'Loans — mortgage, student, credit card' },
  { value: 'identity', label: 'Checking only' },
]

/** The product `also` adds on top of the picked one; identity takes none. */
const OTHER_PRODUCT: Partial<Record<LinkProduct, { value: 'investments' | 'liabilities'; short: string }>> = {
  investments: { value: 'liabilities', short: 'Loans' },
  liabilities: { value: 'investments', short: 'Investments' },
}

const NEXT_SYNC_MESSAGE = 'Linked. Accounts will appear after the next sync.'

/** Spec cost guard: Plaid bills each product an Item carries, so `also` can be a second subscription. */
const ALSO_COST_NOTE =
  'Plaid bills this too wherever the bank supports it, which may add a second subscription.'

/**
 * The admin's "Link account" flow: pick a product, open Plaid Link, exchange the public token,
 * then wait for the new Item's accounts to show up.
 *
 * From Continue until Plaid calls back, Continue stays disabled, so only one flow is in progress
 * at a time (a second `openPlaidLink` would supersede this one, which then gets its `onExit` once).
 * If the dialog unmounts while Plaid is open, it closes Link and drops its callbacks. While Plaid is open
 * the Dialog root renders closed, so Kobalte's modal layer (focus trap, aria-hidden siblings,
 * body pointer lock) cannot block Plaid's iframe; it reopens on `onSuccess` / `onExit`. The
 * dialog refuses to close while any request or Plaid is in progress, and a generation counter
 * drops callbacks from an attempt that a close or Start again has superseded.
 *
 * The public token is held only in a signal, for the duplicate flow (Link anyway resends
 * it, Cancel discards it). It is never logged.
 *
 * After a link, the new Item's accounts are polled until they appear, even if the dialog is closed
 * meanwhile: the polled id survives the close and is cleared only when a new attempt starts.
 *
 * `openLink` and `importPolling` are seams for tests and Storybook; the app uses the defaults.
 */
export default function LinkAccountDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  openLink?: (opts: OpenPlaidLinkOptions) => Promise<void>
  /** Polling interval and cap after a link; defaults to `useImportPolling`'s (3s / 60s). */
  importPolling?: { intervalMs?: number; capMs?: number }
}): JSX.Element {
  const linkToken = useCreateLinkToken()
  const exchange = useExchangePublicToken()
  const discard = useDiscardPublicToken()

  const itemsQuery = useQuery(() => ({
    queryKey: queryKeys.plaidItems,
    queryFn: fetchPlaidItems,
    enabled: props.open,
  }))
  const linkedItems = () => settledData(itemsQuery) ?? []

  const [step, setStep] = createSignal<Step>('pick')
  const [product, setProduct] = createSignal<LinkProduct | null>(null)
  const [also, setAlso] = createSignal(false)
  const [pendingLink, setPendingLink] = createSignal<{
    publicToken: string
    institutionId: string | null
  } | null>(null)
  const [conflict, setConflict] = createSignal<DuplicateConflict | null>(null)
  const [confirmed, setConfirmed] = createSignal(false)
  const [result, setResult] = createSignal<ExchangeResult | null>(null)
  const [openError, setOpenError] = createSignal<unknown>(null)
  /** The Item being imported. Not part of `resetToPick`: closing must not stop the poll. */
  const [importItemId, setImportItemId] = createSignal<string | null>(null)

  const importStatus = useImportPolling(importItemId, {
    get intervalMs() {
      return props.importPolling?.intervalMs
    },
    get capMs() {
      return props.importPolling?.capMs
    },
  })

  const other = () => {
    const p = product()
    return p ? OTHER_PRODUCT[p] : undefined
  }
  const institution = () => result()?.institutionName ?? 'your bank'
  /** `synced: false` skips importing: the first sync failed, so nothing will appear until the next one. */
  const resultMessage = () => {
    if (!result()?.synced) return NEXT_SYNC_MESSAGE
    const s = importStatus()
    if (s === 'done') return `Linked ${institution()}. Its accounts are listed now.`
    if (s === 'timed_out') return NEXT_SYNC_MESSAGE
    return `Importing ${institution()}…`
  }

  /**
   * Bumped whenever the flow restarts, so callbacks from a superseded attempt (a late Plaid
   * callback, an exchange answered after a close) are dropped instead of landing on the new one.
   */
  let attempt = 0

  // Unmounted with Plaid open (e.g. the page went away): close Link so its iframe does not outlive
  // us, and supersede the attempt so nothing lands on this disposed component.
  onCleanup(() => {
    if (step() === 'linking') closePlaidLink()
    attempt += 1
  })

  function resetToPick() {
    attempt += 1
    setStep('pick')
    setPendingLink(null)
    setConflict(null)
    setConfirmed(false)
    setResult(null)
    setOpenError(null)
    linkToken.reset()
    exchange.reset()
  }

  function pickProduct(p: LinkProduct) {
    setProduct(p)
    setAlso(false)
  }

  function startLinking() {
    const p = product()
    if (!p || step() !== 'pick' || linkToken.isPending) return
    const extra = also() ? other()?.value : undefined
    setOpenError(null)
    setImportItemId(null)
    discard.reset()
    setStep('starting')
    flush() // As in sendExchange: commit the step before the mutation goes pending.
    const mine = attempt
    const current = () => mine === attempt
    void linkToken.mutate(extra ? { product: p, also: extra } : { product: p }).then(
      (token) => {
        if (!current()) return
        // Hides the dialog: Kobalte's focus trap, aria-hidden siblings and body pointer lock
        // would otherwise block Plaid's iframe, which it appends to <body>.
        setStep('linking')
        return (props.openLink ?? openPlaidLink)({
          token,
          onSuccess: (publicToken, institutionId) => {
            if (!current()) return
            setPendingLink({ publicToken, institutionId })
            sendExchange(publicToken, institutionId, false)
          },
          onExit: () => {
            if (current()) setStep('pick')
          },
        }).catch((err: unknown) => {
          if (!current()) return
          setOpenError(err)
          setStep('pick')
        })
      },
      // The error is on `linkToken.error`, shown in the pick step.
      () => {
        if (current()) setStep('pick')
      },
    )
  }

  function sendExchange(publicToken: string, institutionId: string | null, allowDuplicate: boolean) {
    const mine = attempt
    if (!allowDuplicate) setStep('exchanging')
    // Commit the step before `mutate()`: under Solid 2 a write still queued when the mutation
    // goes pending is held until it settles, so the dialog would stay hidden (as `linking`)
    // for the whole exchange.
    flush()
    void exchange.mutate({ publicToken, institutionId, allowDuplicate }).then(
      (res) => {
        if (mine !== attempt) return
        setPendingLink(null)
        setConflict(null)
        setResult(res)
        // `synced: false` skips importing: the first sync failed, so nothing appears until the next one.
        setImportItemId(res.synced ? res.itemId : null)
        setStep('linked')
      },
      (err: unknown) => {
        if (mine !== attempt) return
        const dup = duplicateConflict(err)
        if (dup) {
          setConflict(dup)
          setConfirmed(false)
          setStep('duplicate')
          return
        }
        setPendingLink(null)
        setStep('failed')
      },
    )
  }

  function linkAnyway() {
    const link = pendingLink()
    if (!link || exchange.isPending) return
    sendExchange(link.publicToken, link.institutionId, true)
  }

  /**
   * Declining a duplicate: the server exchanges the token and removes the Item, storing nothing.
   * Call it only after the state writes and a `flush()`: under Solid 2 a write still queued when
   * the mutation goes pending is held until it settles, so the warning would stay up meanwhile.
   * Its failure shows in the pick step (`discard.error`), which the reset has already returned to.
   */
  function discardToken(link: { publicToken: string } | null) {
    if (link) void discard.mutate(link.publicToken).catch(() => undefined)
  }

  function cancelDuplicate() {
    // One discard per token: a second Cancel while it is in flight does nothing.
    if (discard.isPending) return
    const link = pendingLink()
    resetToPick()
    flush()
    discardToken(link)
  }

  function handleOpenChange(next: boolean) {
    if (next) {
      props.onOpenChange(true)
      return
    }
    // Nothing may close mid-request: a discard racing an exchange would spend the same
    // single-use public token twice.
    if (BUSY_STEPS.has(step()) || exchange.isPending || linkToken.isPending) return
    const link = step() === 'duplicate' && !discard.isPending ? pendingLink() : null
    resetToPick()
    setProduct(null)
    setAlso(false)
    props.onOpenChange(false)
    flush()
    discardToken(link)
  }

  return (
    // While Plaid is open the Dialog root renders closed; the flow state lives here, outside it.
    <Dialog open={props.open && step() !== 'linking'} onOpenChange={handleOpenChange}>
      <DialogContent class="bg-card text-foreground sm:max-w-md" data-testid="link-account-dialog">
        <DialogHeader>
          <DialogTitle>Link account</DialogTitle>
          <DialogDescription>Choose what to link, then sign in to your bank with Plaid.</DialogDescription>
        </DialogHeader>

        <Switch>
          <Match when={step() === 'pick' || step() === 'starting' || step() === 'exchanging'}>
            <fieldset class="m-0 flex flex-col gap-3 border-0 p-0" disabled={step() !== 'pick'}>
              <legend class="sr-only">What to link</legend>
              <For each={PRODUCTS}>
                {(opt) => (
                  <Label class="font-normal">
                    <input
                      type="radio"
                      name="link-account-product"
                      value={opt.value}
                      checked={product() === opt.value}
                      onChange={() => pickProduct(opt.value)}
                      data-testid={`link-account-product-${opt.value}`}
                    />
                    {opt.label}
                  </Label>
                )}
              </For>
              <Show when={other()}>
                {(o) => (
                  <div class="ml-6 flex flex-col gap-1">
                    <Label class="font-normal">
                      <input
                        type="checkbox"
                        checked={also()}
                        onChange={(e) => setAlso(e.currentTarget.checked)}
                        aria-describedby="link-account-also-cost"
                        data-testid="link-account-also"
                      />
                      Also add {o().short}
                    </Label>
                    <p
                      id="link-account-also-cost"
                      class="text-muted-foreground m-0 text-xs"
                      data-testid="link-account-also-cost"
                    >
                      {ALSO_COST_NOTE}
                    </p>
                  </div>
                )}
              </Show>
            </fieldset>

            <ApiErrorAlert
              error={linkToken.isError && linkToken.error}
              title="Couldn't start linking"
              dataTestId="link-account-start-error"
            />
            <ApiErrorAlert
              error={openError()}
              title="Couldn't open Plaid"
              dataTestId="link-account-open-error"
            />
            <ApiErrorAlert
              error={discard.isError && discard.error}
              title="Couldn't discard the duplicate link. The bank may still be linked and billed."
              dataTestId="link-account-discard-error"
            />

            <Show when={linkedItems().length > 0}>
              <section class="text-sm" data-testid="link-account-already-linked">
                <p class="text-muted-foreground m-0">Already linked:</p>
                <ul class="m-0 mt-1 pl-5">
                  <For each={linkedItems()}>
                    {(item) => <li>{item.institutionName ?? 'Unnamed bank'}</li>}
                  </For>
                </ul>
              </section>
            </Show>
            <ApiErrorAlert
              error={itemsQuery.isError && itemsQuery.error}
              title="Couldn't load linked banks"
              dataTestId="link-account-items-error"
            />

            <DialogFooter>
              <Show when={step() === 'starting' || step() === 'exchanging'}>
                <output class="text-muted-foreground self-center text-sm" data-testid="link-account-linking">
                  {step() === 'exchanging' ? 'Linking…' : 'Opening Plaid…'}
                </output>
              </Show>
              <Button
                disabled={!product() || step() !== 'pick' || linkToken.isPending}
                onClick={startLinking}
                data-testid="link-account-continue"
              >
                Continue
              </Button>
            </DialogFooter>
          </Match>

          <Match when={step() === 'duplicate' && conflict()}>
            {(c) => (
              <DuplicateBankWarning
                institution={c().existing.institutionName ?? 'this bank'}
                confirmed={confirmed()}
                onConfirmedChange={setConfirmed}
                pending={exchange.isPending}
                onLinkAnyway={linkAnyway}
                onCancel={cancelDuplicate}
              />
            )}
          </Match>

          <Match when={step() === 'failed'}>
            <ApiErrorAlert
              error={exchange.isError && exchange.error}
              title="Couldn't link bank"
              dataTestId="link-account-error"
            />
            <DialogFooter>
              <Button onClick={resetToPick} data-testid="link-account-start-again">
                Start again
              </Button>
            </DialogFooter>
          </Match>

          <Match when={step() === 'linked'}>
            <output class="text-foreground block text-sm" data-testid="link-account-result">
              {resultMessage()}
            </output>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => handleOpenChange(false)}
                data-testid="link-account-close"
              >
                Close
              </Button>
            </DialogFooter>
          </Match>
        </Switch>
      </DialogContent>
    </Dialog>
  )
}
