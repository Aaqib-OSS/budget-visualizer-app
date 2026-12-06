import { useMutation, useQueryClient } from '@tanstack/solid-query'
import { mutationKeys } from '@api/queryKeys'
import { invalidateAfterPlaidChange } from '@api/plaid/plaidInvalidation'
import {
  createLinkToken,
  createUpdateToken,
  discardPublicToken,
  exchangePublicToken,
  removePlaidItem,
} from '@api/plaid/plaidApi'

export function useCreateLinkToken() {
  return useMutation(() => ({
    mutationKey: mutationKeys.plaidLinkToken,
    mutationFn: createLinkToken,
  }))
}

export function useExchangePublicToken() {
  const queryClient = useQueryClient()
  return useMutation(() => ({
    mutationKey: mutationKeys.plaidExchange,
    mutationFn: exchangePublicToken,
    onSuccess: () => {
      void invalidateAfterPlaidChange(queryClient)
    },
  }))
}

export function useDiscardPublicToken() {
  return useMutation(() => ({
    mutationKey: mutationKeys.plaidDiscard,
    mutationFn: discardPublicToken,
  }))
}

export function useCreateUpdateToken() {
  return useMutation(() => ({
    mutationKey: mutationKeys.plaidUpdateToken,
    mutationFn: createUpdateToken,
  }))
}

export function useRemovePlaidItem() {
  const queryClient = useQueryClient()
  return useMutation(() => ({
    mutationKey: mutationKeys.plaidRemove,
    mutationFn: removePlaidItem,
    onSuccess: () => {
      void invalidateAfterPlaidChange(queryClient)
    },
  }))
}
