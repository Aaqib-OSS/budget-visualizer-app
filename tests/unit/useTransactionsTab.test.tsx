import { flush } from 'solid-js'
import { useLocation } from '@solidjs/router'
import { render } from '@solidjs/testing-library'
import { describe, expect, it } from 'vitest'
import MemoryRouterShell from '@mocks/MemoryRouterShell'
import { useTransactionsTab } from '@components/transactions/table/useTransactionsTab'
import type { JSX } from '@solidjs/web'

type Harness = {
  tab: () => 'recent' | 'pending'
  setTab: (t: 'recent' | 'pending') => void
  search: () => string
}

function mountAt(path: string): Harness {
  const out = {} as Harness
  function Probe() {
    const { tab, setTab } = useTransactionsTab()
    const loc = useLocation()
    Object.assign(out, { tab, setTab, search: () => loc.search })
    return null
  }
  render((): JSX.Element => (
    <MemoryRouterShell initialPath={path}>
      <Probe />
    </MemoryRouterShell>
  ))
  flush()
  return out
}

describe('useTransactionsTab', () => {
  it.each([
    ['/budget-visualizer/transactions', 'recent'],
    ['/budget-visualizer/transactions?tab=pending', 'pending'],
    ['/budget-visualizer/transactions?tab=recent', 'recent'],
    ['/budget-visualizer/transactions?tab=PENDING', 'recent'],
    ['/budget-visualizer/transactions?tab=other&memoId=3', 'recent'],
  ] as const)('%s → %s', (path, expected) => {
    expect(mountAt(path).tab()).toBe(expected)
  })

  it("setTab('pending') adds tab=pending and keeps the other params", () => {
    const h = mountAt('/budget-visualizer/transactions?memoId=3')
    h.setTab('pending')
    flush()
    expect(h.search()).toBe('?memoId=3&tab=pending')
    expect(h.tab()).toBe('pending')
  })

  it("setTab('recent') removes tab and keeps memoId", () => {
    const h = mountAt('/budget-visualizer/transactions?tab=pending&memoId=3')
    h.setTab('recent')
    flush()
    expect(h.search()).toBe('?memoId=3')
    expect(h.tab()).toBe('recent')
  })
})
