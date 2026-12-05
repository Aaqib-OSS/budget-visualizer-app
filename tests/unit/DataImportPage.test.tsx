import { render, screen, fireEvent, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSignal } from 'solid-js'

type MutateAsync = (vars: { file: File; contentType: string }) => Promise<unknown>

const mutateAsyncMock = vi.fn<MutateAsync>()
const cancelMock = vi.fn()
const resetMock = vi.fn()
const [progress, setProgress] = createSignal(0)

vi.mock('@api/hooks/transactions/useCreateCsvImport', () => ({
  useCreateCsvImport: () => ({
    mutation: { mutateAsync: mutateAsyncMock, reset: resetMock },
    progress,
    reset: resetMock,
    cancel: cancelMock,
  }),
}))

// RecentImportsList depends on TanStack Query — stub it out for these tests.
vi.mock('@components/dataImport/RecentImportsList', () => ({
  default: () => <div data-testid="recent-imports-stub" />,
}))

// SuccessState navigates with @solidjs/router; render the real card against the router stub.
vi.mock('@solidjs/router', async () => (await import('../setup/mockRouter')).mockRouterModule())

const { default: DataImportPage } = await import('@components/dataImport/DataImportPage')

function makeFile(name: string, sizeBytes: number, type = 'text/csv'): File {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: sizeBytes })
  return file
}

function dropFiles(...files: File[]) {
  const dropZone = screen.getByTestId('data-import-drop-zone')
  const dataTransfer = { files } as unknown as DataTransfer
  fireEvent.drop(dropZone, { dataTransfer })
}

const dropFile = (file: File) => dropFiles(file)

/** [filename, status, detail] for each row of the batch summary. */
function resultRows(): [string, string, string][] {
  return screen
    .getAllByTestId('data-import-result-row')
    .map((row) => [
      within(row).getByTestId('data-import-result-filename').textContent ?? '',
      within(row).getByTestId('data-import-result-status').textContent ?? '',
      within(row).queryByTestId('data-import-result-detail')?.textContent ?? '',
    ])
}

/** A mutateAsync whose calls stay pending until the test settles them, in call order. */
function deferredUploads() {
  const pending: { file: File; resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = []
  mutateAsyncMock.mockImplementation(
    ({ file }) =>
      new Promise((resolve, reject) => {
        pending.push({ file, resolve, reject })
      }),
  )
  return pending
}

describe('DataImportPage', () => {
  beforeEach(() => {
    mutateAsyncMock.mockReset()
    cancelMock.mockReset()
    resetMock.mockReset()
    setProgress(0)
  })

  afterEach(() => {
    setProgress(0)
  })

  describe('validation', () => {
    it('shows wrong-type error for non-csv extension', () => {
      render(() => <DataImportPage />)
      dropFile(makeFile('2026_05.txt', 1024, 'text/plain'))
      expect(screen.getByTestId('data-import-error-card')).toBeInTheDocument()
      expect(screen.getByText(/doesn't look like a CSV/i)).toBeInTheDocument()
      expect(mutateAsyncMock).not.toHaveBeenCalled()
    })

    it('shows too-large error for files over 10 MB', () => {
      render(() => <DataImportPage />)
      dropFile(makeFile('2026_05.csv', 10 * 1_000 * 1_000 + 1))
      expect(screen.getByText(/too large/i)).toBeInTheDocument()
      expect(mutateAsyncMock).not.toHaveBeenCalled()
    })

    it('shows bad-name error for csv files not matching YYYY_MM.csv', () => {
      render(() => <DataImportPage />)
      dropFile(makeFile('export.csv', 1024))
      expect(screen.getByText(/expected pattern/i)).toBeInTheDocument()
      expect(mutateAsyncMock).not.toHaveBeenCalled()
    })

    // #85: the empty state used to suggest names like chase_2026_04.csv, which this rejects.
    it.each(['chase_2026_04.csv', '2026_13.csv', '2026_00.csv'])('shows bad-name error for %s', (name) => {
      render(() => <DataImportPage />)
      dropFile(makeFile(name, 1024))
      expect(screen.getByText(/expected pattern/i)).toBeInTheDocument()
      expect(mutateAsyncMock).not.toHaveBeenCalled()
    })

    it('keeps the drop target non-interactive and exposes a separate browse button', () => {
      render(() => <DataImportPage />)
      const dropZone = screen.getByTestId('data-import-drop-zone')
      expect(dropZone).not.toHaveAttribute('role', 'button')
      expect(dropZone).not.toHaveAttribute('tabindex')
      expect(within(dropZone).getByRole('button', { name: 'Browse files' })).toBeInTheDocument()
    })

    it('does not advertise bank detection the ingestion does not do', () => {
      render(() => <DataImportPage />)
      expect(screen.queryByText(/detect your bank/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/detected automatically/i)).not.toBeInTheDocument()
    })

    // resourceQuerier's filename pattern is case-sensitive, so this would 400.
    it('shows bad-name error, not wrong-type, for an uppercase .CSV extension', () => {
      render(() => <DataImportPage />)
      dropFile(makeFile('2026_05.CSV', 1024))
      expect(screen.getByText(/expected pattern/i)).toBeInTheDocument()
      expect(screen.queryByText(/doesn't look like a CSV/i)).not.toBeInTheDocument()
      expect(mutateAsyncMock).not.toHaveBeenCalled()
    })

    /**
     * The upload bar delegates to Kobalte's Progress, which owns role="progressbar"
     * and the aria-value* attributes. Asserted rather than assumed — the hand-rolled
     * markup it replaced set those by hand, so a silent regression here would be
     * invisible without this.
     */
    it('exposes the upload bar as a labelled progressbar with value bounds', async () => {
      mutateAsyncMock.mockImplementation(() => new Promise(() => {}))
      setProgress(0.42)
      render(() => <DataImportPage />)
      dropFile(makeFile('2026_05.csv', 1024))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-uploading-card')).toBeInTheDocument()
      })

      const bar = screen.getByRole('progressbar', { name: 'Upload progress' })
      expect(bar).toHaveAttribute('aria-valuenow', '42')
      expect(bar).toHaveAttribute('aria-valuemin', '0')
      expect(bar).toHaveAttribute('aria-valuemax', '100')
      expect(screen.getByTestId('data-import-progress-pct')).toHaveTextContent('42%')
    })

    // Browsers/OSes report text/plain, application/octet-stream or '' for CSVs,
    // none of which resourceQuerier accepts — the page must send text/csv.
    it.each(['application/octet-stream', 'text/plain', '', 'application/vnd.ms-excel'])(
      'uploads a valid .csv as text/csv when the browser reports %j',
      async (type) => {
        mutateAsyncMock.mockImplementation(() => new Promise(() => {}))
        render(() => <DataImportPage />)
        const file = makeFile('2026_05.csv', 1024, type)
        dropFile(file)
        await waitFor(() => {
          expect(screen.getByTestId('data-import-uploading-card')).toBeInTheDocument()
        })
        expect(mutateAsyncMock).toHaveBeenCalledExactlyOnceWith({ file, contentType: 'text/csv' })
      },
    )
  })

  describe('state transitions', () => {
    it('transitions empty → uploading → success on successful upload', async () => {
      mutateAsyncMock.mockResolvedValue(null)
      render(() => <DataImportPage />)
      dropFile(makeFile('2026_05.csv', 2048))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-card')).toBeInTheDocument()
      })
      expect(screen.getByTestId('success-filename')).toHaveTextContent('2026_05.csv')
    })

    it('transitions empty → uploading → error-upload-failed when mutation rejects', async () => {
      mutateAsyncMock.mockRejectedValue(new Error('S3 PUT failed'))
      render(() => <DataImportPage />)
      dropFile(makeFile('2026_05.csv', 2048))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-error-card')).toBeInTheDocument()
      })
      expect(screen.getByText('S3 PUT failed')).toBeInTheDocument()
    })

    it('cancel during upload calls cancel() and returns to empty without showing an error', async () => {
      let rejectMutation: ((err: unknown) => void) | undefined
      mutateAsyncMock.mockImplementation(
        () =>
          new Promise((_, reject) => {
            rejectMutation = reject
          }),
      )
      render(() => <DataImportPage />)
      dropFile(makeFile('2026_05.csv', 2048))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-uploading-card')).toBeInTheDocument()
      })

      fireEvent.click(screen.getByTestId('data-import-cancel-button'))
      expect(cancelMock).toHaveBeenCalledOnce()

      // Simulate the upload rejecting with an AbortError after cancel(); the page should
      // suppress the error transition because the user cancelled.
      rejectMutation?.(new DOMException('canceled', 'AbortError'))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-drop-zone')).toBeInTheDocument()
      })
      expect(screen.queryByTestId('data-import-error-card')).not.toBeInTheDocument()
    })

    it("a stale upload's late rejection cannot clobber a newer upload's UI", async () => {
      // Set up two queued resolvers — first call gets reject1, second gets resolve2.
      const rejectFns: ((err: unknown) => void)[] = []
      const resolveFns: ((v: unknown) => void)[] = []
      mutateAsyncMock.mockImplementation(
        () =>
          new Promise((resolve, reject) => {
            rejectFns.push(reject)
            resolveFns.push(resolve)
          }),
      )
      render(() => <DataImportPage />)

      // Upload A (will be cancelled, then rejected late).
      dropFile(makeFile('2026_05.csv', 2048))
      await waitFor(() => {
        expect(screen.getByTestId('data-import-uploading-card')).toBeInTheDocument()
      })
      fireEvent.click(screen.getByTestId('data-import-cancel-button'))
      await waitFor(() => {
        expect(screen.getByTestId('data-import-drop-zone')).toBeInTheDocument()
      })

      // Upload B (in-flight).
      dropFile(makeFile('2026_06.csv', 2048))
      await waitFor(() => {
        expect(screen.getByTestId('data-import-uploading-card')).toBeInTheDocument()
      })

      // A rejects late — must NOT flip B's UI to error.
      rejectFns[0]!(new DOMException('A canceled late', 'AbortError'))
      // Give microtasks a chance to flush.
      await Promise.resolve()
      await Promise.resolve()
      expect(screen.queryByTestId('data-import-error-card')).not.toBeInTheDocument()
      expect(screen.getByTestId('data-import-uploading-card')).toBeInTheDocument()

      // B still resolves successfully.
      resolveFns[1]!(null)
      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-card')).toBeInTheDocument()
      })
      expect(screen.getByTestId('success-filename')).toHaveTextContent('2026_06.csv')
    })

    it('Import another from success returns to the empty state', async () => {
      mutateAsyncMock.mockResolvedValue(null)
      render(() => <DataImportPage />)
      dropFile(makeFile('2026_05.csv', 2048))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-card')).toBeInTheDocument()
      })

      fireEvent.click(screen.getByTestId('data-import-another-button'))
      expect(screen.getByTestId('data-import-drop-zone')).toBeInTheDocument()
      expect(resetMock).toHaveBeenCalled()
    })
  })

  describe('multiple files', () => {
    it('lets the picker choose several files', () => {
      render(() => <DataImportPage />)
      expect(screen.getByTestId('data-import-file-input')).toHaveAttribute('multiple')
    })

    it('uploads every chosen file through the picker, one after another', async () => {
      mutateAsyncMock.mockResolvedValue(null)
      render(() => <DataImportPage />)
      const a = makeFile('2026_04.csv', 1024)
      const b = makeFile('2026_05.csv', 1024)
      fireEvent.change(screen.getByTestId('data-import-file-input'), { target: { files: [a, b] } })

      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('2 files uploaded')
      })
      expect(mutateAsyncMock.mock.calls.map(([v]) => v)).toEqual([
        { file: a, contentType: 'text/csv' },
        { file: b, contentType: 'text/csv' },
      ])
      expect(resultRows()).toEqual([
        ['2026_04.csv', 'Uploaded', ''],
        ['2026_05.csv', 'Uploaded', ''],
      ])
    })

    it('waits for each upload to finish before starting the next, showing queue position', async () => {
      const pending = deferredUploads()
      render(() => <DataImportPage />)
      dropFiles(makeFile('2026_04.csv', 1024), makeFile('2026_05.csv', 1024), makeFile('2026_06.csv', 1024))

      await waitFor(() =>
        expect(screen.getByTestId('data-import-queue-position')).toHaveTextContent('1 of 3'),
      )
      expect(pending.map((p) => p.file.name)).toEqual(['2026_04.csv'])
      expect(screen.getByText('2026_04.csv')).toBeInTheDocument()

      pending[0]!.resolve(null)
      await waitFor(() =>
        expect(screen.getByTestId('data-import-queue-position')).toHaveTextContent('2 of 3'),
      )
      expect(pending.map((p) => p.file.name)).toEqual(['2026_04.csv', '2026_05.csv'])
      expect(screen.getByText('2026_05.csv')).toBeInTheDocument()
    })

    it('validates each file on its own and still uploads the valid ones', async () => {
      mutateAsyncMock.mockResolvedValue(null)
      render(() => <DataImportPage />)
      const good = makeFile('2026_05.csv', 1024)
      dropFiles(
        makeFile('notes.txt', 10, 'text/plain'),
        good,
        makeFile('2026_06.csv', 10 * 1_000 * 1_000 + 1),
        makeFile('export.csv', 1024),
      )

      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('1 of 4 files uploaded')
      })
      expect(mutateAsyncMock).toHaveBeenCalledExactlyOnceWith({ file: good, contentType: 'text/csv' })
      expect(resultRows()).toEqual([
        ['notes.txt', 'Rejected', "That doesn't look like a CSV"],
        ['2026_05.csv', 'Uploaded', ''],
        ['2026_06.csv', 'Rejected', 'This file is too large'],
        ['export.csv', 'Rejected', "Filename doesn't match the expected pattern"],
      ])
    })

    it('keeps going after a failed upload and reports its error', async () => {
      mutateAsyncMock.mockImplementation(({ file }) =>
        file.name === '2026_04.csv' ? Promise.reject(new Error('S3 PUT failed')) : Promise.resolve(null),
      )
      render(() => <DataImportPage />)
      dropFiles(makeFile('2026_04.csv', 1024), makeFile('2026_05.csv', 1024))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('1 of 2 files uploaded')
      })
      expect(mutateAsyncMock).toHaveBeenCalledTimes(2)
      expect(resultRows()).toEqual([
        ['2026_04.csv', 'Failed', 'S3 PUT failed'],
        ['2026_05.csv', 'Uploaded', ''],
      ])
    })

    it('rejects a second file with the same name instead of overwriting the first', async () => {
      mutateAsyncMock.mockResolvedValue(null)
      render(() => <DataImportPage />)
      const first = makeFile('2026_05.csv', 1024)
      dropFiles(first, makeFile('2026_05.csv', 2048))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('1 of 2 files uploaded')
      })
      expect(mutateAsyncMock).toHaveBeenCalledExactlyOnceWith({ file: first, contentType: 'text/csv' })
      expect(resultRows()[1]).toEqual(['2026_05.csv', 'Rejected', 'Same name as another file in this batch'])
    })

    it('lists every file when none of the batch is valid, without calling the API', async () => {
      render(() => <DataImportPage />)
      dropFiles(makeFile('a.txt', 10, 'text/plain'), makeFile('export.csv', 10))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('No files were uploaded')
      })
      expect(mutateAsyncMock).not.toHaveBeenCalled()
      expect(resultRows().map(([name, status]) => [name, status])).toEqual([
        ['a.txt', 'Rejected'],
        ['export.csv', 'Rejected'],
      ])
    })

    it('cancel stops the rest of the queue and reports what already happened', async () => {
      const pending = deferredUploads()
      render(() => <DataImportPage />)
      dropFiles(makeFile('2026_04.csv', 1024), makeFile('2026_05.csv', 1024), makeFile('2026_06.csv', 1024))

      await waitFor(() => expect(pending).toHaveLength(1))
      pending[0]!.resolve(null)
      await waitFor(() => expect(pending).toHaveLength(2))

      fireEvent.click(screen.getByTestId('data-import-cancel-button'))
      expect(cancelMock).toHaveBeenCalledOnce()
      pending[1]!.reject(new DOMException('canceled', 'AbortError'))

      await waitFor(() => {
        expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('1 of 3 files uploaded')
      })
      // Let the aborted upload's rejection settle; it must not start the third file.
      await Promise.resolve()
      await Promise.resolve()
      expect(pending).toHaveLength(2)
      expect(resultRows().map(([name, status]) => [name, status])).toEqual([
        ['2026_04.csv', 'Uploaded'],
        ['2026_05.csv', 'Cancelled'],
        ['2026_06.csv', 'Cancelled'],
      ])
    })

    it('Import more files from the summary returns to the empty state', async () => {
      mutateAsyncMock.mockResolvedValue(null)
      render(() => <DataImportPage />)
      dropFiles(makeFile('2026_04.csv', 1024), makeFile('2026_05.csv', 1024))

      await waitFor(() => expect(screen.getByTestId('data-import-results')).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'Import more files' }))
      expect(screen.getByTestId('data-import-drop-zone')).toBeInTheDocument()
      expect(resetMock).toHaveBeenCalled()
    })
  })
})
