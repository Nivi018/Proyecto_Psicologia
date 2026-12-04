import { randomBytes } from 'node:crypto';
import { readdir, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request, test as base, type APIRequestContext, type APIResponse } from '@playwright/test';
import { backendOrigin, frontendOrigin, isolatedRun, requiredEnv } from './environment';

type Credentials = { email: string; password: string };
type Account = Credentials & { id: string };
type World = {
  admin: Credentials;
  adminApi: APIRequestContext;
  patient: Account;
  clinician: Account;
  otherClinician: Account;
};

const repository = fileURLToPath(new URL('../../', import.meta.url));
const outboxFilename = /^[a-f0-9-]{36}\.txt$/i;
const fakeEmail = /^[a-z0-9][a-z0-9._+-]*@[a-z0-9][a-z0-9.-]*\.(?:test|invalid)$/i;

export async function requireStatus(response: APIResponse, expected: number, operation: string) {
  if (response.status() !== expected) {
    // Response bodies and request options can contain credentials and invitation tokens.
    throw new Error(`${operation}: se esperaba HTTP ${expected}, llegó ${response.status()}.`);
  }
}

export async function privateRequest(send: () => Promise<APIResponse>, operation: string) {
  try {
    return await send();
  } catch {
    throw new Error(`${operation}: no se pudo completar la petición a la API aislada.`);
  }
}

async function newApi() {
  return request.newContext({
    baseURL: backendOrigin,
    extraHTTPHeaders: { Origin: frontendOrigin },
    maxRedirects: 0,
    timeout: 10_000,
  });
}

export async function signInApi(api: APIRequestContext, { email, password }: Credentials) {
  if (!fakeEmail.test(email)) throw new Error('Las pruebas reales requieren correos .test o .invalid.');
  const response = await privateRequest(
    () => api.post('/api/v1/auth/sign-in/email', { data: { email, password } }), 'Iniciar sesión',
  );
  await requireStatus(response, 200, 'Iniciar sesión');
}

export async function privateOutbox(name: string) {
  const directory = requiredEnv(name);
  if (!isAbsolute(directory)) throw new Error(`${name} debe ser una ruta absoluta.`);
  const destination = await realpath(directory);
  const fromRepo = relative(await realpath(repository), destination);
  if (!isAbsolute(fromRepo) && fromRepo !== '..' && !fromRepo.startsWith(`..${sep}`)) {
    throw new Error(`${name} debe estar fuera del repositorio.`);
  }
  return destination;
}

export async function outboxFiles(directory: string) {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && outboxFilename.test(entry.name)).map(({ name }) => name);
}

async function staffToken(directory: string, previous: string[], email: string) {
  for (const name of await outboxFiles(directory)) {
    if (previous.includes(name)) continue;
    const message = JSON.parse(await readFile(join(directory, name), 'utf8')) as { email?: string; token?: string };
    if (message.email === email && message.token && /^[A-Za-z0-9_-]{43}$/.test(message.token)) return message.token;
  }
  throw new Error('La bandeja de pruebas no contiene la invitación del profesional de esta ejecución.');
}

export const test = base.extend<{ actorApi: APIRequestContext }, { world: World }>({
  world: [async ({}, use) => {
    if (!isolatedRun) throw new Error('E2E real requiere E2E_ISOLATED=1 y una base desechable.');
    const admin = {
      email: requiredEnv('E2E_ADMIN_EMAIL'),
      password: requiredEnv('E2E_ADMIN_PASSWORD'),
    };
    if (!fakeEmail.test(admin.email)) throw new Error('E2E_ADMIN_EMAIL debe ser una cuenta ficticia .test o .invalid.');
    const staffOutbox = await privateOutbox('E2E_STAFF_OUTBOX');
    const adminApi = await newApi();
    const signupApi = await newApi();
    const suffix = randomBytes(6).toString('hex');
    let assignmentId: string | undefined;
    try {
      await requireStatus(await adminApi.get('/api/v1/health/ready'), 200, 'Preparar API E2E');
      await signInApi(adminApi, admin);
      const adminProfile = await adminApi.get('/api/v1/me');
      await requireStatus(adminProfile, 200, 'Comprobar perfil E2E');
      if ((await adminProfile.json()).role !== 'admin') throw new Error('La cuenta E2E debe ser administradora.');

      async function registeredAccountId(endpoint: 'patients' | 'staff', email: string): Promise<string> {
        const limit = 100;
        for (let offset = 0; ; offset += limit) {
          const response = await adminApi.get(`/api/v1/admin/${endpoint}?limit=${limit}&offset=${offset}`);
          await requireStatus(response, 200, 'Localizar cuenta ficticia');
          const { items, hasMore } = await response.json() as {
            items: { id: string; email: string }[];
            hasMore: boolean;
          };
          const match = items.find((account) => account.email === email);
          if (match) return match.id;
          if (!hasMore) throw new Error('La cuenta E2E creada no aparece en el listado.');
        }
      }

      async function createActor(kind: 'patient' | 'staff', label: string): Promise<Account> {
        const email = `${label}-${suffix}@e2e.invalid`;
        const password = `${randomBytes(20).toString('base64url')}!`;
        const controlNumber = `E2E-${suffix}`;
        let invitationToken: string;
        if (kind === 'patient') {
          const invitation = await adminApi.post('/api/v1/admin/patient-invitations', { data: { email, controlNumber } });
          await requireStatus(invitation, 201, 'Emitir invitación de paciente');
          invitationToken = (await invitation.json()).token;
        } else {
          const previousFiles = await outboxFiles(staffOutbox);
          await requireStatus(
            await adminApi.post('/api/v1/admin/staff', { data: { email } }), 201, 'Emitir invitación de profesional',
          );
          invitationToken = await staffToken(staffOutbox, previousFiles, email);
        }
        const endpoint = kind === 'patient' ? 'patients' : 'staff';
        const data = {
          email, password, invitationToken, givenName: label, familyName: 'E2E',
          ...(kind === 'patient' ? { controlNumber } : {}),
        };
        const response = await privateRequest(() => signupApi.post(`/api/v1/${endpoint}/register`, { data }), 'Canjear invitación E2E');
        await requireStatus(response, 201, 'Canjear invitación E2E');
        return { email, password, id: await registeredAccountId(endpoint, email) };
      }

      const patient = await createActor('patient', 'paciente');
      const clinician = await createActor('staff', 'profesional');
      const otherClinician = await createActor('staff', 'sin-asignacion');
      const assignment = await adminApi.post('/api/v1/admin/assignments', {
        data: { patientId: patient.id, clinicianId: clinician.id },
      });
      await requireStatus(assignment, 201, 'Asignar paciente de prueba');
      assignmentId = (await assignment.json() as { id: string }).id;
      await use({ admin, adminApi, patient, clinician, otherClinician });
    } finally {
      try {
        if (assignmentId) {
          const response = await adminApi.post(`/api/v1/admin/assignments/${assignmentId}/revoke`);
          // El escenario de administración puede haber revocado ya esta asignación.
          if (response.status() !== 404) await requireStatus(response, 200, 'Revocar asignación de prueba');
        }
      } finally {
        await Promise.all([adminApi.dispose(), signupApi.dispose()]);
      }
    }
  }, { scope: 'worker', timeout: 45_000 }],
  actorApi: async ({}, use) => {
    const api = await newApi();
    try {
      await use(api);
    } finally {
      await api.dispose();
    }
  },
  page: async ({ page }, use) => {
    await page.context().route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== frontendOrigin) {
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });
    await use(page);
  },
});
