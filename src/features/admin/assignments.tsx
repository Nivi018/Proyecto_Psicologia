import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { z } from "zod";

import { api, ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";

import {
  adminError, assignmentPerson, type Account, type Assignment, assignmentsKey, formatAdminDate, pageSize, useAdminList,
} from "./admin-api";
import { AdminBanner, AdminField, AdminPagination, ConfirmRevocation, ListError } from "./admin-ui";
import { assignmentFiltersSchema, type CreateAssignmentValues } from "./assignment-form";

const emptyFilters: z.infer<typeof assignmentFiltersSchema> = { patientId: "", clinicianId: "", includeRevoked: false };
type Directory = ReadonlyMap<string, Account>;

function CreateAssignment({ form, directory }: { form: UseFormReturn<CreateAssignmentValues>; directory: Directory }) {
  const queryClient = useQueryClient();
  const [patientId, clinicianId] = useWatch({ control: form.control, name: ["patientId", "clinicianId"] });
  const create = useMutation({
    mutationFn: async (body: CreateAssignmentValues) => {
      await api("/admin/assignments", { method: "POST", body });
    },
    onSuccess: (_, { patientId, clinicianId }) => {
      const current = form.getValues();
      if (current.patientId.trim() === patientId && current.clinicianId.trim() === clinicianId) {
        form.reset();
      }
      return queryClient.invalidateQueries({ queryKey: assignmentsKey });
    },
    retry: false,
  });
  const { errors } = form.formState;

  return (
    <div className="grid gap-3 rounded-lg border p-4" id="crear-asignacion" tabIndex={-1}>
      <h3 className="font-semibold">Crear asignación</h3>
      <p className="text-sm text-muted-foreground">
        Elige las cuentas en <a className="underline" href="#patients-heading">Pacientes</a> y{" "}
        <a className="underline" href="#staff-heading">Personal</a> o introduce sus ID de cuenta. Verifica a ambas personas antes de asignarlas: el profesional recibirá acceso clínico al paciente.
      </p>
      <form className="grid gap-3" noValidate onSubmit={form.handleSubmit((values) => create.mutate(values))}>
        <fieldset disabled={create.isPending} className="grid gap-3 sm:grid-cols-2">
          <AdminField
            id="assign-patient"
            label="ID de cuenta del paciente"
            registration={form.register("patientId")}
            description={patientId.trim() ? assignmentPerson(directory, patientId.trim(), "patient") : undefined}
            error={errors.patientId?.message}
          />
          <AdminField
            id="assign-clinician"
            label="ID de cuenta del profesional"
            registration={form.register("clinicianId")}
            description={clinicianId.trim() ? assignmentPerson(directory, clinicianId.trim(), "clinician") : undefined}
            error={errors.clinicianId?.message}
          />
          <Button type="submit" className="justify-self-start">{create.isPending ? "Creando asignación…" : "Crear asignación"}</Button>
        </fieldset>
        {create.isSuccess && (
          <AdminBanner>
            Asignación creada. El paciente ya puede solicitar citas con este profesional. Puedes revisar la asignación en la lista.
          </AdminBanner>
        )}
        {create.isError && (
          <AdminBanner error>
            {adminError(create.error, {
              404: "No se encontró el paciente o el profesional. Revisa los ID de cuenta.",
              409: "Ya existe una asignación vigente para este paciente y profesional.",
            })}
          </AdminBanner>
        )}
      </form>
    </div>
  );
}

function AssignmentList({ directory }: { directory: Directory }) {
  const [offset, setOffset] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const form = useForm({ resolver: zodResolver(assignmentFiltersSchema), defaultValues: emptyFilters });
  const assignments = useAdminList<Assignment>("assignments", offset, {
    ...(filters.patientId && { patientId: filters.patientId }),
    ...(filters.clinicianId && { clinicianId: filters.clinicianId }),
    includeRevoked: String(filters.includeRevoked),
  });
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: async (id: string) => {
      await api(`/admin/assignments/${encodeURIComponent(id)}/revoke`, { method: "POST" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: assignmentsKey }),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 404) {
        return queryClient.invalidateQueries({ queryKey: assignmentsKey });
      }
    },
    retry: false,
  });

  function applyFilters(values: typeof emptyFilters) {
    setFilters(values);
    setOffset(0);
  }

  const { errors } = form.formState;

  return (
    <div className="grid gap-3">
      <h3 className="font-semibold">Consultar asignaciones</h3>
      <p className="text-sm text-muted-foreground">
        Si solo ves un ID, búscalo en Pacientes o Personal. El nombre aparecerá aquí al consultar la página de la cuenta.
      </p>
      <form noValidate className="grid gap-3" onSubmit={form.handleSubmit(applyFilters)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <AdminField id="filter-patient" label="Filtrar por ID de paciente" required={false} registration={form.register("patientId")} error={errors.patientId?.message} />
          <AdminField id="filter-clinician" label="Filtrar por ID de profesional" required={false} registration={form.register("clinicianId")} error={errors.clinicianId?.message} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" {...form.register("includeRevoked")} />
          Incluir asignaciones revocadas
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm">Aplicar filtros</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => {
            form.reset(emptyFilters);
            applyFilters(emptyFilters);
          }}>
            Limpiar filtros
          </Button>
        </div>
      </form>
      {revoke.isPending && <AdminBanner>Revocando la asignación…</AdminBanner>}
      {revoke.isSuccess && (
        <AdminBanner>Asignación revocada. Las citas que se cancelaron siguen en el historial de sus participantes.</AdminBanner>
      )}
      {revoke.isError && <AdminBanner error>{adminError(revoke.error, { 404: "No se encontró una asignación vigente." })}</AdminBanner>}
      {assignments.isError ? (
        <ListError error={assignments.error} retry={() => { void assignments.refetch(); }} />
      ) : assignments.data ? (
        assignments.data.items.length ? (
          <ul className="divide-y rounded-md border">
            {assignments.data.items.map((assignment) => {
              const patient = assignmentPerson(directory, assignment.patientId, "patient");
              const professional = assignmentPerson(directory, assignment.clinicianId, "clinician");
              return (
                <li key={assignment.id} className="grid gap-2 p-3">
                  <p className="font-medium">{assignment.revokedAt ? "Revocada" : "Vigente"}</p>
                  <dl className="grid gap-1 text-sm">
                    <div><dt className="inline font-medium">Paciente: </dt><dd className="inline wrap-anywhere">{patient}</dd></div>
                    <div><dt className="inline font-medium">Profesional: </dt><dd className="inline wrap-anywhere">{professional}</dd></div>
                    <div><dt className="inline font-medium">Asignada: </dt><dd className="inline"><time dateTime={assignment.assignedAt}>{formatAdminDate(assignment.assignedAt)}</time></dd></div>
                    {assignment.revokedAt && (
                      <div><dt className="inline font-medium">Revocada: </dt><dd className="inline"><time dateTime={assignment.revokedAt}>{formatAdminDate(assignment.revokedAt)}</time></dd></div>
                    )}
                  </dl>
                  {!assignment.revokedAt && (
                    <div>
                      <ConfirmRevocation
                        label="Revocar asignación"
                        subject={`paciente ${patient} y profesional ${professional}`}
                        description="El profesional perderá de inmediato el acceso clínico a este paciente. Se cancelarán sus citas solicitadas o confirmadas que aún no hayan terminado."
                        pending={revoke.isPending}
                        onConfirm={() => revoke.mutate(assignment.id)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : <p role="status" className="text-sm text-muted-foreground">No hay asignaciones en esta página con los filtros aplicados.</p>
      ) : <p role="status">Cargando asignaciones…</p>}
      <AdminPagination
        label="asignaciones"
        offset={assignments.data?.offset ?? offset}
        limit={assignments.data?.limit ?? pageSize}
        hasMore={!assignments.isError && Boolean(assignments.data?.hasMore)}
        onChange={setOffset}
      />
    </div>
  );
}

export function Assignments({ form, directory }: { form: UseFormReturn<CreateAssignmentValues>; directory: Directory }) {
  return (
    <section aria-labelledby="admin-assignments-heading" className="grid gap-4">
      <h2 id="admin-assignments-heading" className="text-xl font-semibold">Asignaciones clínicas</h2>
      <CreateAssignment form={form} directory={directory} />
      <AssignmentList directory={directory} />
    </section>
  );
}
