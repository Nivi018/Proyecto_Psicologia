import { zodResolver } from '@hookform/resolvers/zod'
import { useLayoutEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import type { DefaultValues, FieldValues } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { ApiError } from '@/api/client'

export function formErrorMessage(error: unknown, overrides: Partial<Record<number, string>> = {}) {
  if (error instanceof ApiError) return overrides[error.status] ?? error.message
  return 'No se pudo completar la operación. Intenta de nuevo.'
}

const requiredText = (message: string, max = 100) => z.string().trim().min(1, message).max(max)
const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Introduce un correo electrónico válido.'))
const password = z.string().min(1, 'Introduce la contraseña.').max(128)
const passwordFields = {
  newPassword: z.string().min(12, 'Usa entre 12 y 128 caracteres.').max(128, 'Usa entre 12 y 128 caracteres.'),
  passwordConfirmation: z.string(),
}

function matchingPasswords(data: z.output<z.ZodObject<typeof passwordFields>>) {
  return data.newPassword === data.passwordConfirmation
}

const confirmation = { path: ['passwordConfirmation'], message: 'Las contraseñas no coinciden.' }

export const loginSchema = z.object({ email, password })
export const requestSchema = z.object({ email })
export const resetSchema = z.object({
  ...passwordFields,
  token: requiredText('Introduce el código de recuperación.', 128),
}).refine(matchingPasswords, confirmation)
export const changeSchema = z.object({
  ...passwordFields,
  currentPassword: password,
  revokeOtherSessions: z.boolean(),
}).refine(matchingPasswords, confirmation)

export function activationSchema(patient: boolean) {
  return z.object({
    email,
    givenName: requiredText('Introduce tu nombre.'),
    familyName: requiredText('Introduce tus apellidos.'),
    invitationToken: requiredText('Introduce el código de invitación.', 128),
    controlNumber: patient ? requiredText('Introduce tu número de control.') : z.string(),
    ...passwordFields,
  }).refine(matchingPasswords, confirmation)
}

export const emptyPasswords = { newPassword: '', passwordConfirmation: '' }

export function useAuthForm<Input extends FieldValues, Output extends FieldValues>(
  schema: z.ZodType<Output, Input>,
  defaultValues: DefaultValues<Input>,
) {
  const form = useForm<Input, unknown, Output>({ resolver: zodResolver(schema), defaultValues })
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function submit(action: (data: Output) => Promise<string | void>, message = formErrorMessage) {
    function clearMessages() {
      setError('')
      setSuccess('')
    }

    return form.handleSubmit(async (data) => {
      clearMessages()
      try {
        const result = await action(data)
        form.reset()
        setSuccess(result ?? '')
      } catch (problem) {
        setError(message(problem))
      }
    }, clearMessages)
  }

  const { isSubmitting: pending, errors } = form.formState
  return { pending, errors, register: form.register, error, success, submit }
}

export function useLinkToken(invitation = false) {
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  const [link] = useState(() => {
    const params = new URLSearchParams(search)
    return {
      token: (invitation ? params.get('invitationToken') : null) ?? params.get('token') ?? '',
      expired: params.get('error') === 'INVALID_TOKEN',
    }
  })

  useLayoutEffect(() => {
    const params = new URLSearchParams(search)
    if (!params.has('token') && !params.has('invitationToken')) return
    params.delete('token')
    params.delete('invitationToken')
    const remaining = params.toString()
    void navigate({ pathname, search: remaining ? `?${remaining}` : '', hash }, { replace: true, state })
  }, [hash, navigate, pathname, search, state])

  return link
}
