import { useId } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export function AuthCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="px-4 py-6">
      <Card className="mx-auto w-full max-w-xl">
        <CardHeader>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  )
}

export function AuthField({ label, fieldError, className, ...props }: ComponentProps<typeof Input> & { label: string; fieldError?: string }) {
  const id = useId()
  const description = [props['aria-describedby'], fieldError && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input {...props} id={id} className={cn('min-h-11', className)} aria-invalid={!!fieldError} aria-describedby={description || undefined} />
      {fieldError && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{fieldError}</p>}
    </div>
  )
}

export function PasswordFields({
  label = 'Nueva contraseña',
  passwordField,
  confirmationField,
  passwordError,
  confirmationError,
}: {
  label?: string
  passwordField: UseFormRegisterReturn<'newPassword'>
  confirmationField: UseFormRegisterReturn<'passwordConfirmation'>
  passwordError?: string
  confirmationError?: string
}) {
  const description = useId()
  return (
    <>
      <AuthField
        label={label}
        {...passwordField}
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        aria-describedby={description}
        fieldError={passwordError}
        required
      />
      <p id={description} className="text-sm text-muted-foreground">Usa entre 12 y 128 caracteres.</p>
      <AuthField
        label="Confirma la contraseña"
        {...confirmationField}
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        fieldError={confirmationError}
        required
      />
    </>
  )
}

export function FormMessages({ error, success }: { error: string; success?: string }) {
  return (
    <>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {success && <p role="status" className="text-sm">{success}</p>}
    </>
  )
}

export function AuthLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="inline-flex min-h-11 items-center justify-self-start text-sm font-medium underline underline-offset-4">{children}</Link>
}
