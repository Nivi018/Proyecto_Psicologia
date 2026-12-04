export type Role = 'patient' | 'clinician' | 'admin'

/** Respuesta de GET /api/v1/me en OpenAPI. */
export type Profile = {
  id: string
  email: string
  role: Role
  givenName: string
  familyName: string
  controlNumber: string | null
  createdAt: string
  phone: string | null
  sex: string | null
  age: number | null
  maritalStatus: string | null
  address: string | null
  program: string | null
  modality: string | null
  semester: number | null
}
