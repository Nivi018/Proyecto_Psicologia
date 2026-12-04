import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { identity } from '@/api/identity'
import { Button } from '@/components/ui/button'
import { AuthCard, AuthField, AuthLink, FormMessages, PasswordFields } from './form-ui'
import {
  activationSchema, emptyPasswords, formErrorMessage, loginSchema, requestSchema, resetSchema, useAuthForm, useLinkToken,
} from './forms'
import { resetSession, signedOutNoticeKey } from './session'

export { AccountPage } from './account'

export function LoginPage() {
  const navigate = useNavigate()
  const { state } = useLocation()
  const client = useQueryClient()
  const [signedOut] = useState(() => client.getQueryData(signedOutNoticeKey) === true)
  useEffect(() => {
    if (signedOut) client.removeQueries({ queryKey: signedOutNoticeKey, exact: true })
  }, [client, signedOut])
  const form = useAuthForm(loginSchema, { email: '', password: '' })
  const submit = form.submit(async ({ email, password }) => {
    await identity.signIn({ email, password, rememberMe: false })
    void resetSession(client)
    void navigate('/panel', { replace: true, state: { returnTo: state?.returnTo } })
  }, (error) => formErrorMessage(error, { 401: 'El correo o la contraseña no son correctos.' }))

  return (
    <AuthCard title="Iniciar sesión" description="Accede al portal con el correo de tu cuenta.">
      {(signedOut || state?.signedOut === true) && <p role="status" className="mb-4 text-sm">Tu sesión se cerró.</p>}
      <form onSubmit={submit} aria-busy={form.pending} className="grid gap-4" noValidate>
        <fieldset disabled={form.pending} className="grid gap-4">
          <AuthField label="Correo electrónico" {...form.register('email')} fieldError={form.errors.email?.message} type="email" autoComplete="username" maxLength={254} required />
          <AuthField label="Contraseña" {...form.register('password')} fieldError={form.errors.password?.message} type="password" autoComplete="current-password" maxLength={128} required />
          <Button type="submit" className="min-h-11">{form.pending ? 'Iniciando sesión…' : 'Iniciar sesión'}</Button>
        </fieldset>
        <FormMessages error={form.error} />
      </form>
      <div className="mt-6 grid gap-4">
        <AuthLink to="/recuperar">Olvidé mi contraseña</AuthLink>
        <section aria-labelledby="primer-acceso" className="grid gap-2 border-t pt-4">
          <h2 id="primer-acceso" className="font-semibold">¿Es tu primer acceso?</h2>
          <p className="text-sm text-muted-foreground">
            Necesitas una invitación. Si aún no la tienes, acude al Departamento de Psicología para recibir orientación.
          </p>
          <nav aria-label="Activación por invitación" className="grid gap-2">
            <AuthLink to="/activar/paciente">Activar cuenta de paciente</AuthLink>
            <AuthLink to="/activar/profesional">Activar cuenta de profesional</AuthLink>
          </nav>
        </section>
      </div>
    </AuthCard>
  )
}

export function ActivationPage({ role }: { role: 'patient' | 'clinician' }) {
  const patient = role === 'patient'
  const { token } = useLinkToken(true)
  const form = useAuthForm(activationSchema(patient), {
    ...emptyPasswords,
    email: '',
    givenName: '',
    familyName: '',
    invitationToken: token,
    controlNumber: '',
  })
  const submit = form.submit(async ({ email, givenName, familyName, invitationToken, newPassword, controlNumber }) => {
    const registration = { email, givenName, familyName, invitationToken, password: newPassword }
    if (patient) {
      await identity.activatePatient({ ...registration, controlNumber })
    } else {
      await identity.activateClinician(registration)
    }
    return patient
      ? 'Tu cuenta está activa. Inicia sesión para consultar tu agenda. Podrás solicitar citas cuando tengas un profesional asignado.'
      : 'Tu cuenta está activa. Inicia sesión para abrir tu agenda. Podrás gestionar citas y expedientes de pacientes que te hayan asignado, según corresponda.'
  }, (error) => formErrorMessage(error, {
    400: 'Revisa el código de invitación.',
    403: 'La invitación no es válida, venció, ya fue utilizada o no coincide con tus datos. Si no puedes activarla, acude al Departamento de Psicología.',
  }))

  return (
    <AuthCard
      title={patient ? 'Activar cuenta de paciente' : 'Activar cuenta de profesional'}
      description={patient
        ? 'Usa el correo y el número de control de tu invitación, e introduce el código si no aparece en el formulario.'
        : 'Usa el correo de tu invitación e introduce el código si no aparece en el formulario.'}
    >
      {!form.success && (
        <form onSubmit={submit} aria-busy={form.pending} noValidate>
          <fieldset disabled={form.pending} className="grid gap-4">
            <AuthField label="Correo electrónico" {...form.register('email')} fieldError={form.errors.email?.message} type="email" autoComplete="username" maxLength={254} required />
            <AuthField label="Nombre(s)" {...form.register('givenName')} fieldError={form.errors.givenName?.message} autoComplete="given-name" maxLength={100} required />
            <AuthField label="Apellidos" {...form.register('familyName')} fieldError={form.errors.familyName?.message} autoComplete="family-name" maxLength={100} required />
            {patient && <AuthField label="Número de control" {...form.register('controlNumber')} fieldError={form.errors.controlNumber?.message} maxLength={100} required />}
            <AuthField
              label="Código de invitación"
              {...form.register('invitationToken')}
              type="password"
              autoComplete="off"
              maxLength={128}
              fieldError={form.errors.invitationToken?.message}
              required
            />
            <PasswordFields
              label="Contraseña"
              passwordField={form.register('newPassword')}
              confirmationField={form.register('passwordConfirmation')}
              passwordError={form.errors.newPassword?.message}
              confirmationError={form.errors.passwordConfirmation?.message}
            />
            <Button type="submit" className="min-h-11">{form.pending ? 'Activando cuenta…' : 'Activar cuenta'}</Button>
          </fieldset>
        </form>
      )}
      <div className="mt-4 grid gap-3">
        <FormMessages error={form.error} success={form.success} />
        {form.success ? (
          <AuthLink to="/login">Iniciar sesión con mi cuenta</AuthLink>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Si no tienes una invitación, acude al Departamento de Psicología para recibir orientación.
            </p>
            <AuthLink to={patient ? '/activar/profesional' : '/activar/paciente'}>
              {patient ? 'Tengo una invitación de profesional' : 'Tengo una invitación de paciente'}
            </AuthLink>
            <AuthLink to="/login">Volver a iniciar sesión</AuthLink>
          </>
        )}
      </div>
    </AuthCard>
  )
}

export function PasswordRequestPage() {
  const form = useAuthForm(requestSchema, { email: '' })
  const submit = form.submit(async ({ email }) => {
    await identity.requestPassword({
      email,
      redirectTo: new URL('/restablecer', window.location.origin).href,
    })
    return 'Si existe una cuenta con ese correo, busca el enlace en el canal de recuperación habilitado. Ábrelo para elegir una nueva contraseña.'
  })

  return (
    <AuthCard title="Recuperar contraseña" description="Solicita un enlace de recuperación para tu cuenta.">
      <form onSubmit={submit} aria-busy={form.pending} noValidate>
        <fieldset disabled={form.pending} className="grid gap-4">
          <AuthField label="Correo electrónico" {...form.register('email')} fieldError={form.errors.email?.message} type="email" autoComplete="email" maxLength={254} required />
          <Button type="submit" className="min-h-11">{form.pending ? 'Solicitando enlace…' : 'Solicitar enlace'}</Button>
        </fieldset>
      </form>
      <div className="mt-4 grid gap-3">
        <FormMessages error={form.error} success={form.success} />
        <p className="text-sm text-muted-foreground">
          Si no puedes acceder al canal de recuperación, acude al Departamento de Psicología para recibir orientación.
        </p>
        <AuthLink to="/login">Volver a iniciar sesión</AuthLink>
      </div>
    </AuthCard>
  )
}

export function PasswordResetPage() {
  const client = useQueryClient()
  const { token, expired } = useLinkToken()
  const form = useAuthForm(resetSchema, { ...emptyPasswords, token })
  const submit = form.submit(async ({ token, newPassword }) => {
    await identity.resetPassword({ token, newPassword })
    void resetSession(client)
    return 'Tu contraseña se restableció y las sesiones anteriores se cerraron. Inicia sesión con tu nueva contraseña.'
  }, (error) => formErrorMessage(error, {
    400: 'El código de recuperación no es válido o venció. Solicita otro enlace.',
  }))

  return (
    <AuthCard title="Restablecer contraseña" description="Elige una nueva contraseña para tu cuenta.">
      {!form.success && (
        <form onSubmit={submit} aria-busy={form.pending} noValidate>
          <fieldset disabled={form.pending} className="grid gap-4">
            <AuthField
              label="Código de recuperación"
              {...form.register('token')}
              type="password"
              autoComplete="off"
              fieldError={form.errors.token?.message}
              required
            />
            <PasswordFields
              passwordField={form.register('newPassword')}
              confirmationField={form.register('passwordConfirmation')}
              passwordError={form.errors.newPassword?.message}
              confirmationError={form.errors.passwordConfirmation?.message}
            />
            <Button type="submit" className="min-h-11">{form.pending ? 'Restableciendo…' : 'Restablecer contraseña'}</Button>
          </fieldset>
        </form>
      )}
      <div className="mt-4 grid gap-3">
        <FormMessages
          error={form.error || (expired && !form.success ? 'Este enlace no es válido o venció.' : '')}
          success={form.success}
        />
        {!form.success && <AuthLink to="/recuperar">Solicitar otro enlace</AuthLink>}
        <AuthLink to="/login">Volver a iniciar sesión</AuthLink>
      </div>
    </AuthCard>
  )
}
