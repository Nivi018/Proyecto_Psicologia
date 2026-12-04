import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api } from '@/api/client'
import { identity } from '@/api/identity'
import type { Profile } from '@/api/types'
import { sessionQueryKey, useLogout, useSession } from './session'

const profile: Profile = {
  id: 'first-account',
  email: 'first@example.test',
  role: 'patient',
  givenName: 'Nombre',
  familyName: 'Prueba',
  controlNumber: null,
  createdAt: '2026-12-03T00:00:00Z',
  phone: null,
  sex: null,
  age: null,
  maritalStatus: null,
  address: null,
  program: null,
  modality: null,
  semester: null,
}
const privateKey = ['private-query']

function setup() {
  const client = new QueryClient()
  client.setQueryData(sessionQueryKey, profile)
  client.setQueryData(privateKey, ['cached'])
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('caché de sesión', () => {
  it('purga las consultas privadas cuando /me devuelve 401', async () => {
    vi.spyOn(identity, 'profile').mockRejectedValue(new ApiError(401))
    const { client, wrapper } = setup()
    const { result } = renderHook(useSession, { wrapper })

    await waitFor(() => expect(result.current.data).toBeNull())
    expect(client.getQueryData(privateKey)).toBeUndefined()
  })

  it('vuelve a verificar /me cuando una consulta privada devuelve 401', async () => {
    const me = vi.spyOn(identity, 'profile').mockResolvedValueOnce(profile).mockRejectedValueOnce(new ApiError(401))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: { code: 'UNAUTHENTICATED' } }, { status: 401 })))
    const { client, wrapper } = setup()
    const { result } = renderHook(useSession, { wrapper })

    await waitFor(() => {
      expect(me).toHaveBeenCalledTimes(1)
      expect(result.current.fetchStatus).toBe('idle')
    })
    await act(async () => {
      await expect(api('/appointments')).rejects.toMatchObject({ status: 401 })
    })
    await waitFor(() => expect(result.current.data).toBeNull())
    expect(client.getQueryData(privateKey)).toBeUndefined()
  })

  it('mantiene 503 como un error y purga la caché si el reintento devuelve otra cuenta', async () => {
    const second = { ...profile, id: 'second-account' }
    vi.spyOn(identity, 'profile').mockRejectedValueOnce(new ApiError(503)).mockResolvedValueOnce(second)
    const { client, wrapper } = setup()
    const { result } = renderHook(useSession, { wrapper })

    await waitFor(() => expect(result.current.error).toMatchObject({ status: 503 }))
    expect(client.getQueryData(privateKey)).toEqual(['cached'])
    await act(async () => {
      await result.current.refetch()
    })
    await waitFor(() => expect(result.current.data).toEqual(second))
    expect(client.getQueryData(privateKey)).toBeUndefined()
  })

  it('purga la caché al cambiar el rol de la misma cuenta', async () => {
    const updated = { ...profile, role: 'clinician' } as const
    vi.spyOn(identity, 'profile').mockResolvedValue(updated)
    const { client, wrapper } = setup()
    const { result } = renderHook(useSession, { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(updated))
    expect(client.getQueryData(privateKey)).toBeUndefined()
  })

  it('purga la caché privada incluso si la sesión ya había caducado al cerrar', async () => {
    vi.spyOn(identity, 'signOut').mockRejectedValue(new ApiError(401))
    const { client, wrapper } = setup()
    const { result } = renderHook(useLogout, { wrapper })

    await act(async () => {
      await result.current.mutateAsync()
    })
    expect(client.getQueryData(sessionQueryKey)).toBeNull()
    expect(client.getQueryData(privateKey)).toBeUndefined()
  })

  it('conserva la sesión si el servidor devuelve un cierre sin confirmar', async () => {
    vi.spyOn(identity, 'signOut').mockResolvedValue({ success: false })
    const { client, wrapper } = setup()
    const { result } = renderHook(useLogout, { wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    })
    expect(client.getQueryData(sessionQueryKey)).toEqual(profile)
    expect(client.getQueryData(privateKey)).toEqual(['cached'])
  })
})
