import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate } from 'react-router-dom'
import { ApiError } from '@/api/client'
import { identity } from '@/api/identity'
import type { Profile, Role } from '@/api/types'
import { Button } from '@/components/ui/button'
import { AuthCard, AuthField, FormMessages, PasswordFields } from './form-ui'
import { changeSchema, emptyPasswords, formErrorMessage, useAuthForm } from './forms'
import { sessionQueryKey, setSignedOut, useLogout, useSession } from './session'

const roleLabels: Record<Role, string> = {
  patient: 'Paciente',
  clinician: 'Profesional',
  admin: 'Administración',
}

const dateFormat = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Mexico_City',
})

export function AccountPage() {
  const session = useSession()

  if (session.isPending) {
    return <p role="status">Consultando tu cuenta…</p>
  }
  if (session.isError) {
    return (
      <AuthCard title="Mi cuenta" description="No pudimos verificar tu sesión.">
        <div className="grid gap-4">
          <FormMessages error={formErrorMessage(session.error)} />
          <Button onClick={() => void session.refetch()} disabled={session.isFetching}>Reintentar</Button>
        </div>
      </AuthCard>
    )
  }
  if (!session.data) return <Navigate to="/login" replace />

  return <AccountDetails key={session.data.id} profile={session.data} />
}

function AccountDetails({ profile }: { profile: Profile }) {
  const logout = useLogout()

  return (
    <AuthCard title="Mi cuenta" description="Consulta tu perfil y administra el acceso a tu cuenta.">
      <div className="grid gap-8">
        <section aria-labelledby="account-profile" className="grid gap-4">
          <h2 id="account-profile" className="text-lg font-semibold">Perfil</h2>
          <dl className="grid gap-2 text-sm">
            <div><dt className="font-medium">Nombre</dt><dd>{profile.givenName} {profile.familyName}</dd></div>
            <div><dt className="font-medium">Correo electrónico</dt><dd className="break-all">{profile.email}</dd></div>
            <div><dt className="font-medium">Tipo de cuenta</dt><dd>{roleLabels[profile.role]}</dd></div>
            {profile.controlNumber && (
              <div><dt className="font-medium">Número de control</dt><dd>{profile.controlNumber}</dd></div>
            )}
          </dl>
          <div>
            <Button variant="outline" onClick={() => logout.mutate()} disabled={logout.isPending}>
              {logout.isPending ? 'Cerrando sesión…' : 'Cerrar sesión'}
            </Button>
          </div>
          <FormMessages error={logout.error ? formErrorMessage(logout.error) : ''} />
        </section>
        <PasswordChange profileId={profile.id} />
        <SessionsPanel profileId={profile.id} />
      </div>
    </AuthCard>
  )
}

const sessionsKey = (profileId: string) => ['account-sessions', profileId] as const

function PasswordChange({ profileId }: { profileId: string }) {
  const client = useQueryClient()
  const form = useAuthForm(changeSchema, { ...emptyPasswords, currentPassword: '', revokeOtherSessions: true })
  const submit = form.submit(async ({ currentPassword, newPassword, revokeOtherSessions }) => {
    try {
      await identity.changePassword({ currentPassword, newPassword, revokeOtherSessions })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        void client.invalidateQueries({ queryKey: sessionQueryKey, exact: true })
      }
      throw error
    }
    void client.invalidateQueries({ queryKey: sessionsKey(profileId), exact: true })
    return revokeOtherSessions ? 'Contraseña cambiada. Se cerraron las demás sesiones.' : 'Contraseña cambiada.'
  }, (error) => {
    if (error instanceof ApiError && error.code === 'INVALID_PASSWORD') {
      return 'La contraseña actual no es correcta.'
    }
    return formErrorMessage(error)
  })

  return (
    <section aria-labelledby="account-password" className="grid gap-4 border-t pt-6">
      <h2 id="account-password" className="text-lg font-semibold">Cambiar contraseña</h2>
      <form onSubmit={submit} aria-busy={form.pending} noValidate>
        <fieldset disabled={form.pending} className="grid gap-4">
          <AuthField
            label="Contraseña actual"
            {...form.register('currentPassword')}
            type="password"
            autoComplete="current-password"
            maxLength={128}
            fieldError={form.errors.currentPassword?.message}
            required
          />
          <PasswordFields
            passwordField={form.register('newPassword')}
            confirmationField={form.register('passwordConfirmation')}
            passwordError={form.errors.newPassword?.message}
            confirmationError={form.errors.passwordConfirmation?.message}
          />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" {...form.register('revokeOtherSessions')} className="mt-0.5 size-4 shrink-0 accent-primary" />
            Cerrar las demás sesiones al cambiar la contraseña
          </label>
          <Button type="submit" className="justify-self-start">{form.pending ? 'Guardando…' : 'Cambiar contraseña'}</Button>
        </fieldset>
      </form>
      <FormMessages error={form.error} success={form.success} />
    </section>
  )
}

function SessionsPanel({ profileId }: { profileId: string }) {
  const client = useQueryClient()
  const queryKey = sessionsKey(profileId)
  const sessions = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const current = await identity.currentSession(signal)
      if (!current) throw new ApiError(401)
      if (current.user.id !== profileId) throw new ApiError(409, 'SESSION_CHANGED')
      return { currentId: current.session.id, items: await identity.sessions(signal) }
    },
    retry: false,
  })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    const problem = sessions.error
    if (problem instanceof ApiError && (problem.status === 401 || problem.code === 'SESSION_CHANGED')) {
      void client.invalidateQueries({ queryKey: sessionQueryKey, exact: true })
    }
  }, [client, sessions.error])

  async function revoke(action: () => Promise<unknown>, closesCurrent: boolean, message: string) {
    setPending(true)
    setError('')
    setSuccess('')
    try {
      await action()
      if (closesCurrent) {
        await setSignedOut(client)
      } else {
        await client.invalidateQueries({ queryKey, exact: true })
        setSuccess(message)
      }
    } catch (problem) {
      if (problem instanceof ApiError) {
        if (problem.status === 401) void client.invalidateQueries({ queryKey: sessionQueryKey, exact: true })
        if (problem.status === 404) void client.invalidateQueries({ queryKey, exact: true })
      }
      setError(formErrorMessage(problem, { 404: 'Esa sesión ya no está activa.' }))
    } finally {
      setPending(false)
    }
  }

  const otherSessions = sessions.data?.items.some(({ id }) => id !== sessions.data?.currentId) ?? false

  return (
    <section aria-labelledby="account-sessions" className="grid gap-4 border-t pt-6" aria-busy={sessions.isFetching || pending}>
      <h2 id="account-sessions" className="text-lg font-semibold">Sesiones activas</h2>
      <p className="text-sm text-muted-foreground">Los horarios se muestran en la zona de Ciudad de México.</p>
      {sessions.isPending && <p role="status">Consultando las sesiones…</p>}
      {sessions.isError && (
        <div className="grid gap-4">
          <FormMessages error={formErrorMessage(sessions.error, { 409: 'La cuenta activa cambió. Vuelve a consultar las sesiones.' })} />
          <Button variant="outline" onClick={() => void sessions.refetch()} disabled={sessions.isFetching}>Reintentar</Button>
        </div>
      )}
      {sessions.isSuccess && (
        <>
          {sessions.data.items.length === 0 && <p>No hay sesiones activas que mostrar.</p>}
          <ul className="grid gap-3">
            {sessions.data.items.map((session, index) => {
              const current = session.id === sessions.data.currentId
              return (
                <li key={session.id} className="grid gap-3 rounded-md border p-3 sm:flex sm:items-center sm:justify-between">
                  <div className="grid gap-1 text-sm">
                    <p className="font-medium">{current ? 'Sesión actual' : `Sesión ${index + 1}`}</p>
                    <span>Inició: <time dateTime={session.createdAt}>{dateFormat.format(new Date(session.createdAt))}</time></span>
                    <span>Vence: <time dateTime={session.expiresAt}>{dateFormat.format(new Date(session.expiresAt))}</time></span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending || sessions.isFetching}
                    aria-label={current ? 'Cerrar la sesión actual' : `Cerrar sesión ${index + 1}`}
                    onClick={() => void revoke(() => identity.revokeSession(session.id), current, 'Sesión cerrada.')}
                  >
                    Cerrar sesión
                  </Button>
                </li>
              )
            })}
          </ul>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              disabled={!otherSessions || pending || sessions.isFetching}
              onClick={() => void revoke(identity.revokeOtherSessions, false, 'Se cerraron las demás sesiones.')}
            >
              Cerrar las demás sesiones
            </Button>
            <Button
              variant="destructive"
              disabled={pending || sessions.isFetching}
              onClick={() => void revoke(identity.revokeAllSessions, true, '')}
            >
              Cerrar todas las sesiones
            </Button>
          </div>
          {pending && <p role="status">Actualizando las sesiones…</p>}
        </>
      )}
      <FormMessages error={error} success={success} />
    </section>
  )
}
