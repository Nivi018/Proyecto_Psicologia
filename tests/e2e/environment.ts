export const frontendOrigin = 'http://127.0.0.1:5173';
export const isolatedRun = process.env.E2E_ISOLATED === '1';

const configuredOrigin = process.env.E2E_BACKEND_ORIGIN ?? 'http://127.0.0.1:3000';
const origin = /^http:\/\/127\.0\.0\.1:(\d{1,5})$/.exec(configuredOrigin);
const port = Number(origin?.[1]);

if (!origin || port < 1 || port > 65535 || port === 5173) {
  throw new Error('E2E_BACKEND_ORIGIN debe ser un origen http://127.0.0.1:puerto distinto del frontend.');
}

export const backendOrigin = new URL(configuredOrigin).origin;

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} en el entorno E2E.`);
  return value;
}
