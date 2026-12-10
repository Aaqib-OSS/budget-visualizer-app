import type { PendingTransaction, Transaction } from '@types'
import { parsePendingTransactionData } from '../helpers/parsePendingTransactionData'
import { parseRow } from './pendingTransactionsTableUtils'

/** Why a pending row's Assign button is disabled when `isApprovable` is false. */
export const PENDING_NOT_APPROVABLE_REASON = "No transaction number — can't be approved"

function nonBlank(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== ''
  return typeof value === 'number'
}

/**
 * Whether the backend can approve this row: it needs a transaction number, from the
 * column or else the `transaction_data` jsonb. Mirrors resourceQuerier's
 * `resolveTransactionNumber`, which trims both and rejects blanks.
 */
export function isApprovable(row: PendingTransaction): boolean {
  return nonBlank(row.transaction_number) || nonBlank(parsePendingTransactionData(row)?.transaction_number)
}

/**
 * A pending row as a `Transaction` for the shared row; its `id` is the pending id.
 * `budget_category` is blanked: a pending row is unapproved by definition, and a
 * category from `assigned_category` or the jsonb would render a pill instead of the
 * Assign button (and a pill click sets the Recent tab's category filter).
 */
export function toPendingListRow(row: PendingTransaction): Transaction {
  return { ...parseRow(row), budget_category: '' }
}
