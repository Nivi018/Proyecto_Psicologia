export type ApiOptions = {
  method?: string
  body?: unknown
  signal?: AbortSignal
}

const statuses: Record<number, [code: string, message: string]> = {
  400: ['BAD_REQUEST', 'La solicitud no es válida.'],
  401: ['UNAUTHENTICATED', 'Se requiere una sesión válida.'],
  403: ['FORBIDDEN', 'No tienes permiso para realizar esta operación.'],
  404: ['NOT_FOUND', 'El recurso ya no está disponible.'],
  409: ['CONFLICT', 'La operación entra en conflicto con el estado actual.'],
  413: ['PAYLOAD_TOO_LARGE', 'La solicitud supera el tamaño permitido.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'El formato de la solicitud no es compatible.'],
  422: ['VALIDATION_ERROR', 'Revisa los datos introducidos.'],
  429: ['TOO_MANY_REQUESTS', 'Demasiados intentos. Espera un momento antes de reintentar.'],
  500: ['INTERNAL_ERROR', 'No se pudo completar la operación.'],
  503: ['SERVICE_UNAVAILABLE', 'El servicio no está disponible. Intenta de nuevo.'],
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code = statuses[status]?.[0] ?? 'HTTP_ERROR',
  ) {
    super(statuses[status]?.[1] ?? 'No se pudo completar la operación.')
    this.name = 'ApiError'
  }
}

function errorCode(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) return
  // Better Auth devuelve { code }; los demás módulos usan { error: { code } }.
  const error = 'error' in value ? value.error : value
  if (typeof error !== 'object' || error === null || !('code' in error)) return
  if (typeof error.code === 'string' && error.code) return error.code
}

const prefix = '/api/v1'
const timeoutMs = 20_000
const unauthorizedListeners = new Set<() => void>()

export function onUnauthorized(listener: () => void) {
  unauthorizedListeners.add(listener)
  return () => { unauthorizedListeners.delete(listener) }
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const base = 'https://api.local'
  const url = new URL(`${prefix}${path}`, base)
  if (!path.startsWith('/') || path.startsWith('//') || url.origin !== base || !url.pathname.startsWith(`${prefix}/`) || url.hash) {
    throw new TypeError('La ruta de la API debe ser relativa al prefijo /api/v1.')
  }

  const signal = options.signal
  signal?.throwIfAborted()
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([timeout, signal]) : timeout
  const hasBody = options.body !== undefined
  const body = hasBody ? JSON.stringify(options.body) : undefined

  let response: Response
  try {
    response = await fetch(url.pathname + url.search, {
      method: options.method ?? 'GET',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'strict-origin',
      headers: { Accept: 'application/json', ...(hasBody && { 'Content-Type': 'application/json' }) },
      body,
      signal: combined,
    })
  } catch {
    signal?.throwIfAborted()
    throw new ApiError(503, timeout.aborted ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR')
  }

  if (response.ok && (response.status === 204 || options.method?.toUpperCase() === 'HEAD')) {
    return undefined as T
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    signal?.throwIfAborted()
    if (timeout.aborted) throw new ApiError(503, 'REQUEST_TIMEOUT')
    if (response.ok) throw new ApiError(502, 'INVALID_RESPONSE')
  }
  if (!response.ok) {
    // /me es la comprobación de sesión. En Better Auth un 401 también puede
    // indicar credenciales incorrectas, así que lo maneja cada formulario.
    if (response.status === 401 && url.pathname !== `${prefix}/me` && !url.pathname.startsWith(`${prefix}/auth/`)) {
      for (const listener of unauthorizedListeners) listener()
    }
    throw new ApiError(response.status, errorCode(data))
  }
  return data as T
}
