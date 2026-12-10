import type { Locator, Page } from '@playwright/test'

/** The Pending tab of the Transactions page. */
export class PendingTransactionsPage {
  readonly page: Page
  readonly pendingTab: Locator
  readonly recentTab: Locator
  readonly list: Locator
  readonly errorAlert: Locator

  constructor(page: Page) {
    this.page = page
    this.pendingTab = page.getByTestId('transactions-tab-pending')
    this.recentTab = page.getByTestId('transactions-tab-recent')
    this.list = page.getByTestId('pending-transactions-list')
    this.errorAlert = page.getByTestId('pending-transactions-error-alert')
  }

  async goto() {
    await this.page.goto('/budget-visualizer/transactions?tab=pending')
  }

  assignCategoryButton(id: number | string): Locator {
    return this.page.getByTestId(`assign-category-${id}`)
  }
}
