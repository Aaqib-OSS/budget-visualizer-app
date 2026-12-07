import { createSignal, Show, untrack } from 'solid-js'
import { usePutManualDetails } from '@api/netWorth/useManualAccountMutations'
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
import { Input } from '@components/ui/input'
import { Label } from '@components/ui/label'
import type { JSX } from '@solidjs/web'
import type { Liability } from '@types'

const text = (v: number | string | null | undefined): string => (v == null ? '' : String(v))
/** Blank → null; otherwise a number (the inputs' min/max/step and the server check the range). */
const numberOrNull = (v: string): number | null => (v.trim() === '' ? null : Number(v))

/**
 * Edits a manual loan's rate, expected payoff date and original principal. Save sends all three,
 * so the form must start from what is stored: until `detailsReady` (the liabilities query has
 * settled data, not mid-refetch) Save is blocked, and the form is seeded when it turns true.
 */
export default function EditLoanDetailsDialog(props: {
  account: { id: number; name: string }
  liability: Liability | undefined
  detailsReady: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const save = usePutManualDetails()
  const seed = (pick: (l: Liability) => number | string | null) =>
    createSignal(() => {
      if (!props.open || !props.detailsReady) return ''
      return untrack(() => (props.liability ? text(pick(props.liability)) : ''))
    })
  const [rate, setRate] = seed((l) => l.interestRatePercentage)
  const [payoff, setPayoff] = seed((l) => l.expectedPayoffDate)
  const [principal, setPrincipal] = seed((l) => l.originationPrincipalAmount)

  function handleOpenChange(next: boolean) {
    if (!next) {
      if (save.isPending) return
      save.reset()
    }
    props.onOpenChange(next)
  }

  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (save.isPending || !props.detailsReady) return
    void save
      .mutate({
        accountId: props.account.id,
        interestRatePercentage: numberOrNull(rate()),
        expectedPayoffDate: payoff().trim() === '' ? null : payoff(),
        originationPrincipalAmount: numberOrNull(principal()),
      })
      .then(
        () => handleOpenChange(false),
        // The error is on `save.error`, shown below.
        () => {},
      )
  }

  return (
    <Dialog open={props.open} onOpenChange={handleOpenChange}>
      <DialogContent class="bg-card text-foreground sm:max-w-md" data-testid="loan-details-dialog">
        <DialogHeader>
          <DialogTitle>Loan details</DialogTitle>
          <DialogDescription>
            {props.account.name}. Copy these from the loan's details page; leave a field blank if you don't
            know it.
          </DialogDescription>
        </DialogHeader>
        <form class="flex flex-col gap-4" onSubmit={submit}>
          <div class="flex flex-col gap-2">
            <Label for="loan-details-rate">Interest rate (%)</Label>
            <Input
              id="loan-details-rate"
              type="number"
              inputmode="decimal"
              min="0"
              max="100"
              step="0.001"
              value={rate()}
              onInput={(e) => setRate(e.currentTarget.value)}
              data-testid="loan-details-rate"
            />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="loan-details-payoff">Expected payoff date</Label>
            <Input
              id="loan-details-payoff"
              type="date"
              value={payoff()}
              onInput={(e) => setPayoff(e.currentTarget.value)}
              data-testid="loan-details-payoff"
            />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="loan-details-principal">Original principal ($)</Label>
            <Input
              id="loan-details-principal"
              type="number"
              inputmode="decimal"
              min="0"
              step="0.01"
              value={principal()}
              onInput={(e) => setPrincipal(e.currentTarget.value)}
              data-testid="loan-details-principal"
            />
          </div>
          <Show when={!props.detailsReady}>
            <p class="text-muted-foreground m-0 text-sm" data-testid="loan-details-not-ready">
              Loading the saved details…
            </p>
          </Show>
          <ApiErrorAlert
            error={save.isError && save.error}
            title="Couldn't save loan details"
            dataTestId="loan-details-error"
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={save.isPending}
              onClick={() => handleOpenChange(false)}
              data-testid="loan-details-cancel"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={save.isPending || !props.detailsReady}
              data-testid="loan-details-save"
            >
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
