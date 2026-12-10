# Pending transactions as a tab, with review status kept in sync

Date: 2026-12-09
Repos: `resourceQuerier` (backend, first PR), `budget-visualizer-app` (this repo, second PR)

## Intent

The standalone Pending page (`/budget-visualizer/transactions/pending`) is hard to read: a
9-column bordered HTML table showing raw `transaction_data` JSON, created/reviewed
timestamps, and a right-click-to-edit dialog. It also lacks the category picker the main
transactions list has. The user wants:

1. Pending to live as a tab on the Transactions page — two tabs, **Recent** and **Pending** —
   styled exactly like the main list, with the same category assignment control.
2. The **Pending** side-nav entry removed.
3. On **Recent**, a way to see whether a transaction still needs review.
4. The two lists kept in sync: categorising a transaction from either place clears it from
   Pending.

## Background: how pending works today

- Ingestion writes the transaction into `transactions` first, then, when its memo is
  ambiguous, also writes a copy into `pending_transactions` (status `pending`). So an
  ambiguous transaction appears **both** in Recent (uncategorised) and in Pending.
- Approving a pending row (`PATCH` → `updatePendingTransaction.ts`) upserts the category onto
  the existing transaction via `unique_transaction_business_key`
  (`transaction_number, date, memo, amount_debit`; does not include `user_id`, hence the
  ownership guard), then sets the pending row `status = 'reviewed'`, `assigned_category`,
  `reviewed_at`. Approval refuses rows with no transaction number (422).
- Nothing in `transactions` links back to its pending twin. Categorising from Recent
  (`updateTransaction.ts`) or via a memo's category cascade (`updateMemo.ts`,
  `UPDATE transactions SET budget_category … WHERE memo_id = …`) leaves the pending row
  `pending` — that is the drift this design fixes.

## Goals

- Transactions page has a Recent / Pending tab switch around the list card.
- Pending rows render with `TransactionsTableListCard` / `TransactionsTableRow` — same layout,
  pills, colours, assign button, skeleton, empty state, pagination.
- Picking a category on a Pending row approves it (existing approve mutation); the row leaves
  Pending and its twin in Recent shows the category.
- Recent rows whose pending twin is still `pending` show a "Needs review" marker.
- Any backend write of a transaction's category (single-row update incl. split, memo cascade)
  marks a matching pending row reviewed in the same DB transaction.

## Non-goals

- No change to how ingestion decides what goes to Pending.
- No split support on Pending rows (approval takes a single category; already disabled for
  pending in the edit form).
- No "Reviewed" list view. A reviewed row is a normal transaction under Recent.
- No schema migration: review status is derived at read time from `pending_transactions.status`.
  (A one-off data repair is in scope — see below.)
- Categorising an _ambiguous_ memo does not clear its pending rows (each transaction needs its
  own category). The memo-cascade sync is a safety net for non-ambiguous memos only.

## Anti-goals (would be a failure even if it works)

- The two lists disagreeing about whether something needs review after any category write.
- Pending rows looking or behaving differently from Recent rows beyond the necessary
  differences listed below.
- Marking someone else's pending row reviewed (every new query must be scoped by `user_id`).

## Approaches considered

1. **Backend keeps both in sync on every category write (chosen).** List query returns each
   transaction's review status via its pending twin; `updateTransaction` and `updateMemo`
   mark matching pending rows reviewed inside their existing `withTransaction`. Robust
   regardless of which UI path wrote the category; most work lands in resourceQuerier.
2. Frontend routes the write: list returns the twin's pending id, and a Recent assign on a
   flagged row calls the approve endpoint. Less backend work, but every write path (row
   picker, split drawer, edit page, memo edit) needs the same branch; any miss drifts.
3. Persist a review flag on `transactions` (column + migration + backfill). Cleanest read,
   but a second copy of the same fact that still needs approach 1's sync writes.

User picked 1, including the memo-cascade case.

## Design

### Backend (resourceQuerier) — ships first

**Matching a transaction to its pending twin.** Same identity approval already uses:
same `user_id`, equal non-null `transaction_number`, same calendar `date`
(`transactions.date` is a timestamp, `pending_transactions.date` is a `date` — compare
`t.date::date = p.date`), same `memo`, same `amount_debit` (double vs `numeric(10,2)` —
compare at cents, e.g. `round(t.amount_debit::numeric, 2) = p.amount_debit`, with
`IS NOT DISTINCT FROM` for NULLs). Put the predicate in one shared SQL fragment used by both
the read and the writes so they cannot disagree.

**Read: `review_status` on transaction list rows.** The row select in
`assembleTransactionsQuery.ts` (`SELECT t.*, m.ambiguous as memo_ambiguous …`) gains
`review_status`: `'pending'` if any matching pending row is `pending`, else `'reviewed'` if a
matching row exists, else `NULL`. Use `LEFT JOIN LATERAL (… LIMIT 1)` or an `EXISTS`-based
`CASE` so a duplicate pending row can't multiply list rows. Only the transaction list row
select changes; counts, summaries and the `status=` pending path are untouched. Also return it
from `getTransactionById` if cheap (builder's call).

**Write: mark twins reviewed.**

- `updateTransaction.ts`: when the PATCH sets `budget_category` to a non-null value (string
  or split array), within the same `withTransaction`, `UPDATE pending_transactions SET
status='reviewed', assigned_category=<category or first split / builder's choice>,
reviewed_at=now() WHERE user_id=$user AND status='pending' AND <match on the updated row>`.
- `updateMemo.ts`: after the cascade `UPDATE transactions … WHERE memo_id=…`, mark pending
  twins of the affected transactions reviewed in the same DB transaction (e.g. join through
  `transactions` on `memo_id` + `user_id` with the shared match predicate).
- Clearing a category (`budget_category = null`) does **not** revert a reviewed row to
  pending. (My call: a cleared category is a deliberate edit, not "needs review".)
- Approval (`updatePendingTransaction.ts`) already updates both sides; unchanged.
- Note: `updateMemo.ts` only cascades when the memo neither was nor is `ambiguous`, and
  pending rows exist because their memo was ambiguous at ingest, so this write rarely fires.
  User chose to build it as a safety net and **not** change the ambiguity guard.

**One-off repair (decided).** Many pending rows are already out of step: their twin got a
category through a Recent edit, a memo cascade, or the 2026-12-09 memo-format backfill
(377 transactions recategorised through memos, pending rows untouched). Add a hand-run
script under `db/repairs/` (precedent: `479_oct_2025_approval_cleanup.sql`) that marks
`pending` rows `reviewed` (with `assigned_category` from the twin and `reviewed_at = now()`)
where the shared match predicate finds a same-user twin with a non-null, non-empty
`budget_category`. Idempotent, wrapped in a transaction, with a dry-run `SELECT count(*)`
first. Run it after the backend deploys; the user runs it against prod.

**Tests.** Integration tests against the schema fixture: list returns `pending` / `reviewed`
/ `NULL`; date-timestamp and amount-precision matching; another user's pending row is never
matched or updated; PATCH with category marks the twin; PATCH clearing category leaves it;
memo cascade marks twins; no duplicate list rows with two matching pending rows.

### Frontend (this repo) — ships second, safe before backend

**Types.** `Transaction` gains optional, read-only `review_status?: 'pending' | 'reviewed' | null`.
Absent (old backend) behaves as `null` — no marker shown.

**Tabs.** On `TransactionsTable`, a Recent / Pending tab switch sits directly above the list
card (below `TransactionsTableSelects`). The period header, stats cards, summaries and charts
above it are unchanged and continue to describe posted transactions. The tab is a URL query
param `tab=pending` (absent = Recent), synced the same way the other filters are, so reload
and links work. Use the Kobalte tabs primitive wrapped in `components/ui/` if one exists,
else a small accessible tablist with buttons (`role="tab"`, `aria-selected`). Tab labels may
carry the pending count if a count is already available cheaply (builder's call; not required).

**Filters on the Pending tab (my call, user did not object).** `TransactionsTableSelects`
(memo, period, category filters) is hidden while Pending is active; Pending always lists every
row waiting for review. Reason: `getPendingTransactions.ts` ignores those filters, while the
pager's count (`/transactions?count&status=pending`) applies the memo filter as `ILIKE`, so
today rows and count can disagree. `usePendingTransactions` and the pending count stop sending
memo params. Filter params stay in the URL untouched, so switching back to Recent restores them.

**Pending tab content.** A `PendingTransactionsListCard` (or the existing
`TransactionsTableListCard` with a pending data source) renders pending rows through
`TransactionsTableRow`:

- Rows are converted with the existing `parseRow` (`pendingTransactionsTableUtils.ts`), which
  maps to the `Transaction` shape. Keep the pending row id for the mutation.
- Category assign opens the same `CategoryTreeSelectDialog`; on select it calls
  `mutatePendingTransaction` (`{ pendingTransactionId, budgetCategory }`). Its hook-level
  `onSuccess` already invalidates both lists. Row saving skeleton and error alert behave like
  the Recent tab's category assignment (use `mutationKeys` / `useMutationState` per repo
  conventions; render errors with `ApiErrorAlert`).
- No split button (pass no `openSplitDrawer`).
- Rows that can't be approved (my call): approval returns 422 for a row with no transaction
  number. Detect that client-side (`parsePendingTransactionData` / `row.transaction_number`
  absent) and render the assign button disabled with a short reason ("No transaction number —
  can't be approved"). Any other approval error (e.g. 409 twin owned by another user) shows
  in the tab's `ApiErrorAlert`.
- The description link must point at `/budget-visualizer/transactions/pending/:id/edit`,
  not `/transactions/:id/edit` (the ids are from different tables). The primary column needs
  a way to take the href.
- Category pill click-to-filter is irrelevant here (pending rows have no category) — fine if
  it is simply never shown.
- Pagination uses `TransactionsTablePagination status="pending"`, as the old page did.
- Status is always `pending`; the Pending/Reviewed toggle and `selectedStatus` usage go away
  (remove `selectedStatus` from the store if nothing else uses it).
- Card title "Pending review" (or similar); empty state "Nothing waiting for review."

**Recent tab: needs-review marker.** In `TransactionsTableRowPrimaryColumn`, when
`row.review_status === 'pending'`, show a small "Needs review" badge next to the memo line
(caution colour, `data-testid="needs-review-<id>"`). `reviewed` and `null` show nothing.
(My call: the list is a grid of cards, not a column table, so a badge is the equivalent of a
column; a "reviewed" tick on every reviewed row would be noise.)

**Sync on the frontend.** Category writes from Recent already call
`invalidateAfterTransactionUpdate`, and memo writes `invalidateAfterMemoMutation`; both
include `pendingTransactions.all`, so the Pending tab refetches. Verify the pending detail key
is not left stale where it matters.

**Routing and nav.**

- Remove `{ path: '/budget-visualizer/transactions/pending', title: 'Pending' }` from
  `BudgetVisualizer.tsx` `menuSections`.
- `/transactions/pending` route becomes a `Redirect` to `/budget-visualizer/transactions?tab=pending`.
- `/transactions/pending/:pendingTransactionId/edit` (TransactionEditPage) stays.
- Delete the old table component, cells, and `usePendingTransactionsTable` once nothing uses
  them; keep `parseRow`.

**Tests.**

- Unit: tab param ↔ state; pending rows render via the shared row; assign calls the pending
  mutation with the pending id; needs-review badge shows only for `review_status==='pending'`;
  pending description link href.
- E2E: update `tests/e2e/pages/PendingTransactionsPage.ts` POM (or fold into the
  transactions POM) for the tab; nav no longer has Pending; old URL redirects; assigning a
  category on Pending removes the row. Register any new POM in both fixtures.
- Storybook stories for the pending tab if the list card has stories.

## Constraints

- SolidJS 2 / solid-query 6 conventions in `CLAUDE.md` (settledData, queryFlag, `mutate()`
  promises, no writes in owned scopes, single-file components).
- `main` is protected; both PRs go through the four required CI checks.
- resourceQuerier's checkout is on another branch with uncommitted changes — do that work in a
  worktree off its `main`.
- Frontend must not depend on the backend shipping first: `review_status` is optional.

## Left to the builder

- Exact SQL shape (LATERAL vs EXISTS), and whether to add an index on
  `pending_transactions (user_id, transaction_number)` after checking the plan.
- `assigned_category` value written for a split category when marking reviewed
  (column is `varchar(100)`; a stable label such as the first split's category is fine).
- Tab component choice and visual details within existing styles.
- Whether pending count appears on the tab label.
