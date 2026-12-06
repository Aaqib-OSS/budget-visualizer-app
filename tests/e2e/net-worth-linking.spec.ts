import type { Page, Route } from '@playwright/test'
import { authenticatedTest as test, expect } from './fixtures/fixtures'
import { E2E_ADMIN_USER } from './fixtures/auth-storage'

const PLAID_SCRIPT = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'
const PUBLIC_TOKEN = 'public-sandbox-test'

type LinkedItem = { itemId: string; institutionId: string | null; institutionName: string | null }
type Logged = { method: string; path: string; body: unknown }

const OLD_ITEM: LinkedItem = { itemId: 'item-old', institutionId: 'ins_1', institutionName: 'Test Bank' }

function account(id: number, itemId: string, over: Record<string, unknown> = {}) {
  return {
    id,
    itemId,
    name: `Checking ${id}`,
    officialName: null,
    mask: '0000',
    type: 'depository',
    subtype: 'checking',
    isoCurrencyCode: 'USD',
    isActive: true,
    closedOn: null,
    latestBalance: 1234.5,
    latestBalanceDate: '2026-12-01',
    institutionName: 'Test Bank',
    itemStatus: 'ok',
    itemError: null,
    lastSyncedAt: '2026-12-05T12:00:00Z',
    countsTowardNetWorth: true,
    ...over,
  }
}

/**
 * Stands in for Plaid Link. `create(config)` returns `{ open, destroy }`; `open()` appends a frame
 * to <body>, as the real Link does with its iframe, with buttons that call back like Plaid.
 * The test clicks them for real, so anything blocking body-level pointer events fails it.
 */
async function stubPlaid(page: Page) {
  await page.route(PLAID_SCRIPT, (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  )
  await page.addInitScript(
    ({ publicToken }) => {
      type Config = {
        onSuccess: (t: string, m: { institution: { institution_id: string; name: string } }) => void
        onExit: (err: unknown, m: unknown) => void
      }
      ;(window as unknown as { Plaid: unknown }).Plaid = {
        create(config: Config) {
          let frame: HTMLElement | null = null
          const close = () => {
            frame?.remove()
            frame = null
          }
          const button = (testId: string, label: string, onClick: () => void) => {
            const b = document.createElement('button')
            b.type = 'button'
            b.textContent = label
            b.dataset.testid = testId
            b.addEventListener('click', onClick)
            return b
          }
          return {
            open() {
              close()
              frame = document.createElement('div')
              frame.dataset.testid = 'plaid-stub'
              frame.style.cssText =
                'position:fixed;inset:0;z-index:2147483647;display:flex;gap:8px;align-items:center;justify-content:center;background:rgba(0,0,0,.3)'
              frame.append(
                button('plaid-stub-success', 'Plaid: success', () => {
                  close()
                  config.onSuccess(publicToken, {
                    institution: { institution_id: 'ins_1', name: 'Test Bank' },
                  })
                }),
                button('plaid-stub-exit', 'Plaid: exit', () => {
                  close()
                  config.onExit(null, {})
                }),
              )
              document.body.append(frame)
            },
            destroy: close,
          }
        },
      }
    },
    { publicToken: PUBLIC_TOKEN },
  )
}

/**
 * The net-worth and Plaid endpoints, with just enough state for each flow. A spec's
 * `page.route` takes precedence over the shared context mocks.
 */
async function mockApi(
  page: Page,
  opts: {
    items?: LinkedItem[]
    accounts?: ReturnType<typeof account>[]
    /** The exchange answers 409 (duplicate of OLD_ITEM) unless `allowDuplicate`. */
    duplicate?: boolean
    /** How long after the exchange the new Item's account appears in /financial-accounts. */
    revealAfterMs?: number
    /** GET /plaid/items answers 403, as on a stack that deploys no /plaid routes. */
    linkingUnavailable?: boolean
  } = {},
) {
  const log: Logged[] = []
  let items = [...(opts.items ?? [])]
  const accounts = [...(opts.accounts ?? [])]
  let exchangedAt: number | null = null
  const newItem: LinkedItem = { itemId: 'item-new', institutionId: 'ins_1', institutionName: 'Test Bank' }

  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

  await page.route(/\/api\/v1\/(plaid|financial-accounts|net-worth|liabilities)/, async (route) => {
    const req = route.request()
    const method = req.method()
    const path = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, '')
    if (method === 'OPTIONS') return route.fulfill({ status: 204 })
    const body: unknown = req.postData() ? req.postDataJSON() : null
    log.push({ method, path, body })

    if (path === '/net-worth' && method === 'GET') return json(route, [])
    if (path === '/liabilities' && method === 'GET') return json(route, [])
    if (path === '/financial-accounts' && method === 'GET') {
      const revealed = exchangedAt !== null && Date.now() - exchangedAt >= (opts.revealAfterMs ?? 0)
      return json(route, revealed ? [...accounts, account(99, newItem.itemId)] : accounts)
    }
    if (path === '/plaid/items' && method === 'GET') {
      return opts.linkingUnavailable ? json(route, { message: 'Forbidden' }, 403) : json(route, { items })
    }
    if (path === '/plaid/link-token' && method === 'POST')
      return json(route, { linkToken: 'link-sandbox-new' })
    if (path === '/plaid/items' && method === 'POST') {
      const { allowDuplicate } = body as { allowDuplicate: boolean }
      if (opts.duplicate && !allowDuplicate) {
        return json(
          route,
          { message: 'Already linked', existing: { itemId: OLD_ITEM.itemId, institutionName: 'Test Bank' } },
          409,
        )
      }
      exchangedAt = Date.now()
      items = [...items, newItem]
      return json(route, { itemId: newItem.itemId, institutionName: 'Test Bank', synced: true })
    }
    if (path === '/plaid/items/discard' && method === 'POST') return route.fulfill({ status: 204 })
    const update = /^\/plaid\/items\/([^/]+)\/update-token$/.exec(path)
    if (update && method === 'POST') return json(route, { linkToken: 'link-sandbox-update' })
    const del = /^\/plaid\/items\/([^/]+)$/.exec(path)
    if (del && method === 'DELETE') {
      items = items.filter((i) => i.itemId !== decodeURIComponent(del[1]!))
      return route.fulfill({ status: 204 })
    }
    return json(route, { e2eMock: 'unhandled', path, method }, 404)
  })

  const requests = (method: string, path: string) => log.filter((r) => r.method === method && r.path === path)
  return { log, requests }
}

test.describe('Net worth bank linking (admin)', () => {
  test.use({ authUser: E2E_ADMIN_USER })

  test.beforeEach(async ({ page }) => {
    await stubPlaid(page)
  })

  test('link, then importing, then the new account appears', async ({ page, netWorthLinkPage: nw }) => {
    const api = await mockApi(page, { revealAfterMs: 1500 })
    await nw.goto()
    await expect(nw.emptyState).toContainText('No linked accounts yet. Use Link account to add one.')
    await expect(nw.linkAccountButton).toHaveCount(1)

    await nw.startLinking('identity')
    await expect(nw.dialog).toBeHidden()
    await nw.plaidSuccess.click()
    await expect(nw.plaidFrame).toHaveCount(0)

    await expect(nw.result).toHaveText('Importing Test Bank…')
    expect(api.requests('POST', '/plaid/link-token').map((r) => r.body)).toEqual([{ product: 'identity' }])
    expect(api.requests('POST', '/plaid/items').map((r) => r.body)).toEqual([
      { publicToken: PUBLIC_TOKEN, institutionId: 'ins_1', allowDuplicate: false },
    ])

    await expect(nw.result).toHaveText('Linked Test Bank. Its accounts are listed now.', { timeout: 10_000 })
    await expect(nw.account(99)).toBeVisible()
    await expect(nw.bankRow('item-new')).toBeVisible()
    await nw.closeButton.click()
    await expect(nw.dialog).toBeHidden()
  })

  test('duplicate, then Link anyway', async ({ page, netWorthLinkPage: nw }) => {
    const api = await mockApi(page, {
      items: [OLD_ITEM],
      accounts: [account(1, OLD_ITEM.itemId)],
      duplicate: true,
    })
    await nw.goto()
    await expect(nw.bankRow(OLD_ITEM.itemId)).toBeVisible()

    await nw.startLinking('investments')
    await nw.plaidSuccess.click()
    await expect(nw.duplicate).toContainText('You already linked Test Bank')
    await expect(nw.duplicateLinkAnyway).toBeDisabled()
    await nw.duplicateConfirm.check()
    await nw.duplicateLinkAnyway.click()

    await expect(nw.result).toHaveText('Linked Test Bank. Its accounts are listed now.')
    expect(
      api.requests('POST', '/plaid/items').map((r) => (r.body as { allowDuplicate: boolean }).allowDuplicate),
    ).toEqual([false, true])
    expect(api.requests('POST', '/plaid/items/discard')).toHaveLength(0)
    await expect(nw.account(99)).toBeVisible()
  })

  test('duplicate, then Cancel discards the public token', async ({ page, netWorthLinkPage: nw }) => {
    const api = await mockApi(page, {
      items: [OLD_ITEM],
      accounts: [account(1, OLD_ITEM.itemId)],
      duplicate: true,
    })
    await nw.goto()

    await nw.startLinking('identity')
    await nw.plaidSuccess.click()
    await expect(nw.duplicate).toBeVisible()
    await nw.duplicateCancel.click()

    await expect
      .poll(() => api.requests('POST', '/plaid/items/discard').map((r) => r.body))
      .toEqual([{ publicToken: PUBLIC_TOKEN }])
    // Back at the product picker; nothing was linked.
    await expect(nw.continueButton).toBeVisible()
    expect(api.requests('POST', '/plaid/items')).toHaveLength(1)
  })

  test('exiting Plaid returns to the picker', async ({ page, netWorthLinkPage: nw }) => {
    const api = await mockApi(page, { items: [OLD_ITEM], accounts: [account(1, OLD_ITEM.itemId)] })
    await nw.goto()
    await nw.startLinking('identity')
    await nw.plaidExit.click()
    await expect(nw.continueButton).toBeEnabled()
    expect(api.requests('POST', '/plaid/items')).toHaveLength(0)
  })

  test('reconnect a bank that needs login', async ({ page, netWorthLinkPage: nw }) => {
    const api = await mockApi(page, {
      items: [OLD_ITEM],
      accounts: [
        account(1, OLD_ITEM.itemId, {
          itemStatus: 'error',
          itemError: { code: 'ITEM_LOGIN_REQUIRED', message: 'login required' },
        }),
      ],
    })
    await nw.goto()
    // The warning shows once, in the linked-banks list, with its own Reconnect.
    await expect(nw.linkedBanksWarnings).toContainText('Test Bank: login needed')
    await expect(nw.pageWarnings).toHaveCount(0)

    // Exiting Plaid re-enables the buttons without a message.
    await nw.reconnectButton(OLD_ITEM.itemId).click()
    await nw.plaidExit.click()
    await expect(nw.reconnectButton(OLD_ITEM.itemId)).toBeEnabled()
    await expect(nw.bankRow(OLD_ITEM.itemId)).not.toContainText('Reconnected')

    await nw.warningReconnectButton(OLD_ITEM.itemId).click()
    await expect(nw.reconnectButton(OLD_ITEM.itemId)).toBeDisabled()
    await nw.plaidSuccess.click()
    await expect(nw.bankRow(OLD_ITEM.itemId)).toContainText(
      'Reconnected — status updates after the next sync',
    )
    await expect(nw.reconnectButton(OLD_ITEM.itemId)).toBeEnabled()
    expect(api.requests('POST', `/plaid/items/${OLD_ITEM.itemId}/update-token`)).toHaveLength(2)
    // Update mode needs no exchange.
    expect(api.requests('POST', '/plaid/items')).toHaveLength(0)
  })

  test('remove a bank after confirming', async ({ page, netWorthLinkPage: nw }) => {
    const api = await mockApi(page, { items: [OLD_ITEM], accounts: [account(1, OLD_ITEM.itemId)] })
    await nw.goto()
    await nw.removeButton(OLD_ITEM.itemId).click()
    await expect(nw.removeDialog).toContainText('Remove Test Bank?')
    expect(api.requests('DELETE', `/plaid/items/${OLD_ITEM.itemId}`)).toHaveLength(0)

    await nw.removeConfirm.click()
    await expect(nw.removeDialog).toBeHidden()
    await expect(nw.bankRow(OLD_ITEM.itemId)).toHaveCount(0)
    expect(api.requests('DELETE', `/plaid/items/${OLD_ITEM.itemId}`)).toHaveLength(1)
  })
})

test.describe('Net worth bank linking (admin, no linking API)', () => {
  test.use({ authUser: E2E_ADMIN_USER })

  test('a 403 from /plaid/items hides Link, Reconnect and Remove behind a note', async ({
    page,
    netWorthLinkPage: nw,
  }) => {
    const api = await mockApi(page, {
      accounts: [
        account(1, OLD_ITEM.itemId, {
          itemStatus: 'error',
          itemError: { code: 'ITEM_LOGIN_REQUIRED', message: 'login required' },
        }),
      ],
      linkingUnavailable: true,
    })
    await nw.goto()
    await expect(page.getByTestId('net-worth-linking-unavailable')).toHaveText(
      "Linking isn't available in this environment.",
    )
    await expect(nw.account(1)).toBeVisible()
    await expect(nw.linkAccountButton).toHaveCount(0)
    await expect(nw.linkedBanks).toHaveCount(0)
    // The page lists the warning itself, without a Reconnect.
    await expect(nw.pageWarnings).toContainText('Test Bank: login needed')
    await expect(page.getByRole('button', { name: 'Reconnect' })).toHaveCount(0)
    // A 4xx is not retried.
    expect(api.requests('GET', '/plaid/items')).toHaveLength(1)
  })
})

test.describe('Net worth bank linking (non-admin)', () => {
  test('has no Link account button and no linked-banks list', async ({ page, netWorthLinkPage: nw }) => {
    const api = await mockApi(page, { items: [OLD_ITEM], accounts: [account(1, OLD_ITEM.itemId)] })
    await nw.goto()
    await expect(nw.account(1)).toBeVisible()
    await expect(nw.linkAccountButton).toHaveCount(0)
    await expect(nw.linkedBanks).toHaveCount(0)
    expect(api.requests('GET', '/plaid/items')).toHaveLength(0)
  })
})
