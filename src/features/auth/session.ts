import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { ApiError, onUnauthorized } from '@/api/client'
import { identity } from '@/api/identity'
import type { Profile } from '@/api/types'

export const sessionQueryKey = ['session'] as const
export const signedOutNoticeKey = ['signed-out-notice'] as const

function clearPrivateCache(client: QueryClient) {
  client.removeQueries({
    predicate: ({ queryKey }) => queryKey.length !== 1 || queryKey[0] !== sessionQueryKey[0],
  })
  client.getMutationCache().clear()
}

export function resetSession(client: QueryClient) {
  clearPrivateCache(client)
  return client.resetQueries({ queryKey: sessionQueryKey, exact: true })
}

export async function setSignedOut(client: QueryClient) {
  await client.cancelQueries({ queryKey: sessionQueryKey, exact: true })
  clearPrivateCache(client)
  // La guarda puede llevar al login antes que la acción que cerró la sesión.
  client.setQueryData(signedOutNoticeKey, true)
  client.setQueryData(sessionQueryKey, null)
}

function sessionOptions(client: QueryClient) {
  return queryOptions({
    queryKey: sessionQueryKey,
    queryFn: async ({ signal }): Promise<Profile | null> => {
      const previous = client.getQueryData<Profile | null>(sessionQueryKey)
      let profile: Profile | null
      try {
        profile = await identity.profile(signal)
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error
        profile = null
      }
      signal.throwIfAborted()
      if ((profile === null && previous !== null) || (previous && (profile?.id !== previous.id || profile?.role !== previous.role))) {
        clearPrivateCache(client)
      }
      return profile
    },
    retry: false,
    staleTime: 0,
  })
}

/** El perfil viene de GET /me; null significa que la sesión no es válida. */
export function useSession() {
  const client = useQueryClient()
  useEffect(() => onUnauthorized(() => {
    void client.invalidateQueries({ queryKey: sessionQueryKey, exact: true }, { cancelRefetch: false })
  }), [client])
  return useQuery(sessionOptions(client))
}

export function useLogout() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      try {
        const result = await identity.signOut()
        if (result.success !== true) throw new ApiError(502, 'INVALID_RESPONSE')
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error
      }
      await setSignedOut(client)
    },
    retry: false,
  })
}
