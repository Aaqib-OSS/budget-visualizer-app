import { For, Show } from 'solid-js'
import type { FinancialAccount, Liability } from '@types'
import { formatUsd } from '@utils/formatUsd'

function balanceLabel(balance: number | null, isDebt: boolean): string {
  if (balance === null) return '—'
  if (!isDebt) return formatUsd(balance)
  return balance < 0 ? `${formatUsd(Math.abs(balance))} credit` : formatUsd(balance)
}

/** One column of the net worth page: a titled list of accounts with balance and, where known, APR. */
export default function AccountList(props: {
  title: string
  accounts: FinancialAccount[]
  liabilitiesByAccountId: ReadonlyMap<number, Liability>
  testId: string
  /** Debts show what is owed unsigned; a negative debt balance (overpayment) is shown as a credit. */
  isDebt?: boolean
}) {
  return (
    <section class="flex flex-col gap-2" aria-label={props.title} data-testid={props.testId}>
      <h3 class="text-foreground m-0 text-lg font-semibold">{props.title}</h3>
      <Show when={props.accounts.length > 0} fallback={<p class="text-muted-foreground m-0 text-sm">None</p>}>
        <ul class="m-0 flex list-none flex-col divide-y rounded-lg border bg-card p-0">
          <For each={props.accounts}>
            {(a) => {
              const rate = () => props.liabilitiesByAccountId.get(a.id)?.interestRatePercentage ?? null
              return (
                <li
                  class="flex items-baseline justify-between gap-4 px-4 py-3"
                  data-testid={`net-worth-account-${a.id}`}
                >
                  <div class="min-w-0">
                    <p class="text-foreground m-0 truncate text-sm font-medium">{a.name}</p>
                    <p class="text-muted-foreground m-0 text-xs">
                      {a.institutionName}
                      <Show when={a.mask}>{(mask) => <> ····{mask()}</>}</Show>
                      <Show when={rate() !== null}> · {rate()}%</Show>
                    </p>
                  </div>
                  <span class="text-foreground text-sm font-semibold tabular-nums">
                    {balanceLabel(a.latestBalance, props.isDebt === true)}
                  </span>
                </li>
              )
            }}
          </For>
        </ul>
      </Show>
    </section>
  )
}
