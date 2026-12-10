import type { PendingTransaction, Transaction } from '@types'
import { parsePendingTransactionData } from '../helpers/parsePendingTransactionData'
import { parseRow } from './pendingTransactionsTableUtils'

function nonBlank(value: unknown): boolean {
  return value != null && String(value).trim() !== ''
}

/**
 * Whether the backend can approve this row: it needs a transaction number, from the
 * column or else the `transaction_data` jsonb. Mirrors resourceQuerier's
 * `resolveTransactionNumber`, which trims both and rejects blanks.
 */
export function isApprovable(row: PendingTransaction): boolean {
  return nonBlank(row.transaction_number) || nonBlank(parsePendingTransactionData(row)?.transaction_number)
}

/** A pending row as a `Transaction` for the shared row; its `id` is the pending id. */
export function toPendingListRow(row: PendingTransaction): Transaction {
  return parseRow(row)
}
