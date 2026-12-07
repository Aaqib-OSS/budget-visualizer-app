import { createSignal, Show } from 'solid-js'
import { usePutManualBalances } from '@api/netWorth/useManualAccountMutations'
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
import { formatUsd } from '@utils/formatUsd'
import { fillLongGaps } from './helpers/fillLongGaps'
import { parseAidvantageHistory, type ParsedHistory } from './helpers/parseAidvantageHistory'

const READ_ERROR = "Couldn't read that file."

/**
 * Uploads one loan's Aidvantage payment history. The file is parsed in the browser and previewed
 * before anything is sent; only the parsed balances leave the page, and the parse result is
 * dropped when the dialog closes. Re-uploading a newer file overwrites same-date balances.
 */
export default function UploadHistoryDialog(props: {
  account: { id: number; name: string }
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const upload = usePutManualBalances()
  const [parsed, setParsed] = createSignal<ParsedHistory | undefined>(undefined)
  const points = () => {
    const p = parsed()
    return p?.ok ? p.points : undefined
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      if (upload.isPending) return
      upload.reset()
      setParsed(undefined)
    }
    props.onOpenChange(next)
  }

  function choose(e: Event & { currentTarget: HTMLInputElement }) {
    upload.reset()
    const file = e.currentTarget.files?.[0]
    if (!file) {
      setParsed(undefined)
      return
    }
    void file.text().then(
      (text) => setParsed(parseAidvantageHistory(text)),
      () => setParsed({ ok: false, error: READ_ERROR }),
    )
  }

  function confirm() {
    const p = points()
    if (!p || upload.isPending) return
    void upload.mutate({ accountId: props.account.id, points: fillLongGaps(p) }).then(
      () => handleOpenChange(false),
      // The error is on `upload.error`, shown below.
      () => {},
    )
  }

  return (
    <Dialog open={props.open} onOpenChange={handleOpenChange}>
      <DialogContent class="bg-card text-foreground sm:max-w-md" data-testid="upload-history-dialog">
        <DialogHeader>
          <DialogTitle>Upload history</DialogTitle>
          <DialogDescription>
            Choose the payment history CSV for {props.account.name}, exported from that loan's page on
            Aidvantage.
          </DialogDescription>
        </DialogHeader>
        <div class="flex flex-col gap-2">
          <Label for="upload-history-file">History file</Label>
          <Input
            id="upload-history-file"
            type="file"
            accept=".csv,text/csv"
            disabled={upload.isPending}
            onChange={choose}
            data-testid="upload-history-file"
          />
        </div>
        <Show when={parsed()}>
          {(p) => (
            <Show
              when={p().ok && points()}
              fallback={
                <p class="text-sm text-destructive" role="alert" data-testid="upload-history-parse-error">
                  {(p() as { error: string }).error}
                </p>
              }
            >
              {(pts) => (
                <p class="text-sm" data-testid="upload-history-preview">
                  {pts().length} balances from {pts()[0]?.date} to {pts().at(-1)?.date}. Latest balance{' '}
                  {formatUsd(pts().at(-1)?.balance)}.
                </p>
              )}
            </Show>
          )}
        </Show>
        <ApiErrorAlert
          error={upload.isError && upload.error}
          title="Couldn't upload history"
          dataTestId="upload-history-error"
        />
        <DialogFooter>
          <Button
            variant="outline"
            disabled={upload.isPending}
            onClick={() => handleOpenChange(false)}
            data-testid="upload-history-cancel"
          >
            Cancel
          </Button>
          <Show when={points()}>
            <Button disabled={upload.isPending} onClick={confirm} data-testid="upload-history-confirm">
              {upload.isPending ? 'Uploading…' : 'Upload'}
            </Button>
          </Show>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
