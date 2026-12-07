# Manual Student Loans Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner add the two Aidvantage loans to Net worth as manual accounts. Each
loan's balance history comes from its Aidvantage CSV, and its rate and payoff details from a
small form.

**Architecture:** Manual accounts live in the existing `plaid_*` tables, marked by a new
`source` column. All existing Net worth reads keep working. resourceQuerier gains four
`/manual-accounts` routes, plus two changes to the net worth series: it starts at the
earliest Plaid snapshot, and manual accounts never count as stale. The app parses the CSV in
the browser, sends only `{ date, balance }` points, and puts a ⋯ menu on manual rows in the
Debts column.

**Tech Stack:** resourceQuerier: TypeScript Lambda, `pg`, Jest (unit plus Testcontainers
integration), SAM `template.yaml`. App: SolidJS 2, @tanstack/solid-query 6, Kobalte dialogs,
Vitest, Storybook with MSW.

**Spec:** `docs/superpowers/specs/2026-12-06-manual-student-loans-design.md` (this repo).

## Global Constraints

- **Two repos, two PRs.** Tasks 1–4 are in `~/src/resourceQuerier`, branch
  `feat/manual-student-loans` off `main`. Tasks 5–8 are in this repo, a branch of the same
  name off `main`. The app PR merges only after the backend is deployed.
- **The migration needs a `pending` entry** in `db/prod-snapshot.json`, with a
  `deployAcknowledgement` (resourceQuerier `CLAUDE.md`). Applying it to production with
  `scripts/migrate.sh` is the owner's step, because it writes to production. The PR is not
  mergeable until the owner confirms it's applied and the acknowledgement says so with the
  date.
- **Manual loans:** `type = 'loan'`, `subtype = 'student'`, `iso_currency_code = 'USD'`.
  Manual items have `status = 'ok'` and `plaid_item_id IS NULL`. The liability row has
  `kind = 'student'` and `raw = '{"source":"manual"}'`.
- **Copy, verbatim:**
  - Parser error: `This doesn't look like an Aidvantage loan history file.`
  - Default institution: `Aidvantage`
- **Gap fill:** between consecutive points more than **300** days apart, insert a point on
  the 1st of each month carrying the earlier balance.
- **Balance upload:** at most **5,000** points. Each balance is ≥ 0 with at most 2 decimal
  places. No duplicate dates. Same-date re-uploads **overwrite**.
- **Real Aidvantage files are never committed.** Fixtures copy their shape with made-up
  numbers.
- **App rules from `CLAUDE.md`:**
  - Reads go through `settledData`.
  - Writes go through `useMutation` hooks with `mutationKeys`, called as
    `mutate(v).then(ok, err)`.
  - Errors render with `ApiErrorAlert`. Money is formatted with `formatUsd*`. Ids are parsed
    with `parsePositiveIntId`.
  - One component per file.
- **Before every push:**
  - Backend: `bun run prepush`.
  - App: `bun run prepush && bun run test`.

## Review Focus

1. **The combined `AccountHistory.csv`, or any other CSV, uploaded instead of a per-loan
   file:** it has no `UnpaidPrincipalBalanceValue` column. Expect the parser error, and
   nothing sent. Test: Task 5.
2. **Same-day payment, reversal and re-post rows:** the day's balance must be the first row
   for that date in file order, not the last. Test: Task 5.
3. **A newer file re-uploaded over stored history:** same dates are overwritten, new dates
   added, no duplicates. Test: Task 3.
4. **A manual route called with another user's account id, or a Plaid account's id:**
   expect 404 and no write. Test: Task 3.
5. **A Plaid sync running after manual loans exist:** the loader must not close or modify
   manual accounts. Test: Task 1.

---

### Task 1: Migration 008 — manual source on items and accounts (resourceQuerier)

**Files:**

- Create: `db/migrations/008_manual_accounts.sql`
- Modify: `db/schema.sql` (the same objects, so the test DB and the drift gate match)
- Modify: `db/prod-snapshot.json` (`pending` entries for `plaid_items` and `plaid_accounts`)
- Test: `src/handlers/plaid/tests/applyRawFile.integration.test.ts` (add a case)
- Test: `src/handlers/resourceQuerier/tests/resources/manualAccounts/schema.integration.test.ts`

**Interfaces:**

- Produces:
  - `plaid_items.source` and `plaid_accounts.source`: `varchar(16) NOT NULL DEFAULT
'plaid'`, CHECK in (`'plaid'`, `'manual'`).
  - `plaid_items.plaid_item_id` and `plaid_accounts.plaid_account_id` become nullable. A
    CHECK requires `(source = 'plaid') = (… IS NOT NULL)` on each table.
  - A unique constraint `plaid_items_id_source_key (id, source)`, and an FK
    `plaid_accounts (item_id, source) → plaid_items (id, source)`.

- [ ] **Step 1: Write the failing tests**

  In `schema.integration.test.ts`:

  - `manual item without plaid_item_id inserts`
  - `plaid item without plaid_item_id is rejected` (expects an `23514` check violation)
  - `manual account under a plaid item is rejected` (expects an `23503` FK violation)
  - `manual account without plaid_account_id under a manual item inserts`

  In `applyRawFile.integration.test.ts`:

  - `leaves manual accounts of the same user untouched`
  - Seed a manual item and account, then apply a raw file for a Plaid item of the same user
    whose accounts list is empty.
  - Assert the manual account still has `is_active = true` and `closed_on IS NULL`.

- [ ] **Step 2: Run them and confirm they fail**

  Run:

  ```bash
  cd src/handlers && bun run test:integration:resourceQuerier -- manualAccounts/schema
  ```

  Expected: FAIL (column `source` does not exist).

- [ ] **Step 3: Write the migration and update the schema**

  Write `008_manual_accounts.sql` inside `BEGIN … COMMIT`, using idempotent `ADD COLUMN IF
NOT EXISTS` and named constraints. Mirror it in `db/schema.sql`.

  Add `pending` entries naming each table, its facet and `008_manual_accounts.sql`. Set
  `deployAcknowledgement` to `"not yet applied; code using it ships in this PR, apply before
merge"`. The owner replaces this with "applied to production on <date>" after migrating.

- [ ] **Step 4: Run the tests and confirm they pass**

  Run:

  ```bash
  cd src/handlers && bun run test:integration:resourceQuerier -- manualAccounts/schema && bun run test:integration:plaid -- applyRawFile
  ```

  Then run `bun run drift:check` and `bun run drift:pending -- --warn` from the repo root.

  Expected: all PASS. Pending lists the two entries as acknowledged.

- [ ] **Step 5: Commit**

  ```bash
  git commit -m "feat(db): allow manual (non-Plaid) items and accounts"
  ```

### Task 2: Net worth series — chart starts at Plaid data, manual accounts never stale (resourceQuerier)

**Files:**

- Modify: `src/handlers/resourceQuerier/resources/plaid/buildNetWorthSeries.ts`
  (`SeriesAccount`, `groupSnapshots`, `classifyAccount`)
- Modify: `src/handlers/resourceQuerier/resources/plaid/getNetWorth.ts` (accounts query
  selects `a.source`, mapped into `SeriesAccount`)
- Test: `src/handlers/resourceQuerier/tests/resources/plaid/buildNetWorthSeries.test.ts`

**Interfaces:**

- Consumes: `plaid_accounts.source` (Task 1).
- Produces: `SeriesAccount` gains `source: 'plaid' | 'manual'`. `buildNetWorthSeries`
  keeps its signature.

- [ ] **Step 1: Write the failing tests** (in `buildNetWorthSeries.test.ts`; existing
      fixtures get `source: 'plaid'`)

  - `starts at the earliest plaid snapshot, not an earlier manual one`
    - Manual loan snapshots on 2026-01-01 and 2026-06-01. A Plaid depository snapshot on
      2026-12-05.
    - Called with `from = '2026-01-01'`, `to = '2026-12-06'`.
    - The first point is `2026-12-05`, with `liabilities` equal to the 2026-06-01 manual
      balance.
  - `returns no points when only manual accounts have snapshots`: expect `[]`.
  - `never lists a manual account as stale`: a manual snapshot 30 days before `to`. No
    point's `staleAccountIds` contains it, and its balance is still counted.
  - `still lists a plaid account as stale`: an unchanged existing case, with an explicit
    assertion.

- [ ] **Step 2: Run them and confirm they fail**

  Run:

  ```bash
  cd src/handlers && bun run unit:resourceQuerier -- buildNetWorthSeries
  ```

  Expected: FAIL.

- [ ] **Step 3: Implement**

  - `groupSnapshots` computes `earliest` over accounts with `source === 'plaid'` only.
    Manual snapshots still go into `byAccount` for carry-forward.
  - In `classifyAccount`, a manual account with a snapshot returns `'new'` or `'fresh'`,
    never `'stale'`.

- [ ] **Step 4: Run them and confirm they pass**

  Run:

  ```bash
  cd src/handlers && bun run unit:resourceQuerier
  ```

  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git commit -m "feat(net-worth): start series at Plaid data; manual accounts are never stale"
  ```

### Task 3: `/manual-accounts` routes (resourceQuerier)

**Files:**

- Create: `src/handlers/resourceQuerier/resources/manualAccounts/validateManualAccountInput.ts`
  (pure)
- Create in the same folder:
  - `createManualAccount.ts`
  - `putManualBalances.ts`
  - `putManualDetails.ts`
  - `deleteManualAccount.ts`
- Modify: `src/handlers/resourceQuerier/resources/routeHandlers.ts`
- Modify: `template.yaml` (four `Api` events on the same function as `GetFinancialAccounts`,
  with the same `Auth.InvokeRole`)
- Test: `src/handlers/resourceQuerier/tests/resources/manualAccounts/validateManualAccountInput.test.ts`
- Test: `src/handlers/resourceQuerier/tests/resources/manualAccounts/manualAccounts.integration.test.ts`

**Interfaces:**

- Consumes: Task 1's schema.
- Produces (base `/api/v1`; every handler is `(event, context, client, userId)`):
  - `POST /manual-accounts`
    - Body: `{ institutionName: string, name: string }`, each trimmed, 1–100 characters.
    - Reuses the user's manual item whose `lower(institution_name)` matches; otherwise
      creates one.
    - Returns `201 { id: number, name: string, institutionName: string }`.
  - `PUT /manual-accounts/{accountId}/balances`
    - Body: `{ points: { date: string; balance: number }[] }`.
    - Upserts `plaid_balance_snapshots` with `ON CONFLICT (account_id, as_of_date) DO UPDATE
SET current = EXCLUDED.current, captured_at = EXCLUDED.captured_at`.
    - Returns `200 { upserted: number }`.
  - `PUT /manual-accounts/{accountId}/details`
    - Body: `{ interestRatePercentage: number | null, expectedPayoffDate: string | null,
originationPrincipalAmount: number | null }`.
    - Upserts `plaid_liabilities`.
    - Returns `200` with the `Liability` shape `GET /liabilities` returns.
  - `DELETE /manual-accounts/{accountId}`
    - Deletes the liability row, snapshots and account in one transaction, then the item if
      it has no accounts left.
    - Returns `204`.
  - Validator exports:
    - `parseCreateBody(body: unknown): { ok: true; value: { institutionName: string; name:
string } } | { ok: false; error: string }`
    - `parseBalancesBody(body: unknown)`: same result shape, `value: { date: string;
balance: number }[]`
    - `parseDetailsBody(body: unknown)`: same result shape, `value: { interestRatePercentage:
number | null; expectedPayoffDate: string | null; originationPrincipalAmount: number |
null }`

- [ ] **Step 1: Write the failing unit tests** (in `validateManualAccountInput.test.ts`)

  - `parseBalancesBody` rejects:
    - an empty `points`
    - 5,001 points
    - `date: '2026-02-30'` and `'02/05/2026'`
    - `balance: -1`, `balance: 1.234`, `balance: NaN`
    - duplicate dates
  - `parseBalancesBody` accepts `[{ date: '2014-01-22', balance: 23220.17 }]`.
  - `parseDetailsBody` accepts:
    - all-null
    - `{ interestRatePercentage: 4, expectedPayoffDate: '2038-09-05',
originationPrincipalAmount: 23218.27 }`
  - `parseDetailsBody` rejects a rate of `-0.1` or `100.01`, and a negative principal.
  - `parseCreateBody` rejects names that are blank or 101 characters long, and trims
    whitespace.

- [ ] **Step 2: Write the failing integration tests** (in
      `manualAccounts.integration.test.ts`; uses `createTestPool`, `setup`, `TEST_USER_ID`,
      `teardown`, as in `getCsvImports.integration.test.ts`)

  - `create then create again reuses the Aidvantage item`: two accounts, one `plaid_items`
    row with `source = 'manual'`.
  - `re-upload overwrites same dates and adds new ones`:
    - Upload 2 points, then 3 points where one date overlaps with a new balance.
    - Expect 4 rows, with the overlapping date holding the new value.
  - `details upsert writes kind student and raw source manual`
  - `another user's account id returns 404 and writes nothing` (all three write routes)
  - `a plaid account id returns 404` (seed a Plaid item and account)
  - `delete removes account, snapshots, liability, and the empty item`
  - `GET /financial-accounts lists the manual loan with source manual and itemId null`: this
    covers Task 4's change, so write it now and expect it to fail until Task 4.

- [ ] **Step 3: Run them and confirm they fail**

  Run:

  ```bash
  cd src/handlers && bun run unit:resourceQuerier -- validateManualAccountInput && bun run test:integration:resourceQuerier -- manualAccounts
  ```

  Expected: FAIL.

- [ ] **Step 4: Implement the validator, then the four handlers, routes and template events**

  - Each handler parses `accountId` from `pathParameters` as a positive integer.
  - Before any write, confirm ownership and manual source with
    `SELECT … WHERE id = $1 AND user_id = $2 AND source = 'manual'`. On no row, return
    `createErrorResponse(404, 'Not found')`.
  - Use `createResponse` / `createErrorResponse` from `shared/helpers/responseHelpers`.

- [ ] **Step 5: Run them and confirm they pass** (except the `/financial-accounts` case,
      which is Task 4's)

  Run the commands from Step 3. Expected: PASS apart from that one case.

- [ ] **Step 6: Commit**

  ```bash
  git commit -m "feat(net-worth): manual account routes for balances, details and delete"
  ```

### Task 4: `/financial-accounts` returns manual accounts (resourceQuerier)

**Files:**

- Modify: `src/handlers/resourceQuerier/resources/plaid/getFinancialAccounts.ts`
  (keep the inner `JOIN plaid_items`, since every account, manual ones included, has an
  item; select `a.source`; `toAccount` maps `plaid_item_id` to `itemId: string | null`)
- Modify: `src/handlers/resourceQuerier/types/index.ts` (`FinancialAccount.itemId: string |
null`, `source: 'plaid' | 'manual'`)

**Interfaces:**

- Produces: `FinancialAccount` gains `source: 'plaid' | 'manual'`. Its `itemId` becomes
  `string | null` (null for manual).

- [ ] **Step 1: Run the Task 3 `/financial-accounts` integration case and confirm it fails**
- [ ] **Step 2: Implement the change listed under Files**
- [ ] **Step 3: Run the checks**

  Run, from the repo root:

  ```bash
  bun run prepush
  ```

  Then:

  ```bash
  cd src/handlers && bun run test:integration:resourceQuerier
  ```

  Expected: all PASS.

- [ ] **Step 4: Commit and push, and open the backend PR**

  ```bash
  git commit -m "feat(net-worth): list manual accounts with their source"
  ```

  Then push and open the PR. Its body says the migration must be applied (the owner's step)
  before merge.

### Task 5: Aidvantage CSV parser (app)

**Files:**

- Create: `src/components/netWorth/helpers/parseAidvantageHistory.ts`
- Create: `src/components/netWorth/helpers/fillLongGaps.ts`
- Test: `tests/unit/parseAidvantageHistory.test.ts`
- Test: `tests/unit/fillLongGaps.test.ts`

**Interfaces:**

- Produces:
  - `type BalancePoint = { date: string; balance: number }` (exported from
    `parseAidvantageHistory.ts`; `date` is ISO `YYYY-MM-DD`)
  - `parseAidvantageHistory(text: string): { ok: true; points: BalancePoint[] } | { ok:
false; error: string }`. Points come back oldest first, one per date.
  - `fillLongGaps(points: BalancePoint[], maxGapDays = 300): BalancePoint[]`

- [ ] **Step 1: Write the failing tests**

  The fixture is an inline string in the real shape: the `<!DOCTYPE …>` prefix glued to the
  header, trailing commas, quoted `"$15,077.05"`, newest first. Use made-up amounts.

  `parseAidvantageHistory`:

  - `strips the doctype prefix and parses quoted thousands`
  - `uses the first row in file order for a date with several rows`: three `07/03/2018`
    rows with balances `8,877.10`, `8,913.33`, `8,750.07` produce
    `{ date: '2018-07-03', balance: 8877.1 }`.
  - `returns points oldest first`
  - `rejects a file without UnpaidPrincipalBalanceValue`: the combined-history header
    `Date,Description,Principal,Interest,Fees,Total,` returns
    `{ ok: false, error: "This doesn't look like an Aidvantage loan history file." }`.
  - `accepts CRLF line endings and a UTF-8 BOM`
  - `converts 01/22/2014 to 2014-01-22 without Date objects`: the suite runs in
    America/New_York.

  `fillLongGaps`:

  - `fills a 2020-03-31 → 2023-09-01 gap with month-starts at the earlier balance`: the
    first fill is `2020-04-01`, the last `2023-09-01` is the original point. All fills hold
    the earlier balance.
  - `leaves gaps of 300 days or less alone`

- [ ] **Step 2: Run them and confirm they fail**

  Run:

  ```bash
  bun run test -- parseAidvantageHistory fillLongGaps
  ```

  Expected: FAIL.

- [ ] **Step 3: Implement both helpers**

  - Find the header by `indexOf('Date,')` on the first line.
  - Use a small quote-aware split (no new dependency). Money is
    `Number(s.replace(/[$,]/g, ''))`.
  - Build dates by string slicing.

- [ ] **Step 4: Run them and confirm they pass**

  Run the command from Step 2. Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git commit -m "feat(net-worth): parse Aidvantage loan history CSVs"
  ```

### Task 6: Manual account API client, mutation hooks and types (app)

**Files:**

- Create: `src/api/netWorth/manualAccountsApi.ts`
- Create: `src/api/netWorth/useManualAccountMutations.ts`
- Modify:
  - `src/api/queryKeys.ts` (`mutationKeys.createManualAccount`, `putManualBalances`,
    `putManualDetails`, `deleteManualAccount`)
  - `src/api/queryInvalidation.ts` (`invalidateAfterManualAccountChange(queryClient)`:
    `financialAccounts`, `liabilities`, `netWorth.all`)
  - `src/types/index.ts` (`FinancialAccount.itemId: string | null`, `source: 'plaid' |
'manual'`)
  - `src/components/netWorth/netWorthPageUtils.ts` (`itemWarnings` skips accounts with
    `itemId === null`)
  - `src/mocks/storybookNetWorthHandlers.ts` (fixtures gain `source`, plus handlers for the
    four routes)
- Test: `tests/unit/manualAccountsApi.test.ts`
- Test: `tests/unit/useManualAccountMutations.test.tsx`
- Test: `tests/unit/netWorthPageUtils.test.ts` (add a case)

**Interfaces:**

- Consumes: the Task 3 routes and Task 4's `FinancialAccount`.
- Produces:
  - `createManualAccount(b: { institutionName: string; name: string }): Promise<{ id:
number; name: string; institutionName: string }>`
  - `putManualBalances(b: { accountId: number; points: BalancePoint[] }): Promise<{
upserted: number }>`
  - `putManualDetails(b: { accountId: number; interestRatePercentage: number | null;
expectedPayoffDate: string | null; originationPrincipalAmount: number | null }):
Promise<Liability>`
  - `deleteManualAccount(accountId: number): Promise<void>`
  - Hooks, one per function: `useCreateManualAccount()`, `usePutManualBalances()`,
    `usePutManualDetails()`, `useDeleteManualAccount()`. Each `void`s
    `invalidateAfterManualAccountChange` in `onSuccess`.

- [ ] **Step 1: Write the failing tests**

  - The API tests assert the path, method and body for each function. Model them on
    `plaidApi.test.ts`.
  - The hook tests assert that invalidation of `financialAccounts`, `liabilities` and
    `netWorth.all` happens after success. Model them on `usePlaidMutations.test.tsx`.
  - `itemWarnings ignores manual accounts` (in `netWorthPageUtils.test.ts`)

- [ ] **Step 2: Run them and confirm they fail**

  Run:

  ```bash
  bun run test -- manualAccounts useManualAccountMutations netWorthPageUtils
  ```

  Expected: FAIL.

- [ ] **Step 3: Implement the files listed above**

- [ ] **Step 4: Run them and confirm they pass**

  Run the command from Step 2, then `bun run typecheck`. Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git commit -m "feat(net-worth): manual account API client and mutations"
  ```

### Task 7: Loan dialogs (app)

**Files:**

- Create, in `src/components/netWorth/`:
  - `AddLoanDialog.tsx`
  - `UploadHistoryDialog.tsx`
  - `EditLoanDetailsDialog.tsx`
  - `DeleteLoanDialog.tsx`
- Create: `.stories.tsx` for each, using the Task 6 MSW handlers
- Test, in `tests/unit/`:
  - `AddLoanDialog.test.tsx`
  - `UploadHistoryDialog.test.tsx`
  - `EditLoanDetailsDialog.test.tsx`
  - `DeleteLoanDialog.test.tsx`

**Interfaces:**

- Consumes: Task 5's parser and gap fill, and Task 6's hooks.
- Produces (every dialog takes `open: boolean` and `onOpenChange(open: boolean)`):
  - `AddLoanDialog` takes `onCreated(accountId: number)`, which the page uses to open
    Upload history next.
  - `UploadHistoryDialog` takes `account: { id: number; name: string }`.
  - `EditLoanDetailsDialog` takes `account: { id: number; name: string }` and `liability:
Liability | undefined`, which pre-fills the form.
  - `DeleteLoanDialog` takes `account: { id: number; name: string }`.

- [ ] **Step 1: Write the failing tests**

  - **Add:** institution defaults to `Aidvantage`. Submit is disabled while the name is
    blank. Success calls `onCreated(id)`.
  - **Upload:**
    - Choosing a valid file shows a preview: point count, first and last date, latest
      balance formatted with `formatUsd`.
    - Confirm sends the `fillLongGaps(parse(...))` points.
    - An invalid file shows the parser error, and the Confirm button is absent.
    - A 4xx renders through `ApiErrorAlert`.
  - **Edit details:**
    - Pre-fills from `liability`.
    - Empty fields are sent as `null`.
    - A rate of `4.75` is sent as the number `4.75`.
  - **Delete:** the confirm text names the loan and says its history is deleted too.
    Confirming calls the delete hook, then closes.

- [ ] **Step 2: Run them and confirm they fail**

  Run:

  ```bash
  bun run test -- LoanDialog UploadHistoryDialog
  ```

  Expected: FAIL.

- [ ] **Step 3: Implement the four dialogs**

  Use the `ui/dialog` primitives, as `RemoveBankDialog` does. Read the file with
  `file.text()`. Store no file contents beyond the dialog's lifetime.

- [ ] **Step 4: Run them and confirm they pass**

  Run the command from Step 2. Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git commit -m "feat(net-worth): add, upload, edit and delete dialogs for manual loans"
  ```

### Task 8: Debts rows and page wiring (app)

**Files:**

- Modify: `src/components/netWorth/AccountList.tsx`
  - Rows show `· payoff MMM YYYY` when `expectedPayoffDate` is set.
  - New optional prop `rowActions?: (account: FinancialAccount) => JSX.Element | undefined`,
    rendered at the end of the row.
- Create: `src/components/netWorth/ManualLoanMenu.tsx` (⋯ menu: Upload history · Edit
  details · Delete)
- Modify: `src/components/netWorth/NetWorthPage.tsx`
  - An `Add loan` button next to `Link account`.
  - Dialog state, with which account each dialog is for.
  - `rowActions` on the Debts list, for `source === 'manual'` rows only.
- Modify: `src/components/netWorth/NetWorthPage.stories.tsx` (a story with two manual loans)
- Test: `tests/unit/NetWorthPage.test.tsx` (add cases)

**Interfaces:**

- Consumes: Task 6's types and Task 7's dialogs.

- [ ] **Step 1: Write the failing tests**

  - `manual loans show rate and payoff date and a ⋯ menu`: fixture liability `4`,
    `'2038-09-05'`. The row shows `4%` and `payoff Sep 2038`, with
    `data-testid="manual-loan-menu-{id}"`.
  - `plaid debts get no ⋯ menu`
  - `Add loan opens the dialog, and creating a loan opens Upload history for it`
  - The payoff month comes from the ISO date by string slicing, so it doesn't shift a month
    in New York.

- [ ] **Step 2: Run them and confirm they fail**

  Run:

  ```bash
  bun run test -- NetWorthPage
  ```

  Expected: FAIL.

- [ ] **Step 3: Implement the files listed above**

- [ ] **Step 4: Run all checks**

  Run:

  ```bash
  bun run prepush && npx tsc -b && bun run test
  ```

  Then build Storybook. Expected: all pass.

- [ ] **Step 5: Commit, push and open the app PR**

  ```bash
  git add docs/superpowers/specs/2026-12-06-manual-student-loans-design.md docs/superpowers/plans/2026-12-06-manual-student-loans.md
  git commit -m "feat(net-worth): manual student loans in Debts with upload, details and delete"
  ```

  Then push and open the PR. Its body links the backend PR and says it merges after that
  one deploys.
