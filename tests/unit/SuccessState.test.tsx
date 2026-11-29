import { fireEvent, render, screen } from '@solidjs/testing-library'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routerState, resetRouterState } from '../setup/mockRouter'
import { DEFAULT_AUTHENTICATED_ROUTE } from '@utils/authRoutes'
import type { ImportFileResult } from '@components/dataImport/helpers/importFileResult'

vi.mock('@solidjs/router', async () => (await import('../setup/mockRouter')).mockRouterModule())

const { default: SuccessState } = await import('@components/dataImport/SuccessState')

const file = (name: string) => new File(['x'], name, { type: 'text/csv' })
const uploaded = (name: string): ImportFileResult => ({ file: file(name), status: 'uploaded' })

describe('SuccessState', () => {
  beforeEach(() => {
    resetRouterState()
  })

  it('names the uploaded file', () => {
    render(() => <SuccessState results={[uploaded('2026_03.csv')]} onImportAnother={() => {}} />)
    expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('Upload complete')
    expect(screen.getByTestId('success-filename')).toHaveTextContent('2026_03.csv')
    expect(screen.queryByTestId('data-import-results')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import another file/i })).toBeInTheDocument()
  })

  it('"View transactions" goes to the default authenticated route', () => {
    render(() => <SuccessState results={[uploaded('2026_03.csv')]} onImportAnother={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /view transactions/i }))
    expect(routerState.navigate).toHaveBeenCalledWith(DEFAULT_AUTHENTICATED_ROUTE)
  })

  it('"Import another file" hands control back without navigating', () => {
    const onImportAnother = vi.fn()
    render(() => <SuccessState results={[uploaded('2026_03.csv')]} onImportAnother={onImportAnother} />)
    fireEvent.click(screen.getByTestId('data-import-another-button'))
    expect(onImportAnother).toHaveBeenCalledOnce()
    expect(routerState.navigate).not.toHaveBeenCalled()
  })

  describe('a batch of files', () => {
    it('names every uploaded file and counts them in the title', () => {
      render(() => (
        <SuccessState
          results={[uploaded('2026_03.csv'), uploaded('2026_04.csv')]}
          onImportAnother={() => {}}
        />
      ))
      expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('2 files uploaded')
      expect(screen.getAllByTestId('data-import-result-filename').map((el) => el.textContent)).toEqual([
        '2026_03.csv',
        '2026_04.csv',
      ])
      expect(screen.getAllByTestId('data-import-result-status').map((el) => el.textContent)).toEqual([
        'Uploaded',
        'Uploaded',
      ])
      expect(screen.getByRole('button', { name: /import more files/i })).toBeInTheDocument()
    })

    it('says why each file that did not upload was left out', () => {
      render(() => (
        <SuccessState
          results={[
            uploaded('2026_03.csv'),
            { file: file('export.csv'), status: 'rejected', reason: 'bad-name' },
            { file: file('2026_04.csv'), status: 'failed', message: 'S3 PUT failed' },
            { file: file('2026_05.csv'), status: 'cancelled' },
          ]}
          onImportAnother={() => {}}
        />
      ))
      expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('1 of 4 files uploaded')
      const rows = screen.getAllByTestId('data-import-result-row')
      expect(rows.map((r) => r.dataset.status)).toEqual(['uploaded', 'rejected', 'failed', 'cancelled'])
      expect(rows[0]).not.toHaveTextContent(/expected pattern|failed|cancelled/i)
      expect(rows[1]).toHaveTextContent("Filename doesn't match the expected pattern")
      expect(rows[2]).toHaveTextContent('S3 PUT failed')
      expect(rows[3]).toHaveTextContent(/import was cancelled/i)
    })

    it('does not claim success when nothing uploaded', () => {
      render(() => (
        <SuccessState
          results={[
            { file: file('a.txt'), status: 'rejected', reason: 'wrong-type' },
            { file: file('b.txt'), status: 'rejected', reason: 'wrong-type' },
          ]}
          onImportAnother={() => {}}
        />
      ))
      expect(screen.getByTestId('data-import-success-title')).toHaveTextContent('No files were uploaded')
      expect(screen.queryByText(/queued for ingestion|new rows usually appear/i)).not.toBeInTheDocument()
    })
  })
})
