import { useCallback, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { api } from "@/api/client";
import { Button } from "@/components/ui/button";

import { adminError, formatAdminDate } from "./admin-api";
import { AdminBanner, AdminField } from "./admin-ui";

const email = z.string().trim().max(254, "Usa un máximo de 254 caracteres.").email("Introduce un correo válido.");
const staffSchema = z.object({ email });
const patientSchema = staffSchema.extend({
  controlNumber: z.string().trim().min(1, "Introduce el número de control.").max(100, "Usa un máximo de 100 caracteres."),
});
type PatientInvitation = { token: string; expiresAt: string };

function PatientInvitationForm() {
  const card = useRef<HTMLDivElement>(null);
  const focusDismiss = useCallback((button: HTMLButtonElement | null) => {
    button?.focus();
  }, []);
  const [invitation, setInvitation] = useState<PatientInvitation | null>(null);
  const [copyFeedback, setCopyFeedback] = useState("");
  const form = useForm({
    resolver: zodResolver(patientSchema),
    defaultValues: { email: "", controlNumber: "" },
  });
  const issue = useMutation({
    mutationFn: async (body: z.infer<typeof patientSchema>) => {
      const { token, expiresAt } = await api<PatientInvitation>("/admin/patient-invitations", { method: "POST", body });
      setInvitation({ token, expiresAt });
    },
    onSuccess: () => form.reset(),
    retry: false,
  });
  const { errors } = form.formState;

  async function copyCode(token: string) {
    try {
      await navigator.clipboard.writeText(token);
      setCopyFeedback("Código copiado.");
    } catch {
      setCopyFeedback("No se pudo copiar automáticamente. Selecciona el código y cópialo.");
    }
  }

  return (
    <div ref={card} tabIndex={-1} aria-labelledby="patient-invite-heading" className="grid content-start gap-3 rounded-lg border p-4">
      <h3 id="patient-invite-heading" className="font-semibold">Invitar paciente</h3>
      <p className="text-sm text-muted-foreground">El paciente usará el mismo correo y número de control para registrarse.</p>
      {invitation ? (
        <>
          <AdminBanner>
            <p>Invitación creada. El código aparece una sola vez. Compártelo por un canal privado antes de cerrarlo.</p>
            <p>Indica al paciente que abra «Activar cuenta de paciente» y use el correo y el número de control de la invitación. Cuando active su cuenta, búscalo en Pacientes para asignarle un profesional.</p>
            <p>Vence: <time dateTime={invitation.expiresAt}>{formatAdminDate(invitation.expiresAt)}</time>.</p>
          </AdminBanner>
          <code aria-label="Código de invitación de paciente" className="select-all break-all rounded-md bg-muted p-3 text-sm">
            {invitation.token}
          </code>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void copyCode(invitation.token)}>Copiar código</Button>
            <Button ref={focusDismiss} variant="outline" type="button" onClick={() => {
              setInvitation(null);
              setCopyFeedback("");
              card.current?.focus();
            }}>
              Ocultar código de invitación
            </Button>
          </div>
          {copyFeedback && <p role="status" className="text-sm">{copyFeedback}</p>}
        </>
      ) : (
        <form className="grid gap-3" noValidate onSubmit={form.handleSubmit((values) => issue.mutate(values))}>
          <fieldset disabled={issue.isPending} className="grid gap-3">
            <AdminField id="patient-invite-email" label="Correo del paciente" type="email" registration={form.register("email")} error={errors.email?.message} />
            <AdminField id="patient-invite-control" label="Número de control del paciente" registration={form.register("controlNumber")} error={errors.controlNumber?.message} />
            <Button type="submit">{issue.isPending ? "Creando invitación…" : "Crear invitación de paciente"}</Button>
          </fieldset>
          {issue.isError && <AdminBanner error>{adminError(issue.error)}</AdminBanner>}
        </form>
      )}
    </div>
  );
}

function StaffInvitationForm() {
  const form = useForm({
    resolver: zodResolver(staffSchema),
    defaultValues: { email: "" },
  });
  const issue = useMutation({
    mutationFn: async (body: z.infer<typeof staffSchema>) => {
      const { expiresAt } = await api<{ expiresAt: string }>("/admin/staff", { method: "POST", body });
      return { expiresAt };
    },
    onSuccess: () => form.reset(),
    retry: false,
  });

  return (
    <div className="grid content-start gap-3 rounded-lg border p-4">
      <h3 className="font-semibold">Invitar profesional clínico</h3>
      <p className="text-sm text-muted-foreground">La invitación se entrega por el canal privado configurado para el personal.</p>
      <form className="grid gap-3" noValidate onSubmit={form.handleSubmit((values) => issue.mutate(values))}>
        <fieldset disabled={issue.isPending} className="grid gap-3">
          <AdminField id="staff-invite-email" label="Correo del profesional" type="email" registration={form.register("email")} error={form.formState.errors.email?.message} />
          <Button type="submit">{issue.isPending ? "Enviando invitación…" : "Invitar profesional"}</Button>
        </fieldset>
        {issue.isSuccess && (
          <AdminBanner>
            Invitación de profesional entregada al canal privado. Cuando el profesional active su cuenta, búscalo en Personal para crear asignaciones.
            {issue.data.expiresAt && (
              <p>Vence: <time dateTime={issue.data.expiresAt}>{formatAdminDate(issue.data.expiresAt)}</time>.</p>
            )}
          </AdminBanner>
        )}
        {issue.isError && (
          <AdminBanner error>{adminError(issue.error, { 503: "El canal privado de invitaciones del personal no está disponible." })}</AdminBanner>
        )}
      </form>
    </div>
  );
}

export function Invitations() {
  return (
    <section aria-labelledby="admin-invitations-heading" className="grid gap-4">
      <h2 id="admin-invitations-heading" className="text-xl font-semibold">Invitaciones</h2>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <PatientInvitationForm />
        <StaffInvitationForm />
      </div>
    </section>
  );
}
