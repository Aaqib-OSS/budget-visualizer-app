import { createSignal } from 'solid-js'
import { Button } from '@components/ui/button'
import Icon from '@components/dataImport/Icon'
import RecentImportsList from '@components/dataImport/RecentImportsList'
import type { JSX } from '@solidjs/web'

function RulePill(props: { children: JSX.Element }): JSX.Element {
  return (
    <span class="inline-flex h-7 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs font-medium text-muted-foreground">
      {props.children}
    </span>
  )
}

export default function EmptyState(props: { onFilesChosen: (files: File[]) => void }): JSX.Element {
  const [isDragging, setIsDragging] = createSignal(false)
  let inputRef: HTMLInputElement | undefined

  const handleFiles = (files: FileList | null) => {
    const chosen = Array.from(files ?? [])
    if (chosen.length > 0) props.onFilesChosen(chosen)
  }

  const openPicker = () => inputRef?.click()

  return (
    <div class="flex flex-col gap-7">
      {/* Drop zone — brand carries upload intent only; primary CTAs stay neutral. */}
      <div
        data-testid="data-import-drop-zone"
        class={[
          'flex flex-col items-center rounded-2xl border-2 border-dashed bg-card px-8 pt-[52px] pb-7 text-center shadow-sm transition-colors',
          {
            'border-brand bg-brand/5': isDragging(),
            'border-foreground/20': !isDragging(),
          },
        ]}
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setIsDragging(false)
          handleFiles(e.dataTransfer?.files ?? null)
        }}
      >
        <div class="mb-[18px] flex h-[60px] w-[60px] items-center justify-center rounded-2xl bg-brand/10 text-brand">
          <Icon name="upload" size={26} stroke={1.8} />
        </div>
        <div class="text-[19px] font-semibold tracking-tight">Drop your CSV files here</div>
        <div class="mt-1.5 max-w-[420px] text-sm text-muted-foreground">
          Name it for the statement month, for example <span class="font-mono tabular-nums">2026_04.csv</span>
          .
        </div>

        <div class="my-5 flex flex-wrap justify-center gap-2">
          <RulePill>
            <Icon name="file" size={13} stroke={2} />
            CSV files only
          </RulePill>
          <RulePill>
            <Icon name="check" size={13} stroke={2} />
            Up to 10 MB each
          </RulePill>
          <RulePill>
            <Icon name="check" size={13} stroke={2} />
            Named&nbsp;<span class="font-mono tabular-nums">YYYY_MM.csv</span>
          </RulePill>
        </div>

        <Button type="button" variant="outline" data-testid="data-import-browse-button" onClick={openPicker}>
          <Icon name="file" size={14} stroke={1.9} />
          Browse files
        </Button>
        <input
          ref={(el) => (inputRef = el)}
          type="file"
          multiple
          accept=".csv,text/csv,application/vnd.ms-excel"
          class="hidden"
          data-testid="data-import-file-input"
          onChange={(e) => {
            handleFiles(e.currentTarget.files)
            // Clear the input so picking the same file again still fires onChange.
            e.currentTarget.value = ''
          }}
        />
      </div>

      <RecentImportsList />
    </div>
  )
}
