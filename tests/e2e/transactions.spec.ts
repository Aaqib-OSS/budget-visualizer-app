import { authenticatedTest as test, expect } from './fixtures/fixtures'

test.describe('Transactions (authenticated)', () => {
  test('loads transactions shell and timeframe controls', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await expect(transactionsPage.yearSelect).toBeVisible()
    await expect(transactionsPage.monthSelect).toBeVisible()
    await expect(transactionsPage.weekSelect).toBeVisible()
    await expect(transactionsPage.daySelect).toBeVisible()
  })

  test('navigates to memos via sidebar', async ({ transactionsPage, sidebar, memosPage }) => {
    await transactionsPage.goto()
    await sidebar.navigateToMemos()
    await expect(transactionsPage.page).toHaveURL(/\/budget-visualizer\/memos$/)
    await expect(memosPage.heading).toBeVisible()
  })

  test('navigates to budget categories page', async ({ transactionsPage, sidebar, budgetCategoriesPage }) => {
    await transactionsPage.goto()
    await sidebar.navigateToBudgetCategories()
    await expect(transactionsPage.page).toHaveURL(/\/budget-visualizer\/budget-categories$/)
    await expect(budgetCategoriesPage.heading).toBeVisible()
  })

  test('sidebar navigation links are visible', async ({ transactionsPage, sidebar }) => {
    await transactionsPage.goto()
    await expect(sidebar.nav).toBeVisible()
    await expect(sidebar.transactionsLink).toBeVisible()
    await expect(sidebar.pendingLink).toBeVisible()
    await expect(sidebar.memosLink).toBeVisible()
    await expect(sidebar.budgetCategoriesLink).toBeVisible()
    await expect(sidebar.loanCalculatorLink).toBeVisible()
  })

  test('period header shows default heading when no filter active', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.periodHeader).toBeVisible({ timeout: 30_000 })
    await expect(transactionsPage.periodHeader.getByRole('heading', { name: 'Transactions' })).toBeVisible()
  })

  test('summary stats cards are hidden when no filter is active', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await expect(transactionsPage.summaryCreditsCard).not.toBeVisible()
    await expect(transactionsPage.summaryDebitsCard).not.toBeVisible()
    await expect(transactionsPage.summaryCategoriesCard).not.toBeVisible()
  })

  test('clear button is hidden when no filter is active', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await expect(transactionsPage.clearButton).not.toBeVisible()
  })

  test('inline clear buttons are hidden when no filter is active', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await expect(transactionsPage.yearClearButton).not.toBeVisible()
    await expect(transactionsPage.monthClearButton).not.toBeVisible()
    await expect(transactionsPage.weekClearButton).not.toBeVisible()
    await expect(transactionsPage.dayClearButton).not.toBeVisible()
  })
})

test.describe('View mode filtering', () => {
  test('selecting a year activates year view and shows inline clear', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.periodLabel).toBeVisible()
    await expect(transactionsPage.periodLabel).toHaveText('2025')
    await expect(transactionsPage.summaryCreditsCard).toBeVisible()
    await expect(transactionsPage.summaryDebitsCard).toBeVisible()
    await expect(transactionsPage.summaryCategoriesCard).toBeVisible()
    await expect(transactionsPage.clearButton).toBeVisible()
    await expect(transactionsPage.yearClearButton).toBeVisible()
  })

  // #82: the mock answers the totals query for the whole filter but returns no list
  // rows for a period, so these figures can only have come from the server totals.
  test('summary cards show server totals for the whole filter, not the loaded rows', async ({
    transactionsPage,
  }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.summaryDebitsCard).toContainText('$49.81')
    await expect(transactionsPage.summaryDebitsCard).toContainText('2 expense transactions')
    await expect(transactionsPage.summaryCreditsCard).toContainText('$2,000.00')
    await expect(transactionsPage.summaryCreditsCard).toContainText('1 income transaction')
  })

  test('selecting a month activates month view and shows inline clear', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectMonth('01-2025')
    await expect(transactionsPage.periodLabel).toBeVisible()
    await expect(transactionsPage.periodLabel).toHaveText('January 2025')
    await expect(transactionsPage.monthClearButton).toBeVisible()
  })

  test('selecting a new filter clears the previous one', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectMonth('01-2025')
    await expect(transactionsPage.periodLabel).toHaveText('January 2025')
    // now select a year — month should reset
    await transactionsPage.selectYear('2024')
    await expect(transactionsPage.periodLabel).toHaveText('2024')
    await expect(transactionsPage.monthSelect).toHaveValue('')
  })

  test('clear button resets all filters and hides summary stats', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.summaryCreditsCard).toBeVisible()
    await transactionsPage.clearFilters()
    await expect(transactionsPage.yearSelect).toHaveValue('')
    await expect(transactionsPage.monthSelect).toHaveValue('')
    await expect(transactionsPage.weekSelect).toHaveValue('')
    await expect(transactionsPage.daySelect).toHaveValue('')
    await expect(transactionsPage.summaryCreditsCard).not.toBeVisible()
  })

  test('prev/next navigation buttons appear for year view', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.prevPeriodButton).toBeVisible()
    await expect(transactionsPage.nextPeriodButton).toBeVisible()
  })

  test('prev navigates to older period, next to newer', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    // Select 2025 (newest) — Next should be disabled, Prev goes to 2024
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.periodLabel).toHaveText('2025')
    await expect(transactionsPage.nextPeriodButton).toBeDisabled()
    await expect(transactionsPage.prevPeriodButton).toBeEnabled()
    // Go to previous (older) — 2024
    await transactionsPage.clickPrevPeriod()
    await expect(transactionsPage.periodLabel).toHaveText('2024')
    // Now Prev should be disabled (oldest), Next should be enabled
    await expect(transactionsPage.prevPeriodButton).toBeDisabled()
    await expect(transactionsPage.nextPeriodButton).toBeEnabled()
  })

  test('inline clear button on select resets filters', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.yearClearButton).toBeVisible()
    await transactionsPage.clearYear()
    await expect(transactionsPage.yearSelect).toHaveValue('')
    await expect(transactionsPage.summaryCreditsCard).not.toBeVisible()
    await expect(transactionsPage.yearClearButton).not.toBeVisible()
  })

  test('inline clear button on month select resets filters', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectMonth('01-2025')
    await expect(transactionsPage.monthClearButton).toBeVisible()
    await transactionsPage.clearMonth()
    await expect(transactionsPage.monthSelect).toHaveValue('')
    await expect(transactionsPage.summaryCreditsCard).not.toBeVisible()
    await expect(transactionsPage.monthClearButton).not.toBeVisible()
  })

  test('clear button in nav group clears the active filter', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.periodLabel).toHaveText('2025')
    await transactionsPage.page.getByTestId('period-header-clear').click()
    await expect(transactionsPage.periodLabel).not.toBeVisible()
    await expect(transactionsPage.summaryCreditsCard).not.toBeVisible()
    await expect(transactionsPage.yearSelect).toHaveValue('')
  })
})

test.describe('Transaction list filtering', () => {
  test('selecting a year triggers a filtered API request', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })

    // Intercept the transactions list API call (has limit/offset, no summary flags)
    const requestPromise = transactionsPage.page.waitForRequest((req) => {
      if (req.method() !== 'GET') return false
      const url = new URL(req.url())
      return (
        url.pathname.endsWith('/transactions') &&
        url.searchParams.get('timeFrame') === 'year' &&
        url.searchParams.get('date') === '2025' &&
        url.searchParams.has('limit') &&
        url.searchParams.has('offset')
      )
    })

    await transactionsPage.selectYear('2025')
    const request = await requestPromise
    expect(request).toBeTruthy()
  })

  test('selecting a month triggers a filtered API request', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })

    const requestPromise = transactionsPage.page.waitForRequest((req) => {
      if (req.method() !== 'GET') return false
      const url = new URL(req.url())
      return (
        url.pathname.endsWith('/transactions') &&
        url.searchParams.get('timeFrame') === 'month' &&
        url.searchParams.get('date') === '01-2025' &&
        url.searchParams.has('limit') &&
        url.searchParams.has('offset')
      )
    })

    await transactionsPage.selectMonth('01-2025')
    const request = await requestPromise
    expect(request).toBeTruthy()
  })

  test('changing filter clears stale data and refetches', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })

    // Select year — API returns [] so empty state should show
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.page.getByText('No transactions for the current filters.')).toBeVisible()

    // Switch to month — should also trigger list refetch
    const requestPromise = transactionsPage.page.waitForRequest((req) => {
      if (req.method() !== 'GET') return false
      const url = new URL(req.url())
      return (
        url.pathname.endsWith('/transactions') &&
        url.searchParams.get('timeFrame') === 'month' &&
        url.searchParams.get('date') === '01-2025' &&
        url.searchParams.has('limit') &&
        url.searchParams.has('offset')
      )
    })

    await transactionsPage.selectMonth('01-2025')
    const request = await requestPromise
    expect(request).toBeTruthy()
    await expect(transactionsPage.page.getByText('No transactions for the current filters.')).toBeVisible()
  })
})

test.describe('URL param sync', () => {
  test('selecting a filter updates the URL', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.page).toHaveURL(/[?&]year=2025/)
  })

  test('loading with ?month= restores the filter', async ({ transactionsPage }) => {
    await transactionsPage.page.goto('/budget-visualizer/transactions?month=01-2025')
    await expect(transactionsPage.periodLabel).toBeVisible({ timeout: 30_000 })
    await expect(transactionsPage.periodLabel).toHaveText('January 2025')
    await expect(transactionsPage.summaryCreditsCard).toBeVisible()
  })

  test('clearing filters removes URL params', async ({ transactionsPage }) => {
    await transactionsPage.goto()
    await expect(transactionsPage.filtersSection).toBeVisible({ timeout: 30_000 })
    await transactionsPage.selectYear('2025')
    await expect(transactionsPage.page).toHaveURL(/[?&]year=2025/)
    await transactionsPage.clearFilters()
    await expect(transactionsPage.page).not.toHaveURL(/[?&]year=/)
  })
})

test.describe('Spending by Category dropdown', () => {
  test('lists every budget category and picking one does not filter the table', async ({
    transactionsPage,
  }) => {
    await transactionsPage.goto()
    const select = transactionsPage.budgetCategoryTitleSelect
    await expect(select).toBeEnabled({ timeout: 30_000 })
    // The mocked period has no spending, so these all come from /budget-categories.
    await expect(select.locator('option:not([value=""])')).toHaveText([
      'Entertainment',
      'Entertainment - Hobbies',
      'Entertainment - Subscriptions',
      'Food',
      'Food - Groceries',
      'Food - Restaurants',
    ])

    await select.selectOption('Food - Groceries')
    await expect(select).toHaveValue('Food - Groceries')
    await expect(transactionsPage.budgetCategoryFilterChip).toHaveCount(0)
    await expect(transactionsPage.page).not.toHaveURL(/budgetCategory=/)
  })
})
