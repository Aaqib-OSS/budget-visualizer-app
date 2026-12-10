import type { PendingTransaction, Transaction } from '@types'
import { parsePendingTransactionData } from '../helpers/parsePendingTransactionData'

export function parseRow(row: PendingTransaction): Transaction {
  const transactionData = parsePendingTransactionData(row)
  return {
    id: row.id,
    transaction_number: transactionData?.transaction_number?.toString() || `PENDING-${row.id}`,
    date: transactionData?.date || '',
    description: transactionData?.description || '',
    memo: transactionData?.memo || '',
    amount_debit: transactionData?.amount_debit?.toString() || row.amount_debit || '0.00',
    amount_credit: transactionData?.amount_credit?.toString() || '0.00',
    balance: transactionData?.balance?.toString() || '',
    check_number: transactionData?.check_number || '',
    fees: transactionData?.fees?.toString() || '',
    budget_category: row.assigned_category || transactionData?.budget_category || '',
  }
}
