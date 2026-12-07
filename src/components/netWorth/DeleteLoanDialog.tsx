import { useDeleteManualAccount } from '@api/netWorth/useManualAccountMutations'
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
import type { JSX } from '@solidjs/web'

/** Confirms deleting a manual loan with its whole balance history. Closes itself on success. */
export default function DeleteLoanDialog(props: {
  account: { id: number; name: string }
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const remove = useDeleteManualAccount()

  function handleOpenChange(next: boolean) {
    if (!next) {
      if (remove.isPending) return
      remove.reset()
    }
    props.onOpenChange(next)
  }

  function confirm() {
    if (remove.isPending) return
    void remove.mutate(props.account.id).then(
      () => handleOpenChange(false),
      // The error is on `remove.error`, shown below.
      () => {},
    )
  }

  return (
    <Dialog open={props.open} onOpenChange={handleOpenChange}>
      <DialogContent class="bg-card text-foreground sm:max-w-md" data-testid="delete-loan-dialog">
        <DialogHeader>
          <DialogTitle>Delete loan</DialogTitle>
          <DialogDescription>
            Delete {props.account.name}? Its balance history is deleted too, and it leaves your net worth.
          </DialogDescription>
        </DialogHeader>
        <ApiErrorAlert
          error={remove.isError && remove.error}
          title="Couldn't delete loan"
          dataTestId="delete-loan-error"
        />
        <DialogFooter>
          <Button
            variant="outline"
            disabled={remove.isPending}
            onClick={() => handleOpenChange(false)}
            data-testid="delete-loan-cancel"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={confirm}
            data-testid="delete-loan-confirm"
          >
            {remove.isPending ? 'Deleting…' : 'Delete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
