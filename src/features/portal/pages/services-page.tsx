import { Link } from "react-router-dom"

import type { Role } from "@/api/types"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export function ServicesPage({ role }: { role: Role | undefined }) {
  const accessLabel = role === "admin" ? "Ir a administración" : role ? "Ir a mi agenda" : "Iniciar sesión"
  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 px-4 py-8 sm:space-y-10 sm:px-6 sm:py-12 lg:px-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Servicios</h1>
        <p className="max-w-prose text-lg leading-relaxed text-muted-foreground">
          El Departamento de Psicología brinda orientación y acompañamiento a la
          comunidad estudiantil. Aquí puedes conocer cómo funciona la agenda del portal.
        </p>
      </header>

      <section aria-labelledby="portal-appointments-title" className="space-y-4">
        <h2 id="portal-appointments-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Agenda de citas
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          <li>
            <Card className="h-full">
              <CardContent className="space-y-2">
                <h3 className="text-lg font-semibold">Solicitar una cita</h3>
                <p className="leading-relaxed text-muted-foreground">
                  Si tienes una cuenta habilitada y un profesional asignado,
                  puedes proponer una fecha y hora en la agenda. Tu profesional confirma la cita.
                </p>
              </CardContent>
            </Card>
          </li>
          <li>
            <Card className="h-full">
              <CardContent className="space-y-2">
                <h3 className="text-lg font-semibold">Consultar tus citas</h3>
                <p className="leading-relaxed text-muted-foreground">
                  Ingresa a tu cuenta para revisar la fecha, la hora y el estado
                  de tus solicitudes.
                </p>
              </CardContent>
            </Card>
          </li>
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            className={buttonVariants({
              className: "min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
            })}
            to={role ? "/panel" : "/login"}
          >
            {accessLabel}
          </Link>
          <Link
            className="inline-flex min-h-11 items-center rounded-sm px-2 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            to="/conocenos#preguntas-frecuentes"
          >
            Ver preguntas frecuentes
          </Link>
        </div>
      </section>
    </div>
  )
}
