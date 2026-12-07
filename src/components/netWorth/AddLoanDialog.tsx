import { createSignal } from 'solid-js'
import type { ManualAccount } from '@api/netWorth/manualAccountsApi'
import { useCreateManualAccount } from '@api/netWorth/useManualAccountMutations'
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

/**
 * Adds a manual loan (one Plaid can't reach, such as an Aidvantage federal loan). On success it
 * hands the new account to `onCreated`, which opens Upload history next.
 */
export default function AddLoanDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (account: ManualAccount) => void
}): JSX.Element {
  const create = useCreateManualAccount()
  // Re-seeded each time the dialog opens, so a cancelled draft doesn't come back.
  const [institution, setInstitution] = createSignal<string>(() => (props.open ? 'Aidvantage' : ''))
  const [name, setName] = createSignal(() => {
    void props.open
    return ''
  })
  const canSubmit = () => name().trim() !== '' && institution().trim() !== '' && !create.isPending

  function handleOpenChange(next: boolean) {
    if (!next) {
      if (create.isPending) return
      create.reset()
    }
    props.onOpenChange(next)
  }

  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (!canSubmit()) return
    void create.mutate({ institutionName: institution().trim(), name: name().trim() }).then(
      (account) => {
        create.reset()
        props.onOpenChange(false)
        props.onCreated(account)
      },
      // The error is on `create.error`, shown below.
      () => {},
    )
  }

  return (
    <Dialog open={props.open} onOpenChange={handleOpenChange}>
      <DialogContent class="bg-card text-foreground sm:max-w-md" data-testid="add-loan-dialog">
        <DialogHeader>
          <DialogTitle>Add loan</DialogTitle>
          <DialogDescription>
            For a loan Plaid can't connect to. Next you'll upload its payment history.
          </DialogDescription>
        </DialogHeader>
        <form class="flex flex-col gap-4" onSubmit={submit}>
          <div class="flex flex-col gap-2">
            <Label for="add-loan-institution">Servicer</Label>
            <Input
              id="add-loan-institution"
              value={institution()}
              maxlength={100}
              onInput={(e) => setInstitution(e.currentTarget.value)}
              data-testid="add-loan-institution"
            />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="add-loan-name">Loan name</Label>
            <Input
              id="add-loan-name"
              value={name()}
              maxlength={100}
              placeholder="1-01 DL Consolidated - Subsidized"
              onInput={(e) => setName(e.currentTarget.value)}
              data-testid="add-loan-name"
            />
          </div>
          <ApiErrorAlert
            error={create.isError && create.error}
            title="Couldn't add loan"
            dataTestId="add-loan-error"
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={create.isPending}
              onClick={() => handleOpenChange(false)}
              data-testid="add-loan-cancel"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit()} data-testid="add-loan-submit">
              {create.isPending ? 'Adding…' : 'Add'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
