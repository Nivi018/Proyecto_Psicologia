import { useWatch } from "react-hook-form";

import { Accounts } from "./accounts";
import { useAssignmentForm } from "./assignment-form";
import { Assignments } from "./assignments";
import { Invitations } from "./invitations";

export function AdminPage() {
  const form = useAssignmentForm();
  const [patientId, clinicianId] = useWatch({ control: form.control, name: ["patientId", "clinicianId"] });

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-6 sm:px-6">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Administración</h1>
        <p className="text-muted-foreground">Gestiona cuentas, invitaciones y asignaciones clínicas.</p>
        <nav aria-label="Secciones de administración" className="flex flex-wrap gap-x-4 gap-y-2 text-sm underline">
          <a href="#patients-heading">Pacientes</a>
          <a href="#staff-heading">Personal</a>
          <a href="#admin-invitations-heading">Invitaciones</a>
          <a href="#admin-assignments-heading">Asignaciones</a>
        </nav>
      </header>
      <div className="grid gap-6 lg:grid-cols-2">
        <Accounts
          list="patients"
          selectedId={patientId}
          onSelect={(id) => form.setValue("patientId", id, { shouldDirty: true, shouldValidate: Boolean(id) })}
        />
        <Accounts
          list="staff"
          selectedId={clinicianId}
          onSelect={(id) => form.setValue("clinicianId", id, { shouldDirty: true, shouldValidate: Boolean(id) })}
        />
      </div>
      <Invitations />
      <Assignments form={form} />
    </div>
  );
}
