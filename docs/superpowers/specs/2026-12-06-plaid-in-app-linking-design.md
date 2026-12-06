# In-app Plaid linking — design

Date: 2026-12-06
Repos: `resourceQuerier` (backend), `budget-visualizer-app` (SPA)

## Intent

Linking a bank today means running `bun run plaid:link` in resourceQuerier with AWS credentials. That's a chore. The owner is the app's only user and uses it to see their own finances (net worth, 401(k)s, loans). They want to link, reconnect, and remove banks from the net-worth page instead.

The CLI **stays**. In-app linking is added next to it, and both use the same code underneath.

## Goals

- Admin-only "Link account" on `/budget-visualizer/net-worth`, which opens Plaid Link in the app.
- "Reconnect" for a bank whose login has expired (`ITEM_LOGIN_REQUIRED`), using Link update mode.
- "Remove" for a bank, matching the CLI's `--remove`.
- A newly linked bank is fetched at once, so its accounts appear within seconds, not at the next daily run.
- No Plaid cost beyond what the owner chooses explicitly (see Cost guards).

## Non-goals

- Multi-user linking. Only the admin role can link, reconnect, or remove.
- Plaid Transactions. CSV import covers transactions, and the product bills per Item.
- Replacing or deprecating the CLI.
- Plaid in dev/feature stacks (see Constraints).

## Anti-goals (a failure even if it works)

- Any path that silently starts a Plaid subscription: a defaulted product, an extra product, or a second Item for an already-linked bank.
- "Login needed" resolved by creating a new Item instead of update mode, which leaves the old Item billing.
- An access token reaching the browser, a log line, an API response, or S3.
- A NAT gateway or any other fixed monthly AWS cost.

## Constraints (from the code today)

- **The API Lambda can't reach Plaid.** `ResourceQuerierFunction` is in the VPC, and there is no NAT. `PlaidFetcherFunction` runs outside the VPC for the same reason. The new endpoints must also run outside the VPC and must never touch Postgres.
- **Precedent: `MetricsFunction`** (template.yaml, around line 290). It runs outside the VPC, sits on `ResourceQuerierApi` behind the existing authorizer, enforces admin with `requireAdmin` (`shared/helpers/requireAdmin.ts`), and applies its own CORS allowlist (`CORS_ALLOW_ORIGIN`). Copy that shape.
- **Identity.** The authorizer sets `principalId` to the JWT `sub`, which is `users.id`. A new Item stores that as its `userId`. Never take it from the request body. **Management is admin-scoped, not owner-scoped:** an admin may reconnect, remove and see every stored Item, whatever `userId` it carries. The CLI's `--user` is free-form, so existing Items may carry a different id (they can't be inspected without decrypting tokens).
- **Plaid exists only in the prod stack** (`Condition: IsProdStack`, stack name `resourceQuerier`). Dev and prod share the Plaid tables, so nothing Plaid may run in dev. The new function and its routes are prod-only as well.
- **Item storage.** Each Item is an SSM SecureString at `/resourceQuerier/plaid/items/<itemId>` holding an `ItemParam` (`accessToken`, `userId`, `itemId`, `institutionId`, `institutionName`). The fetcher lists that path, the loader is fed by raw files in `PlaidRawBucket` under `plaid/raw/`, and a `removed` raw file marks an Item terminal.
- **SPA rules (CLAUDE.md).** Writes go through `useMutation` with a `mutationKeys` entry and never auto-retry. Errors render with `ApiErrorAlert`. Any new third-party host means updating `cspDirectives()` in `vite.config.ts`, or it works in dev and fails in prod.

## Approaches

|       | Approach                                                      | Trade-off                                                                                                                                                   | Verdict    |
| ----- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **A** | New `PlaidLinkFunction`, outside the VPC, next to the fetcher | One more function with its own narrow IAM (put/delete Item params)                                                                                          | **Chosen** |
| B     | Add the link routes to `PlaidFetcherFunction`                 | Fewer resources, but the fetcher's one-at-a-time concurrency queues link calls behind a daily run, and the fetcher would gain write/delete rights on tokens | Rejected   |
| C     | Routes in the in-VPC API plus a NAT                           | About $32/month fixed                                                                                                                                       | Rejected   |
| D     | In-VPC API queues work for an out-of-VPC worker               | Link needs the token back synchronously                                                                                                                     | Rejected   |

Immediate fetch: **the link function syncs the new Item itself**, reusing `syncItem` and writing the raw file. The alternative, asynchronously invoking the fetcher for one Item, keeps a single writer but is slower and needs more wiring. The owner chose the direct fetch.

## Design

### Backend: `PlaidLinkFunction` (resourceQuerier)

Prod-only (`Condition: IsProdStack`), outside the VPC, arm64/esbuild like its neighbours. Every route checks `requireAdmin` first, and the user is `principalId`.

| Route                                                                             | Does                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/plaid/items`                                                         | Lists every stored Item from SSM as `{ itemId, institutionId, institutionName }`, never the token. It is the source of truth for which banks are linked, so banks with no account rows yet (first sync failed, first file was an error, the loader hasn't run) can still be reconnected or removed. |
| `POST /api/v1/plaid/link-token` body `{ product, also? }`                         | Validates the same way `parseLinkArgs` does (product ∈ investments/liabilities/identity, `also` ≠ product, `also` ∈ investments/liabilities). Returns `{ linkToken }` from `linkTokenRequest`.                                                                                                      |
| `POST /api/v1/plaid/items` body `{ publicToken, institutionId, allowDuplicate? }` | Duplicate check (below), then `storeLinkedItem` (unchanged create-only put plus remove-on-failure), then a direct sync of that Item (below). Returns `{ itemId, institutionName, synced: boolean }`.                                                                                                |
| `POST /api/v1/plaid/items/{itemId}/update-token`                                  | Loads the Item param and returns an update-mode `{ linkToken }`. No exchange afterwards, matching the CLI.                                                                                                                                                                                          |
| `DELETE /api/v1/plaid/items/{itemId}`                                             | The CLI's remove sequence: `itemRemove`, write the `removed` raw file, then delete the param last.                                                                                                                                                                                                  |

- **Share code with the CLI.** Move the logic the CLI and the function both need (link-token request, store, duplicate check, remove sequence) into `plaid/shared/` or `plaid/link/` modules that take their AWS clients as arguments. The CLI's `cli.ts` becomes a thin caller of those. The CLI gains the duplicate guard too.
- **IAM, narrowest possible:** `ssm:GetParameter` / `GetParametersByPath` / `PutParameter` / `DeleteParameter` on `/resourceQuerier/plaid/items*`, read on `client_id` and `secret`, `kms:Decrypt` with the fetcher's `kms:EncryptionContext:PARAMETER_ARN` condition, plus `kms:Encrypt` (new: the fetcher only decrypts, so write this statement fresh and verify a SecureString put works with it; the CLI runs as the owner and never needed it), and `s3:PutObject` on `${PlaidRawBucket.Arn}/plaid/raw/*`.
- **Logging,** as in the fetcher: item ids and Plaid error codes only. Never tokens, public tokens, bodies, or balances.
- **Errors:** 400 for bad input, 403 for non-admin, 404 for an unknown Item, 409 for a duplicate institution (body names the existing Item's institution), and 502 for Plaid failures (with the Plaid error code). Use the error shape the SPA's `extractApiErrorMessage` already reads.

### Duplicate guard (warn, then allow on explicit confirmation)

Owner's decision: a repeat institution is **allowed after a warning**, because a second login at the same institution can be legitimate (an employer 401(k) portal and a personal IRA at the same company, for example). It is never silent.

1. Before opening Link, the dialog shows the banks already linked (`GET /plaid/items`). That is informational.
2. **The check is on the server,** at `POST /plaid/items` with body `{ publicToken, institutionId, allowDuplicate?: boolean }`. The SPA sends `metadata.institution.institution_id` from Link's `onSuccess`. The function lists all Item params (any `userId`). A stored Item with `institutionId: null` (the institution lookup in `storeLinkedItem` can fail, and older CLI Items may lack it) is resolved first with `itemGet` (free), and the param is rewritten with the id, so the check **fails closed** instead of missing it.
3. **Match without `allowDuplicate`:** return 409 `{ message, existing: { itemId, institutionName } }` and **do not exchange** the public token (it stays valid for 30 minutes). The SPA shows: "You already linked <institution>. Linking it again adds a second subscription. Link anyway?" with a checkbox to confirm.
   - **Link anyway** → the SPA resends with `allowDuplicate: true`, and the normal store and sync run.
   - **Cancel** → the SPA calls `POST /api/v1/plaid/items/discard` `{ publicToken }`. The function exchanges the token, calls `itemRemove` at once, and stores nothing, so the Item Link just created doesn't linger.
   - If the tab closes before either, the public token expires unexchanged. Whether Plaid bills that orphan Item is unknown. Note it for the owner to check in the Plaid Dashboard.
4. **The CLI gets the same check:** it refuses a repeat institution unless `--allow-duplicate` is passed, and on refusal it discards the Item the same way.
5. Open for the owner to check: whether Plaid bills an Item removed the same day it was created. That doesn't change the design.

### Immediate fetch

After a successful store, the function runs `syncItem` for that one Item and writes its raw file with the same key scheme (`rawSyncFileKey`) the fetcher uses. The loader picks the file up through the existing S3 trigger.

- The fetcher's concurrency limit doesn't cover this, so a link can overlap the daily run. That's safe because of the loader's reserved concurrency of 1 (marked LOAD-BEARING in `template.yaml`) and the stale-file checks in `applyRawFile.ts`, not key order (key order only matters for a rebuild). Cite those in the code note.
- `syncItem` only calls product endpoints the Item already has, so the fetch can't start a new subscription.
- If the sync fails, the Item **stays linked** (the daily run will catch up), and the response says `synced: false`. Link success never depends on the sync.

### Cost guards (summary)

- The product is **required with no default** in the UI. `also` is a separate checkbox, unchecked by default, with a line explaining that it may add a second subscription.
- Transactions is never requested (unchanged `linkTokenRequest`).
- A repeat institution needs an explicit, checked confirmation (above).
- "Login needed" offers **Reconnect** (update mode) only. Banks in that state get no "Link again" path.
- Remove is available per bank to stop billing.

### SPA (budget-visualizer-app)

- **Admin gate:** all controls render only when `authState.user.role === 'admin'`, matching `BudgetVisualizer.tsx`. The server enforces it as well.
- **Link dialog** (Kobalte Dialog, its own file under `components/netWorth/`): a product picker (Investments — 401(k), IRA, brokerage / Loans — mortgage, student, credit / Checking only), the `also` checkbox, and the list of already-linked institutions. "Continue" fetches the link token, then opens Link.
- **Plaid Link loader:** inject `https://cdn.plaid.com/link/v2/stable/link-initialize.js` **only when the dialog first needs it**, not on app load, so the script never runs unless the owner links. One small module (`utils/` or `api/plaid/`) that returns `Plaid.create(...)` as a promise.
- **API layer** (`src/api/plaid/`): `createLinkToken`, `exchangePublicToken`, `createUpdateToken`, `removeItem`, each behind a `useMutation` hook with a `mutationKeys.plaid.*` entry and no retry.
- **After a successful link:** show "Importing <institution>…" and invalidate `financialAccounts`, `netWorth` and `liabilities`. Refetch `financialAccounts` every few seconds until an account from that institution appears, capped at about 60s. After the cap, show "Linked. Accounts will appear after the next sync." If `synced: false`, show that message at once.
- **Bank list:** a "Linked banks" section driven by `GET /plaid/items`, one row per Item, each with Reconnect and Remove.
- **Reconnect:** the "login needed" warning also gets a Reconnect button. Today `itemWarnings` in `NetWorthPage.tsx` groups warnings by institution and error code because accounts carry no item id. **`/financial-accounts` gains an `itemId` (Plaid item id) field** (`getFinancialAccounts.ts` already joins `plaid_items`), and the warnings are regrouped per Item so each can be reconnected. Banks with no account rows are reconnected from the bank list. After update-mode success, invalidate the same queries. The status clears on the next sync, so offer "Refresh now" as a follow-up only if wanted (out of scope here).
- **Remove:** per bank, behind a confirm dialog that names the bank and says it stops syncing and billing, with history kept. Invalidate the same queries.
- **CSP (`cspDirectives()` in `vite.config.ts`):** add `https://cdn.plaid.com` to `script-src` and `frame-src` (Link renders in an iframe). Check the production build (`bun run build && bun run preview`) for any further violations in the console and add only what Link actually needs. The bearer token sits in `localStorage`, so a third-party script on the origin can read it. Accepted, because the script is Plaid's own and loads only when the owner clicks Link. Record this next to the directive.
- **OAuth banks:** the CLI uses no `redirect_uri`, and on desktop Link handles OAuth in a pop-up. Keep that. If an institution turns out to require a redirect, it's a follow-up (register the app URL in the Plaid Dashboard).

### Testing

- **resourceQuerier unit tests** (jest, mocked Plaid/SSM/S3): input validation; admin gate (admin may manage any Item); duplicate path (409 without exchange; `allowDuplicate` stores; discard exchanges and removes, never puts); store-failure cleanup (already covered by `storeLinkedItem`); sync failure still returns 200 with `synced: false`; remove order (param deleted last); no token in any log call.
- **SAM template test:** the function, its routes and its IAM exist only under `IsProdStack`, and the bundle-analysis test expects the new function.
- **SPA:** unit tests for the dialog (no default product, `also` unchecked, admin-only rendering), the mutations, and polling stop conditions. Storybook stories for the dialog states. Playwright with the API mocked: link → importing → account appears, duplicate warning (link anyway / cancel → discard), reconnect, remove confirm. Plaid's script is stubbed in e2e (`window.Plaid`).
- **Sandbox smoke test (local, never in a stack):** run the handler locally against Plaid Sandbox with a scratch SSM path and a scratch S3 prefix the loader doesn't watch. Dev and prod share Plaid tables, so a sandbox Item must never reach `/resourceQuerier/plaid/items/` or `plaid/raw/`.
- **First real check:** in production, linking one real bank the owner already wants. Then confirm in Plaid's Dashboard which products landed on the Item.

## Calls I made (the owner didn't decide these)

- Route paths and payloads above.
- Duplicate check is server-side and keyed on `institutionId`; a repeat is warned about, not exchanged, until confirmed.
- `itemId` added to `/financial-accounts` so the login-needed warning can address an Item; `GET /plaid/items` as the bank list, so banks with no accounts yet are still manageable.
- Admin manages every stored Item regardless of its `userId` (existing CLI Items can't be checked without decrypting tokens).
- `POST /plaid/items/discard` for a declined duplicate, and the CLI's `--allow-duplicate` flag.
- Duplicate guard fails closed: an Item with no `institutionId` is resolved with `itemGet` before comparing.
- Plaid script loaded on demand, not globally.
- Polling cap of about 60s after link.
- Sandbox testing is local-only with scratch paths, because dev shares the Plaid tables.

## Left to the builder

- Module names and exactly how to split `cli.ts`.
- Component breakdown inside `components/netWorth/`, following the one-component-per-file convention.
- Copy text, beyond the meaning given above.

## Delivery order

1. resourceQuerier: extract the shared link/remove code (CLI behaviour unchanged, plus the duplicate guard) and add `itemId` to `/financial-accounts`.
2. resourceQuerier: `PlaidLinkFunction` and its template. It depends on the Plaid stack from resourceQuerier#487 being deployed.
3. budget-visualizer-app: the link/reconnect/remove UI and CSP. It depends on 1–2 being deployed. (budget-visualizer-app#175 and resourceQuerier#487 are merged; whether #487 is deployed to prod is unconfirmed.)
