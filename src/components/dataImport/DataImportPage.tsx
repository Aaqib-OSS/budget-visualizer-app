import { createSignal, Match, Switch } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { extractApiErrorMessage } from '@api/extractApiErrorMessage'
import { useCreateCsvImport } from '@api/hooks/transactions/useCreateCsvImport'
import EmptyState from '@components/dataImport/EmptyState'
import ErrorState from '@components/dataImport/ErrorState'
import SuccessState from '@components/dataImport/SuccessState'
import UploadingState from '@components/dataImport/UploadingState'
import { REJECTION_COPY, type ImportFileResult } from '@components/dataImport/helpers/importFileResult'
import { validateImportFile } from '@components/dataImport/helpers/validateImportFile'

// resourceQuerier accepts only text/csv and application/vnd.ms-excel, and signs
// the presigned PUT with whatever we send, so `file.type` (often text/plain,
// application/octet-stream or '') can't be passed through.
const UPLOAD_CONTENT_TYPE = 'text/csv'

type ViewState =
  | { kind: 'empty' }
  // `position` / `total` count only the files that passed validation.
  | { kind: 'uploading'; file: File; position: number; total: number }
  | { kind: 'done'; results: ImportFileResult[] }

/** The batch in progress: one slot per chosen file, filled as each settles. */
type Batch = { files: File[]; results: (ImportFileResult | undefined)[] }

export default function DataImportPage(): JSX.Element {
  const [view, setView] = createSignal<ViewState>({ kind: 'empty' })
  const { mutation, progress, reset, cancel } = useCreateCsvImport()
  // Bump on each new batch (or cancel) so a stale promise can't update the view.
  let activeBatchId = 0
  let batch: Batch | null = null

  const settledResults = (b: Batch): ImportFileResult[] =>
    b.files.map((file, i) => b.results[i] ?? { file, status: 'cancelled' })

  const startBatch = async (files: File[]) => {
    const batchId = ++activeBatchId
    const current: Batch = { files, results: files.map(() => undefined) }
    batch = current

    // Validate every file up front so one bad file never blocks the rest.
    const queue: number[] = []
    const queuedNames = new Set<string>()
    files.forEach((file, i) => {
      const reason = validateImportFile(file) ?? (queuedNames.has(file.name) ? 'duplicate' : null)
      if (reason) {
        current.results[i] = { file, status: 'rejected', reason }
        return
      }
      queuedNames.add(file.name)
      queue.push(i)
    })

    // One at a time: the ingest lambda runs with concurrency 1, and a single
    // progress bar stays honest.
    for (const [n, i] of queue.entries()) {
      const file = files[i]
      if (!file) continue
      setView({ kind: 'uploading', file, position: n + 1, total: queue.length })
      try {
        await mutation.mutate({ file, contentType: UPLOAD_CONTENT_TYPE })
        if (batchId !== activeBatchId) return
        current.results[i] = { file, status: 'uploaded' }
      } catch (err) {
        if (batchId !== activeBatchId) return
        current.results[i] = { file, status: 'failed', message: extractApiErrorMessage(err) }
      }
    }

    batch = null
    setView({ kind: 'done', results: settledResults(current) })
  }

  const cancelBatch = () => {
    // Invalidate the in-flight batch's token so its late rejection is ignored.
    activeBatchId++
    cancel()
    const cancelled = batch
    batch = null
    // A single file goes back to the picker, as before; a batch shows what
    // already happened and marks the rest cancelled.
    if (cancelled && cancelled.files.length > 1) {
      setView({ kind: 'done', results: settledResults(cancelled) })
    } else {
      setView({ kind: 'empty' })
    }
  }

  const goEmpty = () => {
    reset()
    setView({ kind: 'empty' })
  }

  /** A lone file that didn't upload keeps its dedicated error card. */
  const singleFailure = (): Exclude<ImportFileResult, { status: 'uploaded' }> | null => {
    const v = view()
    if (v.kind !== 'done' || v.results.length !== 1) return null
    const [only] = v.results
    return only && only.status !== 'uploaded' ? only : null
  }

  const subtitle = () => {
    const v = view()
    switch (v.kind) {
      case 'uploading':
        return v.total > 1 ? 'Uploading your files…' : 'Uploading your file…'
      case 'empty':
        return 'Upload CSV exports from your bank to add transactions to your budget.'
      case 'done':
        if (v.results.some((r) => r.status === 'uploaded')) return 'Your transactions are on their way in.'
        return v.results.length > 1 ? 'We couldn’t import these files.' : 'We couldn’t import this file.'
    }
  }

  return (
    <div class="mx-auto flex w-full max-w-[880px] flex-col px-9 pt-7 pb-11" data-testid="data-import-page">
      <header class="mb-6">
        <h1 class="m-0 text-2xl font-semibold tracking-tight">CSV Imports</h1>
        <p class="mt-1.5 text-sm text-muted-foreground">{subtitle()}</p>
      </header>

      <Switch>
        <Match when={view().kind === 'empty'}>
          <EmptyState onFilesChosen={(files) => void startBatch(files)} />
        </Match>
        <Match when={view().kind === 'uploading'}>
          {(() => {
            const v = view() as Extract<ViewState, { kind: 'uploading' }>
            return (
              <UploadingState
                file={v.file}
                position={v.position}
                total={v.total}
                progress={progress}
                onCancel={cancelBatch}
              />
            )
          })()}
        </Match>
        {/* Keyed: the callback reads the failure once, so it re-runs for a new one. */}
        <Match when={singleFailure()} keyed>
          {(f) => {
            const copy =
              f.status === 'rejected'
                ? REJECTION_COPY[f.reason]
                : { title: 'Upload failed', body: f.status === 'failed' ? f.message : 'Upload cancelled.' }
            return (
              <ErrorState
                title={copy.title}
                body={copy.body}
                file={f.file}
                onChooseAnother={goEmpty}
                onCancel={goEmpty}
              />
            )
          }}
        </Match>
        <Match when={view().kind === 'done'}>
          {(() => {
            const v = view() as Extract<ViewState, { kind: 'done' }>
            return <SuccessState results={v.results} onImportAnother={goEmpty} />
          })()}
        </Match>
      </Switch>
    </div>
  )
}
