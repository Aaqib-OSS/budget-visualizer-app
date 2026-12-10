import { authenticatedTest as test, expect } from './fixtures/fixtures'

test.describe('Pending transactions tab', () => {
  test('old pending URL redirects to the Pending tab', async ({ page, pendingTransactionsPage }) => {
    await page.goto('/budget-visualizer/transactions/pending')
    await expect(page).toHaveURL(/\/budget-visualizer\/transactions\?tab=pending/)
    await expect(pendingTransactionsPage.list).toBeVisible({ timeout: 10_000 })
  })

  test('lists pending rows under the Pending review title', async ({ pendingTransactionsPage }) => {
    await pendingTransactionsPage.goto()
    await expect(pendingTransactionsPage.list).toBeVisible({ timeout: 10_000 })
    await expect(pendingTransactionsPage.page.getByText('Pending review')).toBeVisible()
    await expect(pendingTransactionsPage.assignCategoryButton(500)).toBeVisible()
    await expect(pendingTransactionsPage.assignCategoryButton(501)).toBeVisible()
  })

  test('assigning a category on Pending removes the row', async ({ page, pendingTransactionsPage }) => {
    await pendingTransactionsPage.goto()
    await pendingTransactionsPage.assignCategoryButton(500).click({ timeout: 30_000 })
    await expect(page.getByTestId('category-tree-select-dialog')).toBeVisible({ timeout: 5_000 })

    const patch = page.waitForRequest(
      (req) => req.method() === 'PATCH' && req.url().includes('/transactions/pending/500'),
    )
    await page.getByRole('button', { name: /Groceries/ }).click()
    expect((await patch).postDataJSON()).toHaveProperty('budgetCategory')

    await expect(pendingTransactionsPage.assignCategoryButton(500)).toHaveCount(0, { timeout: 10_000 })
    await expect(pendingTransactionsPage.assignCategoryButton(501)).toBeVisible()
  })

  test('row without transaction number has a disabled assign button', async ({
    page,
    pendingTransactionsPage,
  }) => {
    await pendingTransactionsPage.goto()
    await expect(pendingTransactionsPage.assignCategoryButton(501)).toBeDisabled({ timeout: 10_000 })
    await expect(pendingTransactionsPage.assignCategoryButton(500)).toBeEnabled()
    await expect(page.getByTestId('assign-disabled-reason-501')).toContainText(
      "No transaction number — can't be approved",
    )
  })

  test('Recent shows Needs review for a pending twin', async ({ page, transactionsPage }) => {
    await transactionsPage.goto()
    await expect(page.getByTestId('needs-review-100')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('needs-review-101')).toHaveCount(0)
  })
})
