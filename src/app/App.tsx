import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Fragment, Suspense, lazy, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { Profile, Role } from '@/api/types';
import { sessionQueryKey, useLogout, useSession } from '@/features/auth/session';
import { AboutPage, ContactPage, HomePage, ServicesPage } from '@/features/portal/pages';
import { Layout } from './Layout';
import { RouteErrorBoundary } from './RouteErrorBoundary';

const LoginPage = lazy(() => import('@/features/auth/pages').then(({ LoginPage }) => ({ default: LoginPage })));
const ActivationPage = lazy(() => import('@/features/auth/pages').then(({ ActivationPage }) => ({ default: ActivationPage })));
const PasswordRequestPage = lazy(() => import('@/features/auth/pages').then(({ PasswordRequestPage }) => ({ default: PasswordRequestPage })));
const PasswordResetPage = lazy(() => import('@/features/auth/pages').then(({ PasswordResetPage }) => ({ default: PasswordResetPage })));
const AccountPage = lazy(() => import('@/features/auth/pages').then(({ AccountPage }) => ({ default: AccountPage })));
const AdminPage = lazy(() => import('@/features/admin/pages').then(({ AdminPage }) => ({ default: AdminPage })));
const AgendaPage = lazy(() => import('@/features/agenda/pages').then(({ AgendaPage }) => ({ default: AgendaPage })));
const RecordsPage = lazy(() => import('@/features/records/pages').then(({ RecordsPage }) => ({ default: RecordsPage })));

function makeQueryClient(): QueryClient {
  function recheckSession(error: unknown): void {
    if (error instanceof ApiError && error.status === 401 && client.getQueryData<Profile>(sessionQueryKey)) {
      void client.invalidateQueries({ queryKey: sessionQueryKey, exact: true });
    }
  }
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (query.queryKey[0] !== sessionQueryKey[0]) recheckSession(error);
      },
    }),
    mutationCache: new MutationCache({ onError: recheckSession }),
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
  return client;
}

const allRoles = ['patient', 'clinician', 'admin'] as const;
const privateRoutes = {
  '/cuenta': allRoles,
  '/agenda': ['patient', 'clinician'],
  '/admin': ['admin'],
  '/expedientes': ['clinician'],
} satisfies Record<string, readonly Role[]>;

function LoadingPage() {
  return <p role="status" className="mx-auto max-w-6xl px-4 py-12">Cargando…</p>;
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto max-w-3xl space-y-4 px-4 py-12">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </section>
  );
}

function PortalLayout() {
  const session = useSession();
  const logout = useLogout();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <Layout
      role={session.isSuccess ? session.data?.role : undefined}
      signOut={() => logout.mutate(undefined, {
        onSuccess: () => void navigate('/login', { replace: true, state: { signedOut: true } }),
      })}
      signingOut={logout.isPending}
      signOutFailed={logout.isError}
    >
      <RouteErrorBoundary key={pathname}>
        <Suspense fallback={<LoadingPage />}>
          <Outlet />
        </Suspense>
      </RouteErrorBoundary>
    </Layout>
  );
}

function Protected({ roles, children }: { roles?: readonly Role[]; children: (role: Role) => ReactNode }) {
  const session = useSession();
  const { pathname, search, hash } = useLocation();
  if (session.isPending) return <LoadingPage />;
  if (session.isError) {
    return (
      <Notice title="No pudimos comprobar tu sesión">
        <p>Comprueba que el servicio esté disponible y vuelve a intentarlo.</p>
        <button className="rounded-md border px-4 py-2" disabled={session.isFetching} onClick={() => void session.refetch()}>Reintentar</button>
      </Notice>
    );
  }
  if (!session.data) return <Navigate to="/login" replace state={{ returnTo: pathname + search + hash }} />;
  const { id, role } = session.data;
  if (roles && !roles.includes(role)) {
    return (
      <Notice title="No tienes acceso a esta sección">
        <Link className="text-primary underline" to="/panel">Volver a mi panel</Link>
      </Notice>
    );
  }
  return <Fragment key={`${id}:${role}`}>{children(role)}</Fragment>;
}

function Workspace({ role }: { role: Role }) {
  const { state } = useLocation();
  const returnTo: unknown = state?.returnTo;
  if (typeof returnTo === 'string') {
    const path = returnTo.split(/[?#]/, 1)[0].replace(/\/+$/, '').toLowerCase();
    const routes: [string, readonly Role[]][] = Object.entries(privateRoutes);
    if (routes.some(([route, roles]) => route === path && roles.includes(role))) {
      return <Navigate to={returnTo} replace />;
    }
  }
  return role === 'admin' ? <AdminPage /> : <AgendaPage role={role} />;
}

function LegacyService() {
  const { id } = useParams();
  return <Navigate to={id === 'agendar' || id === 'consultar' ? '/servicios' : '/conocenos'} replace />;
}

function LegacyAbout() {
  const { hash } = useLocation();
  return <Navigate to={hash === '#Preguntas' ? '/conocenos#preguntas-frecuentes' : '/conocenos'} replace />;
}

function ServicesRoute() {
  const { hash } = useLocation();
  const session = useSession();
  return hash === '#Contacto' ? <Navigate to="/contacto" replace /> : <ServicesPage role={session.data?.role} />;
}

function RecordsRoute() {
  const { state } = useLocation();
  const patientId = typeof state?.patientId === 'string' ? state.patientId : '';
  return <RecordsPage key={patientId} initialPatientId={patientId} />;
}

export default function App({ queryClient = defaultQueryClient }: { queryClient?: QueryClient } = {}) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route element={<PortalLayout />}>
            <Route index element={<Navigate to="/inicio" replace />} />
            <Route path="/inicio" element={<HomePage />} />
            <Route path="/conocenos" element={<AboutPage />} />
            <Route path="/servicios" element={<ServicesRoute />} />
            <Route path="/contacto" element={<ContactPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/activar/paciente" element={<ActivationPage role="patient" />} />
            <Route path="/activar/profesional" element={<ActivationPage role="clinician" />} />
            <Route path="/recuperar" element={<PasswordRequestPage />} />
            <Route path="/restablecer" element={<PasswordResetPage />} />
            <Route path="/panel" element={<Protected>{(role) => <Workspace role={role} />}</Protected>} />
            <Route path="/cuenta" element={<Protected roles={privateRoutes['/cuenta']}>{() => <AccountPage />}</Protected>} />
            <Route path="/admin" element={<Protected roles={privateRoutes['/admin']}>{() => <AdminPage />}</Protected>} />
            <Route path="/agenda" element={
              <Protected roles={privateRoutes['/agenda']}>
                {(role) => role !== 'admin' && <AgendaPage role={role} />}
              </Protected>
            } />
            <Route path="/expedientes" element={<Protected roles={privateRoutes['/expedientes']}>{() => <RecordsRoute />}</Protected>} />
            <Route path="/Info" element={<LegacyAbout />} />
            <Route path="/curriculum" element={<Navigate to="/conocenos" replace />} />
            <Route path="/portafolio" element={<Navigate to="/servicios" replace />} />
            <Route path="/proyecto/:id" element={<LegacyService />} />
            <Route path="/register" element={<Navigate to="/activar/paciente" replace />} />
            <Route path="/expediente" element={<Navigate to="/expedientes" replace />} />
            <Route path="/mostrarExpediente" element={<Navigate to="/expedientes" replace />} />
            <Route path="*" element={
              <Notice title="Página no encontrada">
                <Link className="text-primary underline" to="/inicio">Volver al inicio</Link>
              </Notice>
            } />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

const defaultQueryClient = makeQueryClient();
