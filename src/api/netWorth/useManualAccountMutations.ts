import { useMutation, useQueryClient } from '@tanstack/solid-query'
import { mutationKeys } from '@api/queryKeys'
import { invalidateAfterManualAccountChange } from '@api/queryInvalidation'
import {
  createManualAccount,
  deleteManualAccount,
  putManualBalances,
  putManualDetails,
} from '@api/netWorth/manualAccountsApi'

export function useCreateManualAccount() {
  const queryClient = useQueryClient()
  return useMutation(() => ({
    mutationKey: mutationKeys.createManualAccount,
    mutationFn: createManualAccount,
    onSuccess: () => {
      void invalidateAfterManualAccountChange(queryClient)
    },
  }))
}

export function usePutManualBalances() {
  const queryClient = useQueryClient()
  return useMutation(() => ({
    mutationKey: mutationKeys.putManualBalances,
    mutationFn: putManualBalances,
    onSuccess: () => {
      void invalidateAfterManualAccountChange(queryClient)
    },
  }))
}

export function usePutManualDetails() {
  const queryClient = useQueryClient()
  return useMutation(() => ({
    mutationKey: mutationKeys.putManualDetails,
    mutationFn: putManualDetails,
    onSuccess: () => {
      void invalidateAfterManualAccountChange(queryClient)
    },
  }))
}

export function useDeleteManualAccount() {
  const queryClient = useQueryClient()
  return useMutation(() => ({
    mutationKey: mutationKeys.deleteManualAccount,
    mutationFn: deleteManualAccount,
    onSuccess: () => {
      void invalidateAfterManualAccountChange(queryClient)
    },
  }))
}
