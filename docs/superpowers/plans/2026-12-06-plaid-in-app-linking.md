# In-app Plaid Linking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the admin link, reconnect and remove Plaid banks from the net-worth page, with an immediate first fetch, while the `plaid:link` CLI keeps working on the same shared code.

**Architecture:** A new prod-only `PlaidLinkFunction` in resourceQuerier, outside the VPC (shaped like `MetricsFunction`), exposes five admin-only routes on `ResourceQuerierApi`. It reuses link/store/remove/sync code extracted from the CLI. The SPA adds a link dialog, a linked-banks list, and per-Item reconnect, all through `useMutation` hooks, loading Plaid's Link script on demand.

**Tech Stack:** resourceQuerier: TypeScript, AWS SAM, `plaid/legacy` client, AWS SDK v3 (SSM, S3), jest. budget-visualizer-app: SolidJS 2, @tanstack/solid-query 6, Kobalte, Vitest, Playwright, Storybook.

**Spec:** `docs/superpowers/specs/2026-12-06-plaid-in-app-linking-design.md` (budget-visualizer-app). Read it before any task.

## Global Constraints

- Two repos: `~/src/resourceQuerier` (Tasks 1–5, branch `feat/plaid-in-app-linking` off `main`) and `~/src/budget-visualizer-app` (Tasks 6–10, branch `feat/plaid-in-app-linking` off `main`). Follow each repo's CLAUDE.md for checks before every commit (budget-visualizer-app: `bun run prepush`, `bun run test`; before push also `bun run test:e2e` and `bun run build-storybook --quiet`).
- Never request Plaid `transactions`. `linkTokenRequest` in `plaid/link/linkCommands.ts` stays the only place that builds a link token request.
- Never log, return, or write to S3 an access token or a public token. Logs carry item ids and Plaid error codes only (`plaidErrorCode(err)?.code ?? err.name`).
- `userId` for a new Item comes from `event.requestContext.authorizer.principalId` (JWT `sub` = `users.id`), never from the body.
- Admin manages every stored Item regardless of its `userId`. No owner check.
- Everything Plaid in `template.yaml` carries `Condition: IsProdStack`. No NAT, no VPC config on the new function.
- Item params: SSM SecureString at `/resourceQuerier/plaid/items/<itemId>`, value `JSON.stringify(ItemParam)`, created with `Overwrite: false`.
- Remove order is fixed: `itemRemove` (treat `ITEM_NOT_FOUND` as already removed), then the `removed` raw file to S3, then delete the param **last**.
- Error responses use `createErrorResponse(status, message)` (`{ message }` body). Every response gets `buildCorsOriginHeaders(event.headers)`, as `metrics/app.ts` does.
- SPA: writes use `useMutation` with a `mutationKeys` entry and no retry. Failures render with `ApiErrorAlert`. No `/api/v1` prefix in paths. Do not `await` invalidation in hook-level `onSuccess`.
- Duplicate copy (exact): `You already linked {institution}. Linking it again adds a second subscription. Link anyway?` with a required confirm checkbox labelled `I understand this adds a second subscription`.
- Product choice is required with no default. `also` is unchecked by default.

## Review Focus

1. **The user closes Plaid Link without finishing** (`onExit`). Expect no exchange call and the dialog back at the product picker with no error. The test lives in Task 8.
2. **The duplicate warning is left open for more than 30 minutes, so the public token has expired.** Plaid returns `INVALID_PUBLIC_TOKEN` on exchange. Expect a 502 with message `Plaid sign-in expired. Start linking again.` and the dialog offering to restart. Tests in Task 3 (handler) and Task 8 (UI).
3. **Double click on Continue, Link anyway, Reconnect, or Remove confirm.** Expect a single request, because each button is disabled while its mutation `isPending`. Tests in Tasks 8 and 9.
4. **Remove on an Item Plaid already deleted, or whose param is gone.** `ITEM_NOT_FOUND` from Plaid continues the sequence. A missing param returns 404 `Linked bank not found`. Tests in Task 2 (operation) and Task 3 (route).
5. **A bank with no institution name, and polling after a link.** Polling must match the new Item by `itemId` on `/financial-accounts`, never by institution name. Expect "Importing…" to resolve as soon as any account with that `itemId` appears. The test lives in Task 8.

---

## resourceQuerier

### Task 1: Item store and duplicate lookup

**Files:**

- Create: `src/handlers/plaid/shared/itemStore.ts`
- Test: `src/handlers/plaid/tests/itemStore.test.ts`

**Interfaces:**

- Consumes: `ItemParam`, `parseItemParam` (`plaid/shared/itemParam.ts`); `itemParamName`, `itemParamValue` (`plaid/link/linkCommands.ts`).
- Produces:
  - `type ItemStore = { ssm: SSMClient; itemsPath: string }`. `itemsPath` defaults to `'/resourceQuerier/plaid/items/'` (from env `PLAID_ITEMS_PATH`, which the fetcher already reads) and is overridden only by the sandbox smoke run (Task 4). Parameter name: `${itemsPath}${itemId}`. Make `itemParamName` delegate to this with the default path.
  - `listItems(store: ItemStore): Promise<ItemParam[]>`: `GetParametersByPath`, recursive, decrypted, paginated (same as the fetcher's `listItemParameters`; make the fetcher call this instead).
  - `readItem(store: ItemStore, itemId: string): Promise<ItemParam | null>`: `null` on `ParameterNotFound`.
  - `putNewItem(store: ItemStore, item: ItemParam): Promise<void>`: SecureString, `Overwrite: false`.
  - `overwriteItem(store: ItemStore, item: ItemParam): Promise<void>`: used only to backfill `institutionId`.
  - `deleteItem(store: ItemStore, itemId: string): Promise<void>`
  - `findDuplicate(plaid: Pick<PlaidApi,'itemGet'>, store: ItemStore, institutionId: string): Promise<ItemParam | null>`: lists items. For each item with `institutionId === null`, calls `itemGet`, and if that yields an id, `overwriteItem` with it (fail closed). Returns the first item whose id equals `institutionId`. If `itemGet` throws for an item, log the code and skip that item.

- [ ] **Step 1: Write failing tests** (mock `SSMClient.send` and `itemGet`):
  - `listItems follows NextToken across pages`: two pages → 3 items.
  - `readItem returns null on ParameterNotFound`.
  - `putNewItem sends Overwrite false and SecureString`.
  - `findDuplicate matches on institutionId`: items `ins_1`, `ins_2`; query `ins_2` → that item.
  - `findDuplicate backfills a null institutionId before comparing`: item with `institutionId: null`, `itemGet` → `ins_9`; query `ins_9` → returns it **and** `overwriteItem` was called with `institutionId: 'ins_9'`.
  - `findDuplicate skips an item whose itemGet fails`: returns `null`, and does not throw.
- [ ] **Step 2:** `cd src/handlers && bun run unit:plaid -- itemStore`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `itemStore.ts`. Switch `fetcher/index.ts` to `listItems`.
- [ ] **Step 4:** `bun run unit:plaid`. Expected: PASS, including the existing `fetcherHandler.test.ts`.
- [ ] **Step 5: Commit** `feat(plaid): shared item store with duplicate lookup`

### Task 2: Shared link operations; CLI on top of them

**Files:**

- Create: `src/handlers/plaid/link/operations.ts`
- Modify: `src/handlers/plaid/link/cli.ts` (becomes a thin caller), `src/handlers/plaid/link/linkCommands.ts` (`--allow-duplicate` flag)
- Modify: `README.md` (plaid:link section: `--allow-duplicate`, and the duplicate refusal)
- Test: `src/handlers/plaid/tests/operations.test.ts`, `src/handlers/plaid/tests/linkCommands.test.ts`

**Interfaces:**

- Consumes: Task 1's store functions; `storeLinkedItem` (unchanged); `syncItem`; `removedFile`, `parseRawSyncFile`, `rawSyncFileKey`.
- Produces:
  - `type LinkDeps = { plaid: PlaidApi; store: ItemStore; s3: S3Client; bucket: string; now: () => Date }`
  - `exchangeAndLink(deps, a: { publicToken: string; userId: number; institutionId: string | null; allowDuplicate: boolean }): Promise<{ kind: 'duplicate'; existing: ItemParam } | { kind: 'linked'; item: ItemParam; synced: boolean }>`. When `institutionId` is non-null and `!allowDuplicate`, it calls `findDuplicate` **before** any exchange and returns `duplicate` without exchanging. Otherwise it calls `storeLinkedItem(..., putNewItem)`, then `syncAndWrite`. A sync failure gives `synced: false` and never throws.
  - `syncAndWrite(deps, item: ItemParam): Promise<boolean>`: `syncItem`, then `parseRawSyncFile` (token scan) before the write, then `PutObject` with the fetcher's exact params (`ServerSideEncryption: 'AES256'`, JSON). Add a code comment that overlap with the daily run is safe because of the loader's reserved concurrency of 1 (LOAD-BEARING in `template.yaml`) and the stale-file checks in `applyRawFile.ts`.
  - `discardPublicToken(plaid: PlaidApi, publicToken: string): Promise<void>`: exchange, then `itemRemove`, storing nothing.
  - `removeItem(deps, itemId: string): Promise<'removed' | 'not_found'>`: the fixed remove order. A missing param gives `'not_found'`.
  - `LinkCommand` `link` variant gains `allowDuplicate: boolean` (default `false`), from `--allow-duplicate` (a flag with no value, so update `KNOWN_FLAGS` parsing to accept a valueless flag).

- [ ] **Step 1: Write failing tests:**
  - `exchangeAndLink returns duplicate without exchanging`: `findDuplicate` hit leads to zero `itemPublicTokenExchange` calls.
  - `exchangeAndLink with allowDuplicate stores and syncs`: a PutObject happens, and the result is `{ kind:'linked', synced:true }`.
  - `exchangeAndLink returns synced false when syncItem throws`: the param is still stored.
  - `syncAndWrite never writes a file that fails parseRawSyncFile`.
  - `discardPublicToken exchanges then removes and never puts a parameter`.
  - `removeItem order`: call order `itemRemove → PutObject → DeleteParameter`.
  - `removeItem continues on ITEM_NOT_FOUND` (Review Focus 4).
  - `removeItem returns not_found for a missing param` (Review Focus 4).
  - `no console call receives a token`: spy on `console.*` across the flows above and assert that no argument contains `access-` or `public-`.
  - `linkCommands`: `--allow-duplicate` parses to `allowDuplicate: true`; it is rejected with `--update`/`--remove`.
- [ ] **Step 2:** `bun run unit:plaid`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement `operations.ts`. Rewrite `cli.ts` `link`/`remove` onto it. On a `duplicate` result the CLI prints `Refusing: {institution} is already linked as Item {itemId}. Re-run with --allow-duplicate to add a second subscription.` and calls `discardPublicToken`.
- [ ] **Step 4:** `bun run unit:plaid`. Expected: PASS, with `storeLinkedItem.test.ts` and `linkCommands.test.ts` unchanged apart from the new cases.
- [ ] **Step 5: Commit** `refactor(plaid): extract link operations; CLI refuses duplicate banks`

### Task 3: `PlaidLinkFunction` handler

**Files:**

- Create: `src/handlers/plaid/linkApi/app.ts`, `src/handlers/plaid/linkApi/parseBody.ts`
- Test: `src/handlers/plaid/tests/linkApiHandler.test.ts`

**Interfaces:**

- Consumes: Task 2's operations; `linkTokenRequest`; `requireAdmin`; `createErrorResponse`/`createSuccessResponse`; `buildCorsOriginHeaders`; `createPlaidClient` with env `PLAID_ENV`; client id and secret via `getSSMParameter(process.env.PLAID_CLIENT_ID_PARAM, true)` / `PLAID_SECRET_PARAM`; `PLAID_RAW_BUCKET`.
- Produces: `lambdaHandler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult>`. Routes on `event.httpMethod` and `event.resource`:

| Method, resource                                                             | 200 body                                                  | Errors                                                      |
| ---------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------- |
| `GET /api/v1/plaid/items`                                                    | `{ items: { itemId, institutionId, institutionName }[] }` | —                                                           |
| `POST /api/v1/plaid/link-token` `{ product, also? }`                         | `{ linkToken }`                                           | 400 on invalid product/also (same rules as `parseLinkArgs`) |
| `POST /api/v1/plaid/items` `{ publicToken, institutionId, allowDuplicate? }` | `{ itemId, institutionName, synced }`                     | 409 `{ message, existing: { itemId, institutionName } }`    |
| `POST /api/v1/plaid/items/discard` `{ publicToken }`                         | `{ ok: true }`                                            | —                                                           |
| `POST /api/v1/plaid/items/{itemId}/update-token`                             | `{ linkToken }`                                           | 404 `Linked bank not found`                                 |
| `DELETE /api/v1/plaid/items/{itemId}`                                        | `{ ok: true }`                                            | 404 `Linked bank not found`                                 |

All routes: `requireAdmin` first (403). Malformed JSON or wrong types give 400 `Invalid request`. A Plaid `INVALID_PUBLIC_TOKEN` gives 502 `Plaid sign-in expired. Start linking again.` Any other Plaid error gives 502 `Plaid request failed ({code})`. Other errors give 500 `Linking failed`. Every response carries the CORS headers. The 409 message reads `{institutionName ?? 'This bank'} is already linked.`

- [ ] **Step 1: Write failing tests** (mock the operations module and the Plaid client):
  - `rejects non-admin with 403 on every route` (table-driven over the six routes).
  - `link-token rejects missing product, unknown product, also equal to product` → 400.
  - `link-token passes principalId as the userId to linkTokenRequest`, and ignores a `userId` in the body.
  - `items POST returns 409 with existing on duplicate`.
  - `items POST maps INVALID_PUBLIC_TOKEN to 502 with the expired message` (Review Focus 2).
  - `update-token and DELETE return 404 for an unknown itemId` (Review Focus 4).
  - `GET items never includes accessToken` (deep-scan the JSON body).
  - `every response includes the CORS origin header`.
- [ ] **Step 2:** `bun run unit:plaid -- linkApi`. Expected: FAIL.
- [ ] **Step 3:** Implement. `parseBody.ts` holds the pure body validators.
- [ ] **Step 4:** `bun run unit:plaid`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(plaid): admin link API handler`

### Task 4: Template, IAM, bundle test

**Files:**

- Modify: `template.yaml` (after `PlaidFetcherFunctionLogGroup`)
- Modify: `tools/bundle-analysis/src/template.test.ts` (pinned function list, in template order)
- Modify: `src/handlers/plaid/jest.config.ts` only if the new folder needs adding to coverage roots

**Interfaces:**

- Produces: `PlaidLinkFunction` (`Condition: IsProdStack`, `Handler: plaid/linkApi/app.lambdaHandler`, nodejs24.x, arm64, esbuild with `EntryPoints: [plaid/linkApi/app.ts]`, `Timeout: 30`, no `VpcConfig`, no reserved concurrency), plus `PlaidLinkFunctionLogGroup` copying the fetcher's log-group pattern.
  - Env: `PLAID_ENV: production`, `PLAID_CLIENT_ID_PARAM`, `PLAID_SECRET_PARAM`, `PLAID_RAW_BUCKET: !Ref PlaidRawBucket`, `CORS_ALLOW_ORIGIN` exactly as `MetricsFunction`.
  - Events: the six routes from Task 3 on `RestApiId: !Ref ResourceQuerierApi` (they use the API's default authorizer, as the metrics route does).
  - Policies:
    - `ssm:GetParameter`, `GetParametersByPath`, `PutParameter`, `DeleteParameter` on `.../parameter/resourceQuerier/plaid/items` and `.../items/*`;
    - `ssm:GetParameter` on `client_id` and `secret`;
    - `kms:Decrypt` **and** `kms:Encrypt` with the fetcher's `kms:EncryptionContext:PARAMETER_ARN` condition on `.../parameter/resourceQuerier/plaid/*` (Encrypt is new; the fetcher has none to copy);
    - `s3:PutObject` on `${PlaidRawBucket.Arn}/plaid/raw/*`.

- [ ] **Step 1:** Update `template.test.ts`'s expected list to include `PlaidLinkFunction` in template order, then run it: `cd tools/bundle-analysis && bun test`. Expected: FAIL.
- [ ] **Step 2:** Add the resources to `template.yaml`.
- [ ] **Step 3:** `bun test` in `tools/bundle-analysis`. Expected: PASS. Then `sam validate --lint`. Expected: valid.
- [ ] **Step 4:** `sam build PlaidLinkFunction`. Expected: build succeeds.
- [ ] **Step 5: Sandbox smoke run (local only, never in a stack).** Create `src/handlers/plaid/linkApi/sandboxSmoke.ts` (not bundled; run with `bun`). It builds `LinkDeps` with a sandbox Plaid client (sandbox keys from the owner's environment, never the production SSM params), `itemsPath: '/resourceQuerier/plaid-sandbox-smoke/items/'`, and a **scratch bucket** given as an argument that is not `PlaidRawBucket` (the loader only watches that bucket). It creates a sandbox public token via `sandboxPublicTokenCreate` (institution `ins_109508`, product `investments`), then runs `exchangeAndLink` → `findDuplicate` hit on a second call → `removeItem`. Expected: `linked` with `synced: true`, then `duplicate`, then `removed`, and the scratch SSM path is empty afterwards. If the sandbox rejects `investments` for that institution (the README says only `identity` worked everywhere in Sandbox), use `identity`. Before running, ask the owner for the sandbox keys and the scratch bucket name.
- [ ] **Step 6: Commit** `feat(plaid): PlaidLinkFunction in the prod stack`

### Task 5: `itemId` on `/financial-accounts`

**Files:**

- Modify: `src/handlers/resourceQuerier/resources/plaid/getFinancialAccounts.ts` (select `i.plaid_item_id`, map to `itemId`)
- Modify: `src/handlers/resourceQuerier/types/index.ts` (`FinancialAccount.itemId: string`)
- Test: the existing `getFinancialAccounts` unit test (find it under `src/handlers/resourceQuerier/tests`)

**Interfaces:**

- Produces: `FinancialAccount.itemId: string` (the Plaid item id, `plaid_items.plaid_item_id`).

- [ ] **Step 1:** Add the assertion `itemId: 'item-abc'` from row `plaid_item_id: 'item-abc'` to the existing test. Run `bun run unit:resourceQuerier -- getFinancialAccounts`. Expected: FAIL.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run again. Expected: PASS. Then run the full `bun run unit:resourceQuerier`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(net-worth): expose Plaid item id on financial accounts`
- [ ] **Step 5:** Run resourceQuerier's own pre-push checks, push, and open a PR covering Tasks 1–5. In its body, note that the function's IAM (notably the new `kms:Encrypt`) is only proven by the first in-app link (Task 10, Step 6), because the CLI runs with the owner's credentials.

---

## budget-visualizer-app

### Task 6: Types, API calls, query and mutation keys, hooks

**Files:**

- Modify: `src/types/index.ts` (`FinancialAccount.itemId: string`; new types below)
- Modify: `src/api/queryKeys.ts` (`queryKeys.plaidItems: ['plaid-items'] as const`; `mutationKeys.plaidLinkToken`, `plaidExchange`, `plaidDiscard`, `plaidUpdateToken`, `plaidRemove`)
- Create: `src/api/plaid/plaidApi.ts` (the six calls), `src/api/plaid/usePlaidMutations.ts` (one exported hook per mutation), `src/api/plaid/plaidInvalidation.ts`
- Modify: `src/stories`/mocks for `FinancialAccount` fixtures that now need `itemId` (typecheck finds them)
- Test: `tests/unit/plaidApi.test.ts`, `tests/unit/usePlaidMutations.test.tsx`

**Interfaces:**

- Produces:
  - `type LinkProduct = 'investments' | 'liabilities' | 'identity'`
  - `type LinkedItem = { itemId: string; institutionId: string | null; institutionName: string | null }`
  - `type ExchangeResult = { itemId: string; institutionName: string | null; synced: boolean }`
  - `type DuplicateConflict = { message: string; existing: { itemId: string; institutionName: string | null } }`
  - `fetchPlaidItems(): Promise<LinkedItem[]>`; `createLinkToken(b: { product: LinkProduct; also?: 'investments' | 'liabilities' }): Promise<string>`; `exchangePublicToken(b: { publicToken: string; institutionId: string | null; allowDuplicate: boolean }): Promise<ExchangeResult>`; `discardPublicToken(publicToken: string): Promise<void>`; `createUpdateToken(itemId: string): Promise<string>`; `removePlaidItem(itemId: string): Promise<void>`
  - `duplicateConflict(err: unknown): DuplicateConflict | null`: reads a 409 `HttpError` body.
  - `invalidateAfterPlaidChange(queryClient): Promise<void>`: invalidates `plaidItems`, `financialAccounts`, `liabilities`, `netWorth.all`. Callers `void` it.
  - Hooks: `useCreateLinkToken`, `useExchangePublicToken`, `useDiscardPublicToken`, `useCreateUpdateToken`, `useRemovePlaidItem`, each `useMutation` with its key. The exchange/remove hooks `void invalidateAfterPlaidChange(...)` in `onSuccess`.

- [ ] **Step 1: Write failing tests:**
  - each API function hits the right method and path (no `/api/v1` prefix);
  - `duplicateConflict` returns the body for a 409 and `null` for a 500;
  - `useRemovePlaidItem` success invalidates the four keys;
  - mutations don't retry (a 500 leads to one call).
- [ ] **Step 2:** `bun run test -- plaid`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `bun run test` and `bun run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(net-worth): Plaid link API layer`

### Task 7: Plaid Link loader and CSP

**Files:**

- Create: `src/utils/loadPlaidLink.ts`
- Modify: `vite.config.ts` (`cspDirectives()`: add `https://cdn.plaid.com` to `script-src`; replace `frame-src 'none'` with `frame-src https://cdn.plaid.com`; extend the doc comment with the accepted-risk note from the spec)
- Test: `tests/unit/loadPlaidLink.test.ts`; the existing CSP test if one exists (`grep -rl cspDirectives tests`), otherwise create `tests/unit/cspDirectives.test.ts`

**Interfaces:**

- Produces: `openPlaidLink(opts: { token: string; onSuccess: (publicToken: string, institutionId: string | null) => void; onExit: () => void }): Promise<void>`. It injects `https://cdn.plaid.com/link/v2/stable/link-initialize.js` once (memoised promise, and a script tag is never added twice), then calls `window.Plaid.create({...}).open()`. The test double sets `window.Plaid`.

- [ ] **Step 1: Write failing tests:**
  - `injects the script once across two calls`;
  - `rejects when the script fails to load` (fire `error` on the tag) and a later call retries;
  - `passes institution_id from metadata to onSuccess`;
  - `cspDirectives includes cdn.plaid.com in script-src and frame-src and no default-src`.
- [ ] **Step 2:** `bun run test -- loadPlaidLink cspDirectives`. Expected: FAIL.
- [ ] **Step 3:** Implement both.
- [ ] **Step 4:** Tests PASS. Then `bun run build && bun run preview`, open the net-worth page, and confirm no CSP violation from loading the page itself.
- [ ] **Step 5: Commit** `feat(net-worth): on-demand Plaid Link loader and CSP`

### Task 8: Link dialog

**Files:**

- Create: `src/components/netWorth/LinkAccountDialog.tsx`, `src/components/netWorth/DuplicateBankWarning.tsx`, `src/components/netWorth/useImportPolling.ts`, `src/components/netWorth/LinkAccountDialog.stories.tsx`
- Test: `tests/unit/LinkAccountDialog.test.tsx`, `tests/unit/useImportPolling.test.ts`

**Interfaces:**

- Consumes: Task 6 hooks and `fetchPlaidItems` (via `useQuery(queryKeys.plaidItems)`); Task 7 `openPlaidLink`.
- Produces: `<LinkAccountDialog open: boolean; onOpenChange: (o: boolean) => void />`; `useImportPolling(itemId: () => string | null, opts?: { intervalMs?: number; capMs?: number }): () => 'idle' | 'importing' | 'done' | 'timed_out'` (defaults 3000 / 60000; refetches `financialAccounts` until any account has `itemId`).

States: `pick` (radio: `Investments — 401(k), IRA, brokerage` / `Loans — mortgage, student, credit card` / `Checking only`; checkbox `Also add {the other}` shown only for investments/liabilities, unchecked; "Already linked:" list) → `linking` (Plaid open) → `duplicate` (warning, confirm checkbox, `Link anyway` disabled until checked, `Cancel` → discard) → `importing` (`Importing {institution}…`) → `done` / `timed_out` (`Linked. Accounts will appear after the next sync.`, also shown at once when `synced: false`).

- [ ] **Step 1: Write failing tests** (stub `openPlaidLink`, mock hooks):
  - `Continue is disabled until a product is picked` (no default);
  - `also checkbox is unchecked by default and hidden for identity`;
  - `onExit returns to pick with no exchange call` (Review Focus 1);
  - `409 shows the exact duplicate copy; Link anyway disabled until confirm is checked; resend has allowDuplicate true`;
  - `Cancel on duplicate calls discard with the same public token`;
  - `expired-token 502 shows ApiErrorAlert and a Start again button that returns to pick` (Review Focus 2);
  - `Continue and Link anyway are disabled while pending` (Review Focus 3);
  - `synced false skips importing and shows the next-sync message`;
  - `useImportPolling`: resolves `done` when an account with the matching `itemId` appears even if `institutionName` is null (Review Focus 5); `timed_out` after the cap (fake timers).
- [ ] **Step 2:** `bun run test -- LinkAccountDialog useImportPolling`. Expected: FAIL.
- [ ] **Step 3:** Implement with Kobalte Dialog. Stories for each state.
- [ ] **Step 4:** `bun run test`, `bun run typecheck`, `bun run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(net-worth): link account dialog with duplicate warning`

### Task 9: Linked banks list, reconnect, remove; per-Item warnings

**Files:**

- Create: `src/components/netWorth/LinkedBanksList.tsx`, `src/components/netWorth/RemoveBankDialog.tsx`, `src/components/netWorth/useReconnect.ts`, `src/components/netWorth/LinkedBanksList.stories.tsx`
- Modify: `src/components/netWorth/NetWorthPage.tsx` (move `itemWarnings` to `netWorthPageUtils.ts`, regroup by `itemId`, and return `{ itemId, text }[]`; drop the "accounts carry no Item id" comment)
- Test: `tests/unit/LinkedBanksList.test.tsx`, `tests/unit/netWorthPageUtils.test.ts` (extend)

**Interfaces:**

- Consumes: Task 6 hooks; Task 7 `openPlaidLink`.
- Produces:
  - `useReconnect(): { reconnect: (itemId: string) => void; isPending: () => boolean; error: () => unknown; reconnectedItemId: () => string | null }`: update-token, then open Link. Link success means no exchange, then `void invalidateAfterPlaidChange`.
  - `<LinkedBanksList />`: rows from `plaidItems`, each with `Reconnect` and `Remove`.
  - `<RemoveBankDialog itemId institutionName open onOpenChange />`: body `Remove {institution}? It stops syncing and stops Plaid billing for this bank. Its history stays.`
  - `itemWarnings(accounts: FinancialAccount[]): { itemId: string; text: string }[]`

- [ ] **Step 1: Write failing tests:**
  - `itemWarnings keeps two Items at one institution separate`;
  - `a login-needed warning renders a Reconnect button for its itemId`;
  - `a bank with no accounts still appears in LinkedBanksList with Reconnect and Remove`;
  - `after reconnect success the row shows "Reconnected — status updates after the next sync"`;
  - `Remove confirm is disabled while pending` (Review Focus 3);
  - `Remove 404 shows ApiErrorAlert titled "Couldn't remove bank"`.
- [ ] **Step 2:** `bun run test -- LinkedBanksList netWorthPageUtils`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `bun run test`, `bun run typecheck`, `bun run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(net-worth): linked banks list with reconnect and remove`

### Task 10: Page wiring, admin gate, e2e

**Files:**

- Modify: `src/components/netWorth/NetWorthPage.tsx` (an admin-only `Link account` button opening `LinkAccountDialog`; `LinkedBanksList` under the account groups; the empty state keeps the CLI hint and adds the button for admins)
- Create: `tests/e2e/pages/NetWorthLinkPage.ts` (POM); add it to both `test` and `authenticatedTest` in `tests/e2e/fixtures/fixtures.ts`
- Create: `tests/e2e/net-worth-linking.spec.ts`
- Modify: `src/components/netWorth/NetWorthPage.stories.tsx` (admin and non-admin variants)

**Interfaces:**

- Consumes: Tasks 8–9 components. Admin check: `authState.user.role === 'admin'`.

- [ ] **Step 1: Write failing tests:**
  - unit: `non-admin sees no Link account button and no LinkedBanksList`;
  - e2e (API mocked with `page.route`, `window.Plaid` stubbed via `addInitScript`): link, then importing, then the account appears; duplicate, then link anyway; duplicate, then cancel, which calls discard; reconnect; remove with confirm.
- [ ] **Step 2:** `bun run test -- NetWorth` and `bun run test:e2e -- net-worth-linking`. Expected: FAIL.
- [ ] **Step 3:** Implement the wiring.
- [ ] **Step 4:** Run the full suite: `bun run prepush`, `bun run test`, `bun run test:e2e`, `bun run build-storybook --quiet`. Expected: all PASS.
- [ ] **Step 5: Commit and PR** `feat(net-worth): link, reconnect and remove banks in the app`. The PR body states it depends on the resourceQuerier PR being deployed.
- [ ] **Step 6: Production check (owner, after both deploys):** link one bank in the app that the owner already intends to link. Confirm it appears within about 60s, then check the Plaid Dashboard for which products landed on the Item. This also proves the function's new `kms:Encrypt` statement.

## Deploy order

1. resourceQuerier PR (Tasks 1–5), deployed to the prod stack (requires #487 deployed).
2. budget-visualizer-app PR (Tasks 6–10).
3. Task 10, Step 6.
