# Manual student loans in Net worth (Aidvantage CSV import)

Status: draft (builder-checked), awaiting approval · 2026-12-06 · spans `budget-visualizer-app` and `resourceQuerier`

## Why

Net worth is built entirely on Plaid, and Plaid can't reach Aidvantage. Plaid has deprecated
it for every client (institution `ins_132249`: logins DOWN, "Institution Deprecation" through 2030) because federal servicers block automated access under the STOP Act. So the owner's two
federal student loans, about $21.9k, are missing from the Net worth total, the account list
and the loans view.

Aidvantage does let the borrower download a payment history CSV for each loan, and each row
carries the loan's unpaid principal after that transaction. That gives an exact balance
history back to the 2014 consolidation. The goal is to get those loans into Net worth from
those files.

## Goals

- Two loans, **1-01 DL Consolidated - Subsidized** and **1-02 DL Consolidated -
  Unsubsidized**, each a separate account in Net worth, under the institution "Aidvantage".
- Each loan's full balance history comes from its own CSV and is stored in full.
- The Net worth total is never "debts only". The series starts at the earliest snapshot of a
  Plaid account (decided by the owner, see Chart start below).
- A small form for each loan's details: interest rate, estimated payoff date, original
  principal. These show in the Debts column (see UI).
- Re-uploading a CSV adds new dates and overwrites dates already stored, so a corrected file
  repairs past points. A file uploaded to the wrong loan is undone with Delete. _(My call.)_

## Non-goals

- Parsing Aidvantage's Loan Details PDFs. Considered and rejected: it needs a PDF library, and
  it breaks whenever that web page's layout changes, all for values that rarely change.
- Reading studentaid.gov's MyStudentData file.
- Accrued interest. The CSV gives principal only, so balances are unpaid principal. Accrued
  interest is about $20–$70 at any time.
- Other manual account kinds (an auto loan, cash and so on). The model must not rule them
  out, but no UI for them now.
- Renaming the `plaid_*` tables.
- Payments as budget transactions. Those already arrive through the bank's own data.

## Anti-goals (a failure even if it "works")

- **A guessed balance on the chart.** An earlier attempt to split the combined history
  between the loans missed the known balances by about $300 each. Every stored point must
  come from the file's balance column.
- **Manual loans showing up as Plaid connections.** Manual accounts must never appear in
  "Linked banks", get offered Reconnect or Remove-from-Plaid, or be touched by the Plaid
  fetcher or loader.
- **The real files committed.** They are personal financial records. Test fixtures use the
  same shape with made-up numbers.

## The source files (verified against the owner's downloads)

- One file per loan, downloaded from Aidvantage's account history. The loan's name is **not
  in the file**: Aidvantage names the download generically (`AccountHistory.csv`), and the
  owner renamed theirs. So the upload is always aimed at a chosen loan.
- The first line starts with a stray `<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.0
Transitional//EN">`, with the header glued directly after it:
  `Date,Description,Principal,Interest,Fees,Total,UnpaidPrincipalBalanceValue,`
- Every row ends with a trailing comma. Dates are `MM/DD/YYYY`. Amounts look like
  `-$96.30`, or quoted with thousands separators, `"$15,077.05"`.
- Rows run newest first. `UnpaidPrincipalBalanceValue` is the balance **after** that row
  (e.g. `15,173.35 − 96.30 = 15,077.05`).
- One day can hold several rows (payment, reversal, re-post). That day's closing balance is
  the balance on the day's **first row in file order**. This was checked against the
  same-day reversals of 2014 and 2018.
- Descriptions seen: `PAYMENT`, `DISBURSEMENT`, `REFUND`, `CAPITALIZED INTEREST`,
  `REBATE REVERSAL`. The balance column makes them irrelevant: never recompute the balance
  from the amounts.
- Gaps are real. Nothing happened between 03/31/2020 and 09/01/2023 (the COVID payment
  pause), and the balance is unchanged across that gap.
- Cross-checks: the two current balances ($15,077.05 + $6,848.53) add up exactly to the
  combined history's replayed principal ($21,925.58). The Unsubsidized balance after
  04/05/2025 ($7,588.52) matches its Loan Details PDF.

## Approaches considered

1. **One combined "Aidvantage" account.** Full history from the combined CSV, with per-loan
   details listed beside it. Rejected: the owner wants the loans separate.
2. **Combined history, then two loans.** A combined account closes on the day per-loan
   figures begin. This was picked when only the combined CSV existed, and then dropped once
   the per-loan CSVs turned up: they give each loan its own exact history.
3. **Two loans, each with its own CSV history plus a details form (chosen).** Exact
   history, no estimates, nothing new to depend on.
4. Details from parsed PDFs instead of a form. Rejected (see Non-goals).

## Design

### Data (resourceQuerier, new migration `008_manual_accounts.sql`)

Manual accounts reuse the existing Net worth tables, so `/net-worth`, `/financial-accounts`
and `/liabilities` keep working, and the chart, the account list and the loans view need no
new data paths. _(My call: a separate set of tables would mean a UNION in every read.)_

- `plaid_items` gets `source varchar(16) NOT NULL DEFAULT 'plaid'`, constrained to
  `'plaid' | 'manual'`. `plaid_item_id` becomes nullable, with a CHECK that it is non-null
  exactly when `source = 'plaid'`. A manual item is just a grouping row: user, institution
  name ("Aidvantage"), `status = 'ok'`, never synced.
- `plaid_accounts` gets the same `source` column. `plaid_account_id` becomes nullable, with
  a CHECK that it's non-null exactly when `source = 'plaid'`. A composite FK
  `(item_id, source) → plaid_items(id, source)`, backed by a unique constraint on
  `plaid_items(id, source)`, keeps an account's source equal to its item's. A plain CHECK
  can't read the other table. _(My call; a trigger would also work.)_ Manual loans are `type = 'loan'`, `subtype = 'student'`, `iso_currency_code =
'USD'`, so `countsTowardNetWorth` and `LIABILITY_TYPES` already count them as debt.
- `plaid_balance_snapshots`: one row per (account, date) with `current` = that day's closing
  unpaid principal (positive, the Plaid convention for loans). `captured_at` = upload time.
- `plaid_liabilities`: one row per manual loan, written by the details form. `kind =
'student'`, rate, `expected_payoff_date`, `origination_principal_amount`. Because `raw` is
  NOT NULL, write `{"source":"manual"}`.
- The migration needs the matching `db/schema.sql` update and must pass the schema-drift
  check.

### Keeping Plaid code away from manual rows

Verified against the code:

- **Fetcher:** it iterates only the Items stored in SSM (`fetcher/index.ts`), so manual
  items never reach it.
- **Loader (`applyRawFile.ts`):** it looks items up by `plaid_item_id` and closes accounts
  `WHERE item_id = $1`, so manual rows are out of reach. Add a test that proves it.
- **"Linked banks", Reconnect and Remove:** `GET /plaid/items` and the `/plaid/items/{id}`
  routes read SSM, not the database (`linkApi/app.ts`, `shared/itemStore.ts`). Manual items
  have no SSM entry, so they can't appear there and nothing changes.
- **`itemWarnings` on the frontend:** keyed by item. It's harmless because manual items stay
  `status = 'ok'`. Keep them that way.

### Chart start and staleness (resourceQuerier `buildNetWorthSeries` / `getNetWorth`)

- **Chart start (owner's decision):** today the series begins at the earliest snapshot of
  any counted account. Change it to begin at the earliest snapshot of a **Plaid** account
  (`source = 'plaid'`), clipped to `from` as now. Before any Plaid snapshot exists, return
  no points: the page already has an empty state. Manual history before that date stays
  stored. The accounts query in `getNetWorth.ts` therefore selects `source`.
- **Staleness:** today `classifyAccount` marks an account stale on any day whose snapshot
  isn't from that day. Manual accounts are exempt, because their principal really is
  unchanged between rows. Otherwise the whole chart would be shaded "carried forward",
  hiding real Plaid staleness. _(My call.)_

### API (resourceQuerier, same auth as the Net worth reads; user from the authorizer)

- `POST /manual-accounts`, body `{ institutionName, name }`: creates (or reuses, by
  institution name) the user's manual item, then creates a `loan`/`student` account.
  Returns the account.
- `PUT /manual-accounts/{accountId}/balances`, body `{ points: [{ date, balance }] }`:
  upserts snapshots on `(account_id, as_of_date)`. Re-uploading the whole file is harmless.
  It validates ownership, ISO dates, balance ≥ 0 with 2 decimal places, at most 5,000
  points, and no duplicate dates.
- `PUT /manual-accounts/{accountId}/details`, body `{ interestRatePercentage,
expectedPayoffDate, originationPrincipalAmount }`, each nullable: upserts the
  `plaid_liabilities` row.
- `DELETE /manual-accounts/{accountId}`: removes the account's liability row, its snapshots
  and the account, then the manual item once it has no accounts left. This covers a wrong
  upload.
- All routes 404 for any account not owned by the user or not manual. Add them to
  `template.yaml` and the route table, and copy the per-handler `RESPONSE_HEADERS` pattern.
  PUT and DELETE are already allowed by the global CORS settings.

### CSV parsing (budget-visualizer-app, in the browser)

The file is parsed in the browser into `{ date, balance }` points, and only those are sent.
The file never leaves the browser, there's no S3 or presigned URL, and no new CSP host.
_(My call.)_ It's a pure helper in its own `helpers/` file, unit-tested:

- Strip everything before `Date,` on the first line, then parse the CSV properly, handling
  quoted values with commas.
- Require the `Date` and `UnpaidPrincipalBalanceValue` columns. Without them, fail with
  "This doesn't look like an Aidvantage loan history file."
- Keep the first row seen for each date (file order). Convert `MM/DD/YYYY` to `YYYY-MM-DD`
  without going through `Date` objects (this repo's tests run in America/New_York).
- **Fill long gaps faithfully.** `getNetWorth` only carries an account's last snapshot
  forward `CARRY_FORWARD_DAYS` (400), so the 3.5-year payment pause would make the loans
  drop out of the total for part of 2021–2023. That isn't on screen today (the page shows
  the last 365 days), but the stored data should be right for longer ranges later. Fix:
  between two consecutive points more than
  300 days apart, insert a point on the first of each month carrying the earlier balance.
  That's accurate, because the file proves nothing changed. _(My call. The alternative was
  changing the carry-forward rule for everyone.)_
- Show a preview before sending: number of points, date range, first and latest balance.

### UI (budget-visualizer-app, Net worth page)

There's no separate loans view. The loans are rows in the existing **Debts** column
(`AccountList`), which today shows only an interest rate from `/liabilities` (owner's
decision):

```
Net worth                                   [Link account] [Add loan]
...
Debts
  Aidvantage · 1-01 DL Consolidated - Subsidized   $15,077.05   4.000% · payoff Sep 2038   [⋯]
  Aidvantage · 1-02 DL Consolidated - Unsubsidized  $6,848.53   4.750% · payoff Sep 2038   [⋯]
                                     ⋯ menu (manual rows only): Upload history · Edit details · Delete
Linked banks        (Plaid connections only, unchanged)
```

- Manual rows show the rate and the estimated payoff date. Original principal is stored but
  not displayed for now.
- `FinancialAccount` needs a way to tell manual rows apart, so `/financial-accounts` returns
  `source`. Its `itemId` is non-null today. For manual rows it's null, or the field becomes
  nullable: the builder picks, keeping the TypeScript types honest.

- **Add loan**: a dialog asking for institution (default "Aidvantage") and loan name. It
  creates the account, then goes straight on to Upload history.
- **Upload history**: pick the CSV, see the preview, confirm, then send the points.
- **Edit details**: rate (%), estimated payoff date, original principal.
- **Delete**: a confirm dialog naming the loan, saying the history goes with it.
- Writes go through `useMutation` hooks with `mutationKeys` entries. After a write,
  invalidate `financialAccounts`, `liabilities` and net worth (add a helper in
  `queryInvalidation.ts`). Errors render with `ApiErrorAlert`.
- One component per file, following `src/components/netWorth/`.

## Constraints

- SolidJS 2 and solid-query 6 rules from `CLAUDE.md` (`settledData`, `mutate().then(ok,
err)`, no writes in owned scopes).
- Money is formatted with `formatUsd*`. IDs are parsed with `parsePositiveIntId`.
- The page always requests the last 365 days (backend cap 1,830). Older loan history is
  stored but not viewable, and the chart start rule hides it until Plaid assets have history
  too. That's acceptable for now.
- Pre-push checks in both repos. The backend's schema-drift gate must pass with the
  migration.

## Left to the builder

- Exact component and file names, dialog layout, and copy beyond what's above.
- Whether "reuse the manual item by institution name" is case-insensitive.
- Storybook stories for the new dialogs (MSW handlers alongside the existing Net worth
  ones).
- Order of work: backend migration and routes first, then the frontend.
