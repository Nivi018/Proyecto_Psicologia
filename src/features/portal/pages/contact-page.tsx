import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

const emailLimit = 254
const messageLimit = 500

const contactDemoSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Escribe un correo de ejemplo.")
    .max(emailLimit, `El correo debe tener hasta ${emailLimit} caracteres.`)
    .pipe(z.email("Usa un formato como prueba@example.com.")),
  message: z
    .string()
    .trim()
    .min(1, "Escribe un mensaje de ejemplo.")
    .max(messageLimit, `El mensaje debe tener hasta ${messageLimit} caracteres.`),
})

type ContactDemoValues = z.infer<typeof contactDemoSchema>

export function ContactPage() {
  const [validated, setValidated] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitSuccessful },
  } = useForm<ContactDemoValues>({
    resolver: zodResolver(contactDemoSchema),
    defaultValues: { email: "", message: "" },
  })

  useEffect(() => {
    if (isSubmitSuccessful) {
      reset()
    }
  }, [isSubmitSuccessful, reset])

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Contacto</h1>
        <p className="max-w-prose text-lg leading-relaxed text-muted-foreground">
          Los canales oficiales de contacto están pendientes de confirmación.
        </p>
      </header>

      <Card className="max-w-2xl">
        <CardContent className="space-y-5">
          <h2 id="portal-contact-demo-title" className="text-2xl font-semibold tracking-tight">
            Formulario de demostración
          </h2>
          <p id="portal-contact-demo-notice" className="rounded-lg border bg-muted p-4 leading-relaxed">
            Usa solo datos ficticios. Evita incluir información personal, datos de salud
            u otros datos sensibles. Esta prueba valida los campos en tu navegador y
            no envía ni guarda ningún dato.
          </p>

          <form
            aria-labelledby="portal-contact-demo-title"
            aria-describedby="portal-contact-demo-notice"
            autoComplete="off"
            noValidate
            onChange={() => setValidated(false)}
            onSubmit={handleSubmit(
              () => setValidated(true),
              () => setValidated(false),
            )}
            className="space-y-5"
          >
            <div className="space-y-2">
              <Label htmlFor="portal-demo-email">Correo de ejemplo (obligatorio)</Label>
              <Input
                {...register("email")}
                id="portal-demo-email"
                type="email"
                required
                maxLength={emailLimit}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "portal-demo-email-hint portal-demo-email-error" : "portal-demo-email-hint"}
                className="min-h-11 border-muted-foreground/80 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-invalid:border-destructive md:text-base"
              />
              <p id="portal-demo-email-hint" className="text-sm text-muted-foreground">
                Usa una dirección ficticia, por ejemplo, prueba@example.com.
              </p>
              {errors.email && (
                <p id="portal-demo-email-error" className="text-sm font-medium">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="portal-demo-message">Mensaje de ejemplo (obligatorio)</Label>
              <Textarea
                {...register("message")}
                id="portal-demo-message"
                required
                rows={4}
                maxLength={messageLimit}
                aria-invalid={Boolean(errors.message)}
                aria-describedby={errors.message ? "portal-demo-message-hint portal-demo-message-error" : "portal-demo-message-hint"}
                className="min-h-28 border-muted-foreground/80 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-invalid:border-destructive md:text-base"
              />
              <p id="portal-demo-message-hint" className="text-sm text-muted-foreground">
                Hasta {messageLimit} caracteres. No incluyas información personal.
              </p>
              {errors.message && (
                <p id="portal-demo-message-error" className="text-sm font-medium">
                  {errors.message.message}
                </p>
              )}
            </div>

            <Button
              type="submit"
              className="min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Validar demostración
            </Button>
            <div role="status" className="font-medium">
              {validated && "Validación completa. No se envió ni se guardó ningún mensaje."}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
