import { useEffect, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import type { Role } from "@/api/types";
import { Button } from "@/components/ui/button";

const publicLinks = [
  ["/inicio", "Inicio"],
  ["/conocenos", "Conócenos"],
  ["/servicios", "Servicios"],
  ["/contacto", "Contacto"],
] as const;

export function Layout({
  role,
  signOut,
  signingOut,
  signOutFailed,
  children,
}: {
  role: Role | undefined;
  signOut: () => void;
  signingOut: boolean;
  signOutFailed: boolean;
  children: ReactNode;
}) {
  const { hash, pathname } = useLocation();
  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }, [hash, pathname]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-3"
      >
        Saltar al contenido
      </a>
      <header className="bg-[#12483c] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-8">
          <Link to="/inicio" className="flex max-w-full items-center gap-3">
            <img
              src="/images/ITSL_1.png"
              alt=""
              width={633}
              height={257}
              className="h-auto w-24 shrink-0 rounded-sm bg-white p-1 sm:w-28"
            />
            <span className="font-semibold">Portal de Psicología</span>
          </Link>
          <nav
            aria-label="Portal"
            className="flex flex-wrap gap-x-4 gap-y-2 text-sm"
          >
            {publicLinks.map(([path, label]) => (
              <NavLink className={navClass} key={path} to={path}>
                {label}
              </NavLink>
            ))}
          </nav>
          <nav
            aria-label="Cuenta"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
          >
            {!role ? (
              <>
                <NavLink className={navClass} to="/login">
                  Iniciar sesión
                </NavLink>
                <NavLink className={navClass} to="/activar/paciente">
                  Activar cuenta
                </NavLink>
              </>
            ) : (
              <>
                {role === "admin" ? (
                  <NavLink className={navClass} to="/panel">
                    Administración
                  </NavLink>
                ) : (
                  <NavLink className={navClass} to="/panel">
                    Agenda
                  </NavLink>
                )}
                {role === "clinician" && (
                  <NavLink className={navClass} to="/expedientes">
                    Expedientes
                  </NavLink>
                )}
                <NavLink className={navClass} to="/cuenta">
                  Mi cuenta
                </NavLink>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={signOut}
                  disabled={signingOut}
                >
                  {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
                </Button>
              </>
            )}
          </nav>
          {signingOut && <span role="status" className="sr-only">Cerrando la sesión de este dispositivo…</span>}
          {signOutFailed && role && (
            <p role="alert" className="basis-full text-sm">
              No se pudo confirmar el cierre de sesión. Pulsa «Cerrar sesión» para volver a intentarlo.
            </p>
          )}
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="min-w-0 flex-1">
        {children}
      </main>
      <footer className="border-t bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
        Departamento de Psicología · Instituto Tecnológico Superior de Libres
      </footer>
    </div>
  );
}

function navClass({ isActive }: { isActive: boolean }) {
  return isActive
    ? "font-semibold underline underline-offset-4"
    : "hover:underline hover:underline-offset-4";
}
