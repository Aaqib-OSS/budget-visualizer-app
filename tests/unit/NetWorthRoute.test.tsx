import { flush } from 'solid-js'
import { cleanup, render, screen } from '@solidjs/testing-library'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthState } from '@stores/authStore'

vi.mock('@api/netWorth/fetchNetWorth', () => ({ fetchNetWorth: () => Promise.resolve([]) }))
vi.mock('@api/netWorth/fetchFinancialAccounts', () => ({ fetchFinancialAccounts: () => Promise.resolve([]) }))
vi.mock('@api/netWorth/fetchLiabilities', () => ({ fetchLiabilities: () => Promise.resolve([]) }))

// jsdom does not implement scrollTo; the router calls it on navigation.
window.scrollTo = () => {}

const { default: App } = await import('../../src/App')

describe('/budget-visualizer/net-worth route', () => {
  beforeEach(() => {
    setAuthState((s) => {
      s.isUserAuthenticated = true
    })
    flush()
    window.history.pushState({}, '', '/budget-visualizer/net-worth')
  })
  afterEach(() => {
    // Unmount before logging out; see RecurringRoute.test for why.
    cleanup()
    setAuthState((s) => {
      s.isUserAuthenticated = false
    })
    flush()
    window.history.pushState({}, '', '/')
  })

  it('mounts the net worth page inside the app shell', async () => {
    render(() => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <App />
      </QueryClientProvider>
    ))
    expect(await screen.findByTestId('net-worth-page')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Net worth' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Net worth' })).toHaveClass('bg-brand')
  })
})
