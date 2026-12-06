import type { Locator, Page } from '@playwright/test'

/**
 * The net-worth page's bank-linking surface: Link account, the link dialog, the stubbed
 * Plaid Link frame, and the linked-banks list with Reconnect and Remove.
 */
export class NetWorthLinkPage {
  readonly page: Page
  readonly root: Locator
  readonly emptyState: Locator
  readonly pageWarnings: Locator
  readonly linkAccountButton: Locator

  readonly dialog: Locator
  readonly continueButton: Locator
  readonly result: Locator
  readonly closeButton: Locator
  readonly duplicate: Locator
  readonly duplicateConfirm: Locator
  readonly duplicateLinkAnyway: Locator
  readonly duplicateCancel: Locator

  /** The test frame the `window.Plaid` stub appends to <body>, as real Plaid Link does. */
  readonly plaidFrame: Locator
  readonly plaidSuccess: Locator
  readonly plaidExit: Locator

  readonly linkedBanks: Locator
  readonly linkedBanksWarnings: Locator
  readonly removeDialog: Locator
  readonly removeConfirm: Locator

  constructor(page: Page) {
    this.page = page
    this.root = page.getByTestId('net-worth-page')
    this.emptyState = page.getByTestId('net-worth-empty-state')
    this.pageWarnings = page.getByTestId('net-worth-warnings')
    this.linkAccountButton = page.getByTestId('net-worth-link-account')

    this.dialog = page.getByTestId('link-account-dialog')
    this.continueButton = page.getByTestId('link-account-continue')
    this.result = page.getByTestId('link-account-result')
    this.closeButton = page.getByTestId('link-account-close')
    this.duplicate = page.getByTestId('link-account-duplicate')
    this.duplicateConfirm = page.getByTestId('link-account-duplicate-confirm')
    this.duplicateLinkAnyway = page.getByTestId('link-account-duplicate-link-anyway')
    this.duplicateCancel = page.getByTestId('link-account-duplicate-cancel')

    this.plaidFrame = page.getByTestId('plaid-stub')
    this.plaidSuccess = page.getByTestId('plaid-stub-success')
    this.plaidExit = page.getByTestId('plaid-stub-exit')

    this.linkedBanks = page.getByTestId('linked-banks')
    this.linkedBanksWarnings = page.getByTestId('linked-banks-warnings')
    this.removeDialog = page.getByTestId('remove-bank-dialog')
    this.removeConfirm = page.getByTestId('remove-bank-confirm')
  }

  product(value: 'investments' | 'liabilities' | 'identity'): Locator {
    return this.page.getByTestId(`link-account-product-${value}`)
  }

  bankRow(itemId: string): Locator {
    return this.page.getByTestId(`linked-bank-${itemId}`)
  }

  reconnectButton(itemId: string): Locator {
    return this.page.getByTestId(`linked-bank-reconnect-${itemId}`)
  }

  removeButton(itemId: string): Locator {
    return this.page.getByTestId(`linked-bank-remove-${itemId}`)
  }

  warningReconnectButton(itemId: string): Locator {
    return this.page.getByTestId(`item-warning-reconnect-${itemId}`)
  }

  account(id: number): Locator {
    return this.page.getByTestId(`net-worth-account-${id}`)
  }

  async goto() {
    await this.page.goto('/budget-visualizer/net-worth')
  }

  /** Open the dialog, pick a product and continue into (stubbed) Plaid Link. */
  async startLinking(product: 'investments' | 'liabilities' | 'identity' = 'identity') {
    await this.linkAccountButton.click()
    await this.product(product).check()
    await this.continueButton.click()
  }
}
