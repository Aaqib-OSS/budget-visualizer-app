import { isValidImportFilename } from '@components/dataImport/helpers/isValidImportFilename'
import type { ImportRejection } from '@components/dataImport/helpers/importFileResult'

export const MAX_IMPORT_FILE_BYTES = 10 * 1_000 * 1_000

/**
 * Checks one file before upload; `null` means it may go.
 *
 * Validates on the filename only — browsers report inconsistent MIME types for
 * CSVs (text/csv, application/vnd.ms-excel, application/octet-stream,
 * text/plain, ''), so requiring a specific type rejects valid files.
 * The extension check is case-insensitive: `2026_05.CSV` is a CSV, so it
 * belongs under bad-name (rename to `.csv`), not wrong-type.
 */
export function validateImportFile(file: File): ImportRejection | null {
  if (!file.name.toLowerCase().endsWith('.csv')) return 'wrong-type'
  if (file.size > MAX_IMPORT_FILE_BYTES) return 'too-large'
  if (!isValidImportFilename(file.name)) return 'bad-name'
  return null
}
