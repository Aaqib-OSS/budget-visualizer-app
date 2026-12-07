import { httpClient } from '@api/httpClient'
import type { BalancePoint } from '@components/netWorth/helpers/parseAidvantageHistory'
import type { Liability } from '@types'

/** A manual account (an imported loan Plaid cannot reach), as `POST /manual-accounts` returns it. */
export type ManualAccount = { id: number; name: string; institutionName: string }

export type ManualLoanDetails = {
  interestRatePercentage: number | null
  expectedPayoffDate: string | null
  originationPrincipalAmount: number | null
}

const accountPath = (accountId: number) => `/manual-accounts/${accountId}`

export async function createManualAccount(b: {
  institutionName: string
  name: string
}): Promise<ManualAccount> {
  const res = await httpClient.post<ManualAccount>('/manual-accounts', b)
  return res.data
}

/** Same-date points overwrite what is stored, so re-uploading a newer history file is safe. */
export async function putManualBalances(b: {
  accountId: number
  points: BalancePoint[]
}): Promise<{ upserted: number }> {
  const res = await httpClient.put<{ upserted: number }>(`${accountPath(b.accountId)}/balances`, {
    points: b.points,
  })
  return res.data
}

export async function putManualDetails({
  accountId,
  ...details
}: { accountId: number } & ManualLoanDetails): Promise<Liability> {
  const res = await httpClient.put<Liability>(`${accountPath(accountId)}/details`, details)
  return res.data
}

export async function deleteManualAccount(accountId: number): Promise<void> {
  await httpClient.delete(accountPath(accountId))
}
