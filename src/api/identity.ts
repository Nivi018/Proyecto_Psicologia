import { api } from './client'
import type { Profile } from './types'

type AuthUser = {
  id: string
  name: string
  email: string
  emailVerified: boolean
}

export type ActiveSession = {
  id: string
  createdAt: string
  expiresAt: string
}

type SignIn = { email: string; password: string; rememberMe?: boolean }
type ChangePassword = { currentPassword: string; newPassword: string; revokeOtherSessions?: boolean }
type PasswordRequest = { email: string; redirectTo?: string }
type PasswordReset = { newPassword: string; token: string }
type StaffRegistration = Omit<SignIn, 'rememberMe'> & {
  givenName: string
  familyName: string
  invitationToken: string
}
type PatientRegistration = StaffRegistration & {
  controlNumber: string
  phone?: string
  sex?: string
  age?: number
  maritalStatus?: string
  address?: string
  program?: string
  modality?: string
  semester?: number
}

type Status = { status: boolean }
type Confirmed = { status: true }

/** Operaciones de identidad según /api/v1/openapi.json. */
export const identity = {
  profile: (signal?: AbortSignal) => api<Profile>('/me', { signal }),
  signIn: (body: SignIn) =>
    api<{ user: AuthUser; redirect: boolean }>('/auth/sign-in/email', { method: 'POST', body }),
  signOut: () => api<{ success: boolean }>('/auth/sign-out', { method: 'POST' }),
  activatePatient: (body: PatientRegistration) =>
    api<Confirmed>('/patients/register', { method: 'POST', body }),
  activateClinician: (body: StaffRegistration) =>
    api<Confirmed>('/staff/register', { method: 'POST', body }),
  requestPassword: (body: PasswordRequest) =>
    api<Status & { message: string }>('/auth/request-password-reset', { method: 'POST', body }),
  resetPassword: (body: PasswordReset) =>
    api<Status>('/auth/reset-password', { method: 'POST', body }),
  changePassword: (body: ChangePassword) =>
    api<{ user: AuthUser }>('/auth/change-password', { method: 'POST', body }),
  currentSession: (signal?: AbortSignal) =>
    api<{ user: AuthUser; session: ActiveSession } | null>('/auth/get-session', { signal }),
  sessions: (signal?: AbortSignal) => api<ActiveSession[]>('/me/sessions', { signal }),
  revokeSession: (id: string) =>
    api<Confirmed>(`/me/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  revokeOtherSessions: () => api<Status>('/auth/revoke-other-sessions', { method: 'POST' }),
  revokeAllSessions: () => api<Status>('/auth/revoke-sessions', { method: 'POST' }),
}
