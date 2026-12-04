import { useCallback, useState } from "react";
import { useWatch } from "react-hook-form";

import { Accounts } from "./accounts";
import type { Account } from "./admin-api";
import { useAssignmentForm } from "./assignment-form";
import { Assignments } from "./assignments";
import { Invitations } from "./invitations";

export function AdminPage() {
  const form = useAssignmentForm();
  const [patientId, clinicianId] = useWatch({ control: form.control, name: ["patientId", "clinicianId"] });
  const [directory, setDirectory] = useState(() => new Map<string, Account>());
  const rememberAccounts = useCallback((accounts: Account[]) => {
    if (!accounts.length) return;
    setDirectory((previous) => {
      const next = new Map(previous);
      for (const account of accounts) next.set(account.id, account);
      return next;
    });
  }, []);

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-6 sm:px-6">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Administración</h1>
        <p className="text-muted-foreground">
          Invita a las personas que aún no tienen cuenta. Una vez que activen su cuenta, elige al paciente y al profesional para crear su asignación clínica.
        </p>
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
          onAccountsLoaded={rememberAccounts}
        />
        <Accounts
          list="staff"
          selectedId={clinicianId}
          onSelect={(id) => form.setValue("clinicianId", id, { shouldDirty: true, shouldValidate: Boolean(id) })}
          onAccountsLoaded={rememberAccounts}
        />
      </div>
      <Invitations />
      <Assignments form={form} directory={directory} />
    </div>
  );
}
