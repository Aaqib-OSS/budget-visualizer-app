import { For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { useNavigate } from '@solidjs/router'
import { Button } from '@components/ui/button'
import Icon from '@components/dataImport/Icon'
import { REJECTION_COPY, type ImportFileResult } from '@components/dataImport/helpers/importFileResult'
import { DEFAULT_AUTHENTICATED_ROUTE } from '@utils/authRoutes'

const STATUS_LABEL: Record<ImportFileResult['status'], string> = {
  uploaded: 'Uploaded',
  rejected: 'Rejected',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

function resultDetail(result: ImportFileResult): string | null {
  switch (result.status) {
    case 'uploaded':
      return null
    case 'rejected':
      return REJECTION_COPY[result.reason].title
    case 'failed':
      return result.message
    case 'cancelled':
      return 'Not uploaded — the import was cancelled.'
  }
}

/**
 * The end of an import. A single uploaded file gets the one-line confirmation;
 * a batch lists every file with what happened to it, so nothing that was
 * dropped or failed goes unmentioned.
 */
export default function SuccessState(props: {
  results: ImportFileResult[]
  onImportAnother: () => void
}): JSX.Element {
  const navigate = useNavigate()
  const uploadedCount = () => props.results.filter((r) => r.status === 'uploaded').length
  const isBatch = () => props.results.length > 1

  const title = () => {
    if (!isBatch()) return 'Upload complete'
    const total = props.results.length
    if (uploadedCount() === total) return `${total} files uploaded`
    if (uploadedCount() === 0) return 'No files were uploaded'
    return `${uploadedCount()} of ${total} files uploaded`
  }

  return (
    <div
      class="rounded-2xl border border-border bg-card px-9 pt-9 pb-7 text-center shadow-sm"
      data-testid="data-import-success-card"
    >
      <Show
        when={uploadedCount() > 0}
        fallback={
          <div class="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-full bg-caution-muted text-caution">
            <Icon name="alert" size={28} stroke={2.2} />
          </div>
        }
      >
        <div class="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-full bg-positive-muted text-positive">
          <Icon name="check" size={28} stroke={2.6} />
        </div>
      </Show>
      <div class="text-2xl font-semibold tracking-tight" data-testid="data-import-success-title">
        {title()}
      </div>

      <Show
        when={isBatch()}
        fallback={
          <div class="mt-1.5 text-sm text-muted-foreground">
            <span class="font-mono" data-testid="success-filename">
              {props.results[0]?.file.name}
            </span>{' '}
            is now in S3 and queued for ingestion.
          </div>
        }
      >
        <ul
          class="mx-auto mt-5 max-w-[560px] overflow-hidden rounded-xl border border-border text-left"
          data-testid="data-import-results"
        >
          <For each={props.results}>
            {(result, idx) => (
              <li
                class={['flex items-start gap-3 px-4 py-3', { 'border-t border-border': idx() > 0 }]}
                data-testid="data-import-result-row"
                data-status={result.status}
              >
                <span
                  class={[
                    'mt-0.5 shrink-0',
                    {
                      'text-positive': result.status === 'uploaded',
                      'text-caution': result.status === 'rejected' || result.status === 'failed',
                      'text-muted-foreground': result.status === 'cancelled',
                    },
                  ]}
                >
                  <Icon
                    name={
                      result.status === 'uploaded' ? 'check' : result.status === 'cancelled' ? 'x' : 'alert'
                    }
                    size={16}
                    stroke={2.2}
                  />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-baseline justify-between gap-3">
                    <span
                      class="truncate font-mono text-[13px] font-medium"
                      data-testid="data-import-result-filename"
                    >
                      {result.file.name}
                    </span>
                    <span
                      class="shrink-0 text-xs font-medium text-muted-foreground"
                      data-testid="data-import-result-status"
                    >
                      {STATUS_LABEL[result.status]}
                    </span>
                  </div>
                  <Show when={resultDetail(result)}>
                    {(detail) => (
                      <div
                        class="mt-0.5 text-xs text-muted-foreground"
                        data-testid="data-import-result-detail"
                      >
                        {detail()}
                      </div>
                    )}
                  </Show>
                </div>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <Show when={uploadedCount() > 0}>
        <div class={['text-xs text-muted-foreground', { 'mt-1': !isBatch(), 'mt-3': isBatch() }]}>
          The bucket-to-DB lambda dedupes and upserts &mdash; new rows usually appear within a minute.
        </div>
      </Show>

      <div class="mt-7 flex justify-center gap-2.5">
        <Button type="button" onClick={() => navigate(DEFAULT_AUTHENTICATED_ROUTE)}>
          <Icon name="list" size={16} stroke={1.9} />
          View transactions
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => props.onImportAnother()}
          data-testid="data-import-another-button"
        >
          <Icon name="upload" size={16} stroke={1.9} />
          {isBatch() ? 'Import more files' : 'Import another file'}
        </Button>
      </div>
    </div>
  )
}
