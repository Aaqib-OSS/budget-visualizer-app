import { createMemo } from 'solid-js'
import type { Accessor } from 'solid-js'
import { useLocation, useNavigate } from '@solidjs/router'

export type TransactionsTab = 'recent' | 'pending'

/**
 * The Transactions page tab, held in the URL as `tab=pending`; absent or any other
 * value is Recent. `setTab` replaces the history entry and keeps every other param,
 * so the filter params survive a trip through Pending.
 */
export function useTransactionsTab(): {
  tab: Accessor<TransactionsTab>
  setTab: (t: TransactionsTab) => void
} {
  const loc = useLocation()
  const navigate = useNavigate()

  const tab = createMemo<TransactionsTab>(() =>
    new URLSearchParams(loc.search).get('tab') === 'pending' ? 'pending' : 'recent',
  )

  function setTab(next: TransactionsTab) {
    const sp = new URLSearchParams(loc.search)
    if (next === 'pending') sp.set('tab', 'pending')
    else sp.delete('tab')
    const qs = sp.toString()
    const search = qs ? '?' + qs : ''
    navigate(`${loc.pathname}${search}${loc.hash ?? ''}`, { replace: true })
  }

  return { tab, setTab }
}
