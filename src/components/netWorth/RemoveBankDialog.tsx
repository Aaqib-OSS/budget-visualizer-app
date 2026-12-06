import { useQueryClient } from '@tanstack/solid-query'
import { HttpError } from '@api/HttpError'
import { useRemovePlaidItem } from '@api/plaid/usePlaidMutations'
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
import type { JSX } from '@solidjs/web'

/**
 * Confirms removing a linked bank (one Plaid Item). Remove stays disabled and the dialog
 * refuses to close while the request is in flight; on success it closes itself. A 404 means the
 * bank is already gone (removed elsewhere): the alert stays, and the linked-banks list refetches
 * so its row disappears.
 */
export default function RemoveBankDialog(props: {
  itemId: string
  institutionName: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const queryClient = useQueryClient()
  const remove = useRemovePlaidItem()
  const institution = () => props.institutionName ?? 'this bank'

  function handleOpenChange(next: boolean) {
    if (!next) {
      if (remove.isPending) return
      remove.reset()
    }
    props.onOpenChange(next)
  }

  function confirm() {
    if (remove.isPending) return
    const itemId = props.itemId
    void remove.mutate(itemId).then(
      () => {
        remove.reset()
        props.onOpenChange(false)
      },
      // The error is on `remove.error`, shown below.
      (err: unknown) => {
        if (err instanceof HttpError && err.status === 404) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.plaidItems })
        }
      },
    )
  }

  return (
    <Dialog open={props.open} onOpenChange={handleOpenChange}>
      <DialogContent class="bg-card text-foreground sm:max-w-md" data-testid="remove-bank-dialog">
        <DialogHeader>
          <DialogTitle>Remove bank</DialogTitle>
          <DialogDescription>
            Remove {institution()}? It stops syncing and stops Plaid billing for this bank. Its history stays.
          </DialogDescription>
        </DialogHeader>
        <ApiErrorAlert
          error={remove.isError && remove.error}
          title="Couldn't remove bank"
          dataTestId="remove-bank-error"
        />
        <DialogFooter>
          <Button
            variant="outline"
            disabled={remove.isPending}
            onClick={() => handleOpenChange(false)}
            data-testid="remove-bank-cancel"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={confirm}
            data-testid="remove-bank-confirm"
          >
            {remove.isPending ? 'Removing…' : 'Remove'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
