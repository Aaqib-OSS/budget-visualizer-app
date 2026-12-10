# Pending Transactions Tab + Review Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Pending into a tab on the Transactions page, rendered with the main list's row components, and keep "needs review" consistent between Recent and Pending on every category write.

**Architecture:** Two PRs. Part A (resourceQuerier) adds one shared SQL "pending twin" predicate, uses it to return `review_status` on transaction list rows, to mark twins reviewed from `updateTransaction` / `updateMemo`, and in a one-off repair script. Part B (this repo) adds Recent/Pending tabs (`?tab=pending`) around the list card, renders pending rows through `TransactionsTableListCard`, approves on category pick, shows a "Needs review" badge on Recent, and removes the old page and nav entry. Part B tolerates a backend without `review_status`.

**Tech Stack:** Backend: Node Lambda, `pg`, Jest (unit + Testcontainers integration), bun. Frontend: SolidJS 2, @solidjs/router 2, @tanstack/solid-query 6, Kobalte 2 tabs, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-pending-transactions-tab-design.md`

## Global Constraints

- Every new backend query is scoped by `user_id` on both `transactions` and `pending_transactions`.
- Twin match (verbatim, one definition): same `user_id`; `t.transaction_number` = the pending row's resolved number, `COALESCE(NULLIF(btrim(p.transaction_number), ''), NULLIF(btrim(p.transaction_data->>'transaction_number'), ''))`, non-null; `t.date::date = p.date`; `t.memo = p.memo`; `round(t.amount_debit::numeric, 2) IS NOT DISTINCT FROM p.amount_debit`.
- `review_status` values: `'pending' | 'reviewed' | null` — `'pending'` if any twin has `status = 'pending'`, else `'reviewed'` if any twin exists, else `null`.
- Marking reviewed sets `status = 'reviewed'`, `assigned_category`, `reviewed_at = now()`, only where `status = 'pending'`. Clearing a category never reverts a reviewed row.
- `updateMemo` ambiguity guard is **not** changed.
- Frontend: CLAUDE.md conventions (settledData/queryFlag, `mutate()` returns a promise with a rejection handler, no writes in owned scopes, `ApiErrorAlert`, one component per file, `data-testid` locators).
- Tab URL param: `tab=pending`; absent or any other value = Recent.
- Copy: tab labels `Recent`, `Pending`; badge `Needs review`; Pending card title `Pending review`; empty state `Nothing waiting for review.`; disabled reason `No transaction number — can't be approved`.
- Before each push: resourceQuerier `cd src/handlers && bun run format && bun run type-check && bun run unit && bun run test:integration:resourceQuerier`; this repo `bun run prepush && bun run test && bun run test:e2e` (see memory: run all checks, hooks on).

## Review Focus

1. A pending row whose resolved transaction number lives only in `transaction_data` jsonb (column NULL) — must still match its twin (A1 test `matches on jsonb transaction number`).
2. `transactions.date` with a non-midnight time and `amount_debit` stored as a double like `42.499999` vs pending `42.50` — must match (A1 tests `matches across timestamp/date` and `matches at cents`).
3. Two pending rows (one `pending`, one `reviewed`) for the same transaction — list must return one row with `review_status='pending'` (A1 test `no duplicate rows`).
4. A split category PATCH (array body) — must mark the twin reviewed with a non-empty `assigned_category` ≤ 100 chars (A2 test `split marks twin reviewed`).
5. Switching tabs with a memo filter active — Pending ignores it, and returning to Recent restores it from the URL (B4 test `filters survive a round trip through Pending`).

---

# Part A — resourceQuerier (PR 1)

Work in a worktree off `origin/main` (the main checkout has unrelated uncommitted changes): `git -C ~/src/resourceQuerier worktree add ../resourceQuerier-pending-review -b feat/pending-review-sync origin/main`. All paths below are relative to that worktree; handler code is under `src/handlers/resourceQuerier/`.

### Task A1: Shared twin predicate and `review_status` on list rows

**Files:**

- Create: `src/handlers/resourceQuerier/resources/helpers/pendingTwin.ts`
- Modify: `src/handlers/resourceQuerier/resources/helpers/assembleTransactionsQuery.ts` (row select, ~line 193)
- Modify: `src/handlers/resourceQuerier/types/index.ts` (Transaction row type gains `review_status`)
- Test: `src/handlers/resourceQuerier/tests/resources/transactions/pendingReviewSync.integration.test.ts` (new), `src/handlers/resourceQuerier/tests/helpers/assembleTransactionsQuery.test.ts`

**Interfaces:**

- Produces: `pendingTwinMatch(t: string, p: string): string` — SQL boolean fragment over aliases `t` (transactions) and `p` (pending_transactions) implementing the Global Constraints match, including `p.user_id = t.user_id`. No placeholders.
- Produces: `PENDING_RESOLVED_TXN_NUMBER(p: string): string` — the COALESCE expression above.
- Produces: `REVIEW_STATUS_SELECT: string` — `CASE WHEN EXISTS(… status='pending') THEN 'pending' WHEN EXISTS(…) THEN 'reviewed' END AS review_status`, built from `pendingTwinMatch('t','p')`.
- Produces: `markTwinsReviewedSql(t: string): string` — `UPDATE pending_transactions p SET status='reviewed', assigned_category=$CAT, reviewed_at=now() FROM transactions t WHERE p.status='pending' AND <pendingTwinMatch> AND <caller's t filter>` builder; callers supply the `t` filter and parameters. (Exact parameterisation is the builder's call; A2/A3/A4 use it.)

- [ ] **Step 1: Write failing integration tests** in `pendingReviewSync.integration.test.ts`, using the `setup`/`teardown`/`createTestPool` harness and `TEST_USER_ID`/`TEST_USER_ID_B` as in `updatePendingTransaction.integration.test.ts`. Call `getTransactions` (list path, no `status`). Cases, each asserting `review_status` on the returned row:
  - `pending twin → 'pending'`
  - `reviewed twin → 'reviewed'`
  - `no twin → null`
  - `matches on jsonb transaction number` (pending `transaction_number` column NULL, jsonb has it) → `'pending'`
  - `matches across timestamp/date` (transaction `date = '2026-05-01 14:30'`, pending `date = '2026-05-01'`) → `'pending'`
  - `matches at cents` (transaction `amount_debit = 42.499999999`, pending `42.50`) → `'pending'`
  - `other user's pending row is ignored` (twin owned by `TEST_USER_ID_B`) → `null`
  - `no duplicate rows` (one pending + one reviewed twin) → exactly one list row, `'pending'`
- [ ] **Step 2: Run, expect FAIL** — `cd src/handlers && bun run test:integration:resourceQuerier -- pendingReviewSync` → `review_status` undefined.
- [ ] **Step 3: Implement** `pendingTwin.ts` exports and add `, ${REVIEW_STATUS_SELECT}` to the non-pending row select only (`SELECT t.*, m.ambiguous as memo_ambiguous, … FROM …`). Counts, summaries and `isPendingTable` paths unchanged. Add `review_status?: 'pending' | 'reviewed' | null` to the transaction row type.
- [ ] **Step 4: Update the unit snapshot/string assertions** in `assembleTransactionsQuery.test.ts` that pin the row select; add one asserting the pending-table select does **not** contain `review_status`.
- [ ] **Step 5: Run unit + integration, expect PASS.**
- [ ] **Step 6: Commit** `feat(transactions): return review_status from the pending twin`.

### Task A2: `updateTransaction` marks the twin reviewed

**Files:**

- Modify: `src/handlers/resourceQuerier/resources/transactions/updateTransaction.ts` (inside `withTransaction`, after the update query)
- Test: `pendingReviewSync.integration.test.ts`, `tests/resources/transactions/updateTransaction.test.ts`

**Interfaces:**

- Consumes: `markTwinsReviewedSql`, `pendingTwinMatch` from A1.
- Produces: `assignedCategoryLabel(bc: string | SplitBudgetCategory[]): string | null` in `pendingTwin.ts` — string → itself; non-empty array → first split's `budget_category_id`; else `null`. Truncate to 100 chars.

- [ ] **Step 1: Write failing integration tests** (call `updateTransaction` with a pooled client):
  - `string category marks twin reviewed` → pending row `status='reviewed'`, `assigned_category='Groceries'`, `reviewed_at` not null.
  - `split marks twin reviewed` → `assigned_category` equals the first split's id.
  - `clearing category leaves twin pending` (`budget_category: null`) → still `pending`.
  - `PATCH without budget_category leaves twin pending` (e.g. description only).
  - `other user's twin untouched`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**: after a successful update returning a row, if the PATCH body carried a non-null category (`assignedCategoryLabel` not null), run the mark-reviewed update filtered to `t.id = <updated id> AND t.user_id = <userId>`. Same `conn`, same DB transaction. Response body unchanged.
- [ ] **Step 4: Update the mocked unit test** in `updateTransaction.test.ts` for the extra query call (assert it runs only when a category is set).
- [ ] **Step 5: Run unit + integration, expect PASS.**
- [ ] **Step 6: Commit** `feat(transactions): mark pending twin reviewed on category update`.

### Task A3: `updateMemo` cascade marks twins reviewed

**Files:**

- Modify: `src/handlers/resourceQuerier/resources/transactions/updateMemo.ts` (inside the propagate branch, after the cascade `UPDATE transactions`)
- Test: `pendingReviewSync.integration.test.ts`, `tests/resources/transactions/updateMemo.test.ts`

**Interfaces:** Consumes `markTwinsReviewedSql` (A1). Filter: `t.memo_id = $memoId AND t.user_id = $userId`, category = the memo's new `budget_category`.

- [ ] **Step 1: Write failing integration tests:** `non-ambiguous memo cascade marks twins reviewed`; `ambiguous memo does not cascade or mark twins` (guard unchanged); `null memo category cascade leaves twins pending`.
- [ ] **Step 2: Run, expect FAIL** (first case).
- [ ] **Step 3: Implement** only inside the existing `if ('budgetCategory' in memo && !wasAmbiguous && !isNowAmbiguous)` branch, and only when the new category is non-null. Log the row count like the cascade does.
- [ ] **Step 4: Update the mocked unit test** for the extra query in the propagate branch.
- [ ] **Step 5: Run unit + integration, expect PASS.**
- [ ] **Step 6: Commit** `feat(memos): mark pending twins reviewed on memo category cascade`.

### Task A4: One-off repair script

**Files:**

- Create: `db/repairs/2026-12-09_pending_review_resync.sql`
- Test: `pendingReviewSync.integration.test.ts` (reads and executes the file)

Follow `db/repairs/479_oct_2025_approval_cleanup.sql` for header style. Script: header comment (why, when to run: after PR deploys, by hand against prod), a dry-run `SELECT count(*)` block, then `BEGIN; UPDATE pending_transactions p SET status='reviewed', assigned_category=left(t.budget_category,100), reviewed_at=now() FROM transactions t WHERE p.status='pending' AND <twin match, written out verbatim> AND t.budget_category IS NOT NULL AND btrim(t.budget_category) <> ''; COMMIT;`. Idempotent (second run updates 0).

- [ ] **Step 1: Write failing test** `repair marks drifted twins and is idempotent`: seed one drifted pair (twin categorised, pending `pending`), one genuinely pending pair (twin uncategorised), one cross-user lookalike; execute the file's statements; assert only the drifted row flipped; run again → 0 rows changed.
- [ ] **Step 2: Run, expect FAIL** (file missing).
- [ ] **Step 3: Write the SQL file.** Note in the header that split categories are stored as JSON text in `budget_category`, so `left(…,100)` may cut JSON — acceptable for a label column.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Run full backend checks** (Global Constraints), then commit `chore(db): repair script to resync drifted pending rows`, push, open PR 1 (`gh auth switch -u kylemichaelreaves` first). PR body notes: run the repair after deploy, with the dry-run count first.

---

# Part B — budget-visualizer-app (PR 2)

Branch `feat/pending-transactions-tab` off `main`. Commit the spec and this plan as the first commit.

### Task B1: `review_status` type and "Needs review" badge on Recent

**Files:**

- Modify: `src/types/index.ts` (`Transaction`, `PendingTransaction`)
- Create: `src/components/transactions/table/NeedsReviewBadge.tsx`
- Modify: `src/components/transactions/table/TransactionsTableRowPrimaryColumn.tsx`
- Test: `tests/unit/TransactionsTableRowPrimaryColumn.test.tsx` (new or extend existing)

**Interfaces:**

- Produces: `Transaction.review_status?: 'pending' | 'reviewed' | null` (read-only doc comment); `PendingTransaction.transaction_number?: string | null`.
- Produces: `NeedsReviewBadge(props: { id: number | undefined }): JSX.Element` — `Badge` in caution colour, text `Needs review`, `data-testid="needs-review-<id>"`.
- Produces: `TransactionsTableRowPrimaryColumn` gains optional `href?: string` (default `/budget-visualizer/transactions/${id}/edit`).

- [ ] **Step 1: Failing tests:** badge renders for `review_status: 'pending'`; absent for `'reviewed'`, `null`, and missing; description link uses `href` when given.
- [ ] **Step 2: Run** `bun run test -- TransactionsTableRowPrimaryColumn` → FAIL.
- [ ] **Step 3: Implement**; badge sits on the memo line after the ambiguity icon.
- [ ] **Step 4: Run → PASS.** Commit `feat(transactions): needs-review badge on recent rows`.

### Task B2: Pending data always `pending`, unfiltered

**Files:**

- Modify: `src/api/hooks/transactions/usePendingTransactions.ts`, `src/api/hooks/transactions/useTransactionsCount.ts`, `src/api/queryKeys.ts` (`pendingTransactions.list(limit)`), `src/stores/transactionsStore.ts` (remove `selectedStatus`, `setSelectedStatus`)
- Test: `tests/unit/transactionQueryHooks.test.ts`, `tests/unit/transactionsStore.test.ts`

**Interfaces:**

- Produces: `usePendingTransactions()` — infinite query keyed `queryKeys.pendingTransactions.list(limit)`, always sends `{ limit, offset, status: 'pending' }`, no memo params.
- Produces: `useTransactionsCount(status)` — when `status` is set, sends only `{ status }` and its key ignores memo/timeframe/category.

- [ ] **Step 1: Failing tests:** pending fetch params equal `{ limit, offset: 0, status: 'pending' }` with a memo selected in the store; pending count params equal `{ status: 'pending' }` with a memo selected.
- [ ] **Step 2: Run → FAIL. Step 3: Implement**, delete `selectedStatus` and its tests. **Step 4: Run → PASS** (typecheck catches remaining `selectedStatus` users; the old pending table is deleted in B5, so leave it compiling by inlining `'pending'` there for now).
- [ ] **Step 5: Commit** `refactor(pending): pending list is always unfiltered status=pending`.

### Task B3: Pending list rows and approval

**Files:**

- Create: `src/components/transactions/pending/toPendingListRow.ts`
- Create: `src/components/transactions/pending/createPendingCategoryApproval.ts`
- Create: `src/components/transactions/pending/usePendingTransactionsList.ts` (replaces `usePendingTransactionsTable.ts`; paging logic carried over)
- Modify: `src/components/transactions/table/TransactionsTableListCard.tsx`, `TransactionsTableRow.tsx`, `TransactionsTableRowCategoryColumn.tsx` (optional props threaded through)
- Test: `tests/unit/toPendingListRow.test.ts`, `tests/unit/createPendingCategoryApproval.test.ts`, `tests/unit/usePendingTransactionsList.test.ts` (port of `usePendingTransactionsTable.test.ts`)

**Interfaces:**

- Consumes: `parseRow` (`pendingTransactionsTableUtils.ts`, keep), `mutatePendingTransaction()`.
- Produces: `isApprovable(row: PendingTransaction): boolean` — true iff `row.transaction_number` or the parsed jsonb `transaction_number` is non-blank after trim (mirrors backend `resolveTransactionNumber`).
- Produces: `toPendingListRow(row: PendingTransaction): Transaction` — `parseRow(row)` (its `id` is the pending id).
- Produces: `createPendingCategoryApproval()` → same shape as `createTransactionsTableCategoryAssignment()` (`categoryDialogOpen`, `setCategoryDialogOpen`, `categoryDialogTarget`, `mutatingTransactionId`, `categoryAssignError`, `setCategoryAssignError`, `openCategoryDialog`, `handleCategorySelect`); `handleCategorySelect` calls `mutate({ pendingTransactionId: target.id, budgetCategory })` with a rejection handler that sets `categoryAssignError` via `extractApiErrorMessage` and reopens the dialog. No extra invalidation (hook-level `onSuccess` does it).
- Produces: `usePendingTransactionsList()` → `{ query, isLoadingCondition, paginatedData: Accessor<readonly Transaction[]>, rawById: (id) => PendingTransaction | undefined }`.
- Produces (list-card props, all optional, threaded to row/column): `rowHref?: (row: Transaction) => string`, `assignDisabledReason?: (row: Transaction) => string | undefined`, `emptyMessage?: string`, `listTestId?: string` (default `transactions-table`). When `assignDisabledReason` returns a string, `AssignBudgetCategoryButton` is `disabled` and the reason renders as muted text beside it, linked to the button with `aria-describedby`.

- [ ] **Step 1: Failing tests:** `isApprovable` true for column number, true for jsonb-only number, false for both blank/missing; approval calls mutate with the pending id and category; rejected mutate sets error text from the server `message` and reopens the dialog; ported paging tests pass against the new hook.
- [ ] **Step 2: Run → FAIL. Step 3: Implement. Step 4: Run → PASS.**
- [ ] **Step 5: Commit** `feat(pending): pending rows map onto the shared transaction row`.

### Task B4: Recent / Pending tabs on the Transactions page

**Files:**

- Create: `src/components/transactions/table/useTransactionsTab.ts`
- Create: `src/components/transactions/pending/PendingTransactionsTab.tsx`
- Modify: `src/components/transactions/table/TransactionsTable.tsx`
- Test: `tests/unit/useTransactionsTab.test.ts`, `tests/unit/PendingTransactionsTab.test.tsx`

**Interfaces:**

- Produces: `useTransactionsTab(): { tab: Accessor<'recent' | 'pending'>; setTab: (t: 'recent' | 'pending') => void }` — reads `tab` from `useLocation().search`; `setTab` `navigate`s with `replace: true`, setting `tab=pending` or deleting `tab`, preserving every other param.
- Produces: `PendingTransactionsTab(): JSX.Element` — `ApiErrorAlert` (query error and approval error), `TransactionsTableListCard` with `cardTitle="Pending review"`, `rowHref = r => /budget-visualizer/transactions/pending/${r.id}/edit`, `assignDisabledReason` from `isApprovable`, `emptyMessage="Nothing waiting for review."`, `listTestId="pending-transactions-list"`, no `openSplitDrawer`; `TransactionsTablePagination status="pending"`; its own `CategoryTreeSelectDialog`.
- `TransactionsTable` layout: everything above `TransactionsTableSelects` unchanged; then `Tabs` (`@components/ui/tabs`, `value={tab()}`, `onChange={setTab}`) with triggers `Recent` (`data-testid="transactions-tab-recent"`) and `Pending` (`data-testid="transactions-tab-pending"`). `TransactionsTableSelects` stays **mounted** (its URL sync must keep running) but is wrapped in an element with `hidden` when `tab() === 'pending'`. Recent content = existing list card + pagination + dialogs; Pending content = `<PendingTransactionsTab />`.

- [ ] **Step 1: Failing tests** (wrap in `MemoryRouterShell`): `tab()` is `'pending'` only for `?tab=pending`; `setTab('pending')` on `?memoId=3` yields `?memoId=3&tab=pending`; `setTab('recent')` removes `tab` and keeps `memoId`; `filters survive a round trip through Pending` (selects hidden but in DOM on Pending, memo still selected after returning); Pending tab renders rows with assign buttons and links to `/transactions/pending/:id/edit`; un-approvable row's assign button is disabled with the reason text.
- [ ] **Step 2: Run → FAIL. Step 3: Implement. Step 4: Run → PASS.**
- [ ] **Step 5: Commit** `feat(transactions): recent and pending tabs`.

### Task B5: Routing, nav, cleanup, E2E

**Files:**

- Modify: `src/App.tsx` (`/transactions/pending` → component rendering `<Redirect href="/budget-visualizer/transactions?tab=pending" />`; keep `/transactions/pending/:pendingTransactionId/edit`)
- Modify: `src/components/layout/BudgetVisualizer.tsx` (remove the Pending menu item)
- Delete: `PendingTransactionsTable.tsx`, `PendingTransactionsTableCells.tsx`, `usePendingTransactionsTable.ts`, `tests/unit/usePendingTransactionsTable.test.ts`; trim `pendingTransactionsTableUtils.ts` to `parseRow` (drop `transactionColumns`, `getCell`, `formatCell` if unused)
- Modify: `tests/e2e/pages/PendingTransactionsPage.ts` (rewrite for the tab: `goto()` → `/budget-visualizer/transactions?tab=pending`, locators `pendingTab`, `recentTab`, `list` = `pending-transactions-list`, `errorAlert`), `tests/e2e/pending-transactions.spec.ts`, `tests/e2e/navbar.spec.ts`, `tests/e2e/fixtures/install-api-mocks.ts` (pending mock returns two rows, one without a transaction number; approve endpoint mock)
- Modify: `tests/e2e/fixtures/apiContracts.ts` if it pins the pending/transaction shapes (`review_status`, `transaction_number`)

- [ ] **Step 1: Failing E2E:** `old pending URL redirects to the Pending tab`; `side nav has no Pending link`; `assigning a category on Pending removes the row` (mock approve, refetch returns one fewer row); `row without transaction number has a disabled assign button`; `Recent shows Needs review for a pending twin` (mock list row with `review_status: 'pending'`).
- [ ] **Step 2: Run** `bun run test:e2e -- pending-transactions navbar` → FAIL. **Step 3: Implement. Step 4: Run → PASS.**
- [ ] **Step 5: Full checks** (Global Constraints) incl. Storybook build if any touched component has stories; **commit** `feat(nav): drop the Pending page in favour of the tab`; push; open PR 2 noting it is safe to merge before PR 1 (badge appears once the backend ships).
