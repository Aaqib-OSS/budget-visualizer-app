import type { QueryClient } from '@tanstack/solid-query'
import { queryKeys } from '@api/queryKeys'

/** After linking or removing a Plaid Item: its accounts, balances and net worth all change. Callers `void` it. */
export async function invalidateAfterPlaidChange(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.plaidItems }),
    queryClient.invalidateQueries({ queryKey: queryKeys.financialAccounts }),
    queryClient.invalidateQueries({ queryKey: queryKeys.liabilities }),
    queryClient.invalidateQueries({ queryKey: queryKeys.netWorth.all }),
  ])
}
