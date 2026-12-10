import { describe, expect, it } from 'vitest'
import type { PendingTransaction } from '@types'
import {
  PENDING_NOT_APPROVABLE_REASON,
  isApprovable,
  toPendingListRow,
} from '@components/transactions/pending/toPendingListRow'

const pending = (over: Partial<PendingTransaction>) =>
  ({
    id: 9,
    created_at: '2026-12-01T00:00:00Z',
    transaction_data: {},
    amount_debit: '12.50',
    transaction_date: '2026-12-01',
    memo_name: 'COFFEE',
    status: 'pending',
    ...over,
  }) as PendingTransaction

describe('isApprovable', () => {
  it('is true when the column carries a transaction number', () => {
    expect(isApprovable(pending({ transaction_number: 'T-1' }))).toBe(true)
  })

  it('is true when only the jsonb carries one', () => {
    expect(
      isApprovable(
        pending({ transaction_number: null, transaction_data: { transaction_number: 'T-2' } as never }),
      ),
    ).toBe(true)
  })

  it('reads a jsonb number from a JSON string', () => {
    expect(isApprovable(pending({ transaction_data: JSON.stringify({ transaction_number: 'T-3' }) }))).toBe(
      true,
    )
  })

  it('is false when both are blank or missing', () => {
    expect(
      isApprovable(
        pending({ transaction_number: '   ', transaction_data: { transaction_number: ' ' } as never }),
      ),
    ).toBe(false)
    expect(isApprovable(pending({}))).toBe(false)
    expect(isApprovable(pending({ transaction_data: 'not json' }))).toBe(false)
  })
})

describe('toPendingListRow', () => {
  it('maps onto a Transaction keyed by the pending id', () => {
    const row = toPendingListRow(
      pending({ transaction_data: { description: 'Coffee', memo: 'COFFEE', date: '2026-12-01' } as never }),
    )
    expect(row).toMatchObject({ id: 9, description: 'Coffee', memo: 'COFFEE', amount_debit: '12.50' })
  })

  it('blanks budget_category: a pending row is unapproved, whatever its jsonb or assigned category says', () => {
    expect(
      toPendingListRow(pending({ transaction_data: { budget_category: 'Food' } as never })).budget_category,
    ).toBe('')
    expect(toPendingListRow(pending({ assigned_category: 'Rent' })).budget_category).toBe('')
  })
})

describe('PENDING_NOT_APPROVABLE_REASON', () => {
  it('is the disabled-assign copy', () => {
    expect(PENDING_NOT_APPROVABLE_REASON).toBe("No transaction number — can't be approved")
  })
})
