import { useEffect, useRef } from "react"
import { Link, useLocation } from "react-router-dom"

import { Card, CardContent } from "@/components/ui/card"

export function AboutPage() {
  const { hash, key } = useLocation()
  const faqHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (hash === "#preguntas-frecuentes" && faqHeading.current) {
      faqHeading.current.focus({ preventScroll: true })
      faqHeading.current.scrollIntoView({ block: "start" })
    }
  }, [hash, key])

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 px-4 py-8 sm:space-y-10 sm:px-6 sm:py-12 lg:px-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Conócenos</h1>
        <p className="max-w-prose text-lg leading-relaxed text-muted-foreground">
          El Departamento de Psicología del Instituto Tecnológico Superior de Libres
          se enfoca en el bienestar emocional de la comunidad estudiantil.
        </p>
      </header>

      <section aria-labelledby="portal-approach-title">
        <Card>
          <CardContent className="space-y-3">
            <h2 id="portal-approach-title" className="text-2xl font-semibold tracking-tight">
              Nuestro enfoque
            </h2>
            <p className="max-w-prose leading-relaxed text-muted-foreground">
              La orientación psicológica ofrece un espacio de escucha para reflexionar
              sobre preocupaciones y desarrollar estrategias frente a los retos
              personales y académicos de la vida universitaria.
            </p>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="preguntas-frecuentes" className="space-y-4">
        <h2
          id="preguntas-frecuentes"
          ref={faqHeading}
          tabIndex={-1}
          className="scroll-mt-32 rounded-sm text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary sm:text-3xl"
        >
          Preguntas frecuentes
        </h2>
        <div className="divide-y rounded-xl border bg-card text-card-foreground">
          <details className="px-4 sm:px-6">
            <summary className="min-h-11 cursor-pointer rounded-sm py-3 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              ¿A quién se dirige el Departamento de Psicología?
            </summary>
            <p className="max-w-prose pb-4 leading-relaxed text-muted-foreground">
              El Departamento se enfoca en acompañar a la comunidad estudiantil del
              Instituto Tecnológico Superior de Libres.
            </p>
          </details>
          <details className="px-4 sm:px-6">
            <summary className="min-h-11 cursor-pointer rounded-sm py-3 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              ¿Cómo consulto o solicito una cita?
            </summary>
            <p className="max-w-prose pb-4 leading-relaxed text-muted-foreground">
              En la sección de{" "}
              <Link className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary" to="/servicios">
                Servicios
              </Link>{" "}
              encontrarás información sobre la agenda y el acceso con una cuenta habilitada.
            </p>
          </details>
          <details className="px-4 sm:px-6">
            <summary className="min-h-11 cursor-pointer rounded-sm py-3 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              ¿El formulario de contacto llega al Departamento?
            </summary>
            <p className="max-w-prose pb-4 leading-relaxed text-muted-foreground">
              El{" "}
              <Link className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary" to="/contacto">
                formulario de contacto
              </Link>{" "}
              es una demostración. No se envían mensajes ni se guardan los datos.
            </p>
          </details>
        </div>
      </section>
    </div>
  )
}
