import { Link } from "react-router-dom"

import instituteLogo from "@/assets/ITSL_1.png"
import counselling from "@/assets/beneficiosterapia.png"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

const benefits = [
  {
    title: "Afrontar el estrés académico",
    description: "Identificar qué te preocupa y explorar formas de manejar la presión de los estudios.",
  },
  {
    title: "Adaptarte a la vida universitaria",
    description: "Reflexionar sobre los cambios en tu vida diaria y las relaciones que construyes en el Instituto.",
  },
  {
    title: "Desarrollar hábitos de autocuidado",
    description: "Reconocer tus necesidades y practicar estrategias que favorezcan tu bienestar emocional.",
  },
]

export function HomePage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <header className="grid gap-6 rounded-2xl bg-[#eef5f6] p-5 text-[#17343f] sm:gap-8 sm:p-8 md:grid-cols-2 md:items-center lg:p-10">
        <div className="space-y-5">
          <img
            src={instituteLogo}
            alt="Instituto Tecnológico Superior de Libres"
            width={633}
            height={257}
            className="h-auto w-56 max-w-full"
          />
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
            Departamento de Psicología
          </h1>
          <p className="max-w-prose text-base leading-relaxed sm:text-lg">
            Cuidar tu salud mental también es parte de la vida universitaria. Conoce el
            espacio de orientación y acompañamiento para la comunidad estudiantil.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              className={buttonVariants({
                className: "min-h-11 bg-[#326273] text-white hover:bg-[#254c5a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#17343f]",
              })}
              to="/servicios"
            >
              Ver servicios
            </Link>
            <Link
              className="inline-flex min-h-11 items-center rounded-sm px-2 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
              to="/conocenos"
            >
              Conoce el Departamento
            </Link>
          </div>
        </div>
        <img
          src={counselling}
          alt=""
          width={626}
          height={417}
          className="aspect-[3/2] h-auto w-full rounded-xl object-cover"
        />
      </header>

      <section aria-labelledby="portal-benefits-title" className="mt-10 space-y-5 sm:mt-14">
        <h2 id="portal-benefits-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
          ¿En qué puede ayudarte el acompañamiento psicológico?
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {benefits.map(({ title, description }) => (
            <li key={title}>
              <Card className="h-full">
                <CardContent className="space-y-2">
                  <h3 className="text-lg font-semibold">{title}</h3>
                  <p className="leading-relaxed text-muted-foreground">{description}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
