/** Why a file was turned away before any request was made. */
export type ImportRejection = 'wrong-type' | 'too-large' | 'bad-name' | 'duplicate'

/** What happened to one file the user chose or dropped. */
export type ImportFileResult =
  | { file: File; status: 'uploaded' }
  | { file: File; status: 'rejected'; reason: ImportRejection }
  | { file: File; status: 'failed'; message: string }
  | { file: File; status: 'cancelled' }

export const REJECTION_COPY: Record<ImportRejection, { title: string; body: string }> = {
  'wrong-type': {
    title: "That doesn't look like a CSV",
    body: 'We can only import CSV files. Save your bank export as .csv and try again.',
  },
  'too-large': {
    title: 'This file is too large',
    body: 'Files must be under 10 MB. Split your CSV into smaller files — one per month works well.',
  },
  'bad-name': {
    title: "Filename doesn't match the expected pattern",
    body: 'The bucket-to-DB lambda expects YYYY_MM.csv (e.g. 2026_05.csv). Rename the file and try again.',
  },
  duplicate: {
    title: 'Same name as another file in this batch',
    body: 'Both would upload to the same key, so the second would overwrite the first. Only the first was uploaded.',
  },
}
