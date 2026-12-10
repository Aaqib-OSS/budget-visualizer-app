import { render, screen } from '@solidjs/testing-library'
import { describe, expect, it } from 'vitest'
import type { Transaction } from '@types'
import TransactionsTableRowPrimaryColumn from '@components/transactions/table/TransactionsTableRowPrimaryColumn'

function makeRow(fields: Partial<Transaction> = {}): Transaction {
  return {
    id: 5,
    transaction_number: 'T5',
    date: '2026-05-01',
    description: 'Coffee',
    memo: 'Cafe',
    memo_id: 7,
    amount_debit: '-4.50',
    amount_credit: '0',
    ...fields,
  }
}

function renderColumn(row: Transaction, href?: string) {
  render(() => (
    <TransactionsTableRowPrimaryColumn
      row={row}
      isCredit={() => false}
      isMemoAmbiguous={() => true}
      href={href}
    />
  ))
}

describe('TransactionsTableRowPrimaryColumn', () => {
  it('shows the Needs review badge when review_status is pending', () => {
    renderColumn(makeRow({ review_status: 'pending' }))
    expect(screen.getByTestId('needs-review-5').textContent).toBe('Needs review')
  })

  it.each([['reviewed' as const], [null], [undefined]])('has no badge when review_status is %s', (status) => {
    renderColumn(makeRow({ review_status: status }))
    expect(screen.queryByTestId('needs-review-5')).toBeNull()
  })

  it('links the description to the edit page by default', () => {
    renderColumn(makeRow())
    expect(screen.getByTestId('transaction-link-5').getAttribute('href')).toBe(
      '/budget-visualizer/transactions/5/edit',
    )
  })

  it('links the description to href when given', () => {
    renderColumn(makeRow(), '/somewhere/else')
    expect(screen.getByTestId('transaction-link-5').getAttribute('href')).toBe('/somewhere/else')
  })
})
