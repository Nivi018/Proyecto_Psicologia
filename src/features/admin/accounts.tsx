import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { accountLabel, adminError, type Account, pageSize, useAdminList } from "./admin-api";
import { AdminBanner, AdminPagination, ConfirmRevocation, ListError } from "./admin-ui";

const roleLabels = {
  patient: "Paciente",
  clinician: "Profesional clínico",
  admin: "Administrador técnico",
};

function normalizeSearch(value: string) {
  return value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function Accounts({
  list,
  selectedId,
  onSelect,
  onAccountsLoaded,
}: {
  list: "patients" | "staff";
  selectedId?: string;
  onSelect: (id: string) => void;
  onAccountsLoaded: (accounts: Account[]) => void;
}) {
  const label = list === "patients" ? "pacientes" : "personal";
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState("");
  const accounts = useAdminList<Account>(list, offset);
  const items = accounts.isSuccess ? accounts.data.items : undefined;
  useEffect(() => {
    if (items) onAccountsLoaded(items);
  }, [items, onAccountsLoaded]);

  const revokeSessions = useMutation({
    mutationFn: async (id: string) => {
      await api(`/admin/staff/${encodeURIComponent(id)}/sessions`, { method: "DELETE" });
    },
    retry: false,
  });

  const term = normalizeSearch(search);
  const visibleAccounts = items?.filter((account) =>
    [account.givenName + " " + account.familyName, account.email, account.controlNumber ?? "", account.id]
      .some((value) => normalizeSearch(value).includes(term)),
  );

  return (
    <section aria-labelledby={`${list}-heading`} className="grid content-start gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${list}-heading`} className="text-xl font-semibold">{list === "patients" ? "Pacientes" : "Personal"}</h2>
        <Button type="button" size="sm" variant="outline" disabled={accounts.isFetching} onClick={() => void accounts.refetch()}>
          {accounts.isFetching ? `Actualizando ${label}…` : `Actualizar ${label}`}
        </Button>
      </div>
      <div className="grid max-w-md gap-1.5">
        <Label htmlFor={`${list}-search`}>Buscar {label} en esta página</Label>
        <Input
          id={`${list}-search`}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-describedby={`${list}-search-help`}
        />
        <p id={`${list}-search-help`} className="text-sm text-muted-foreground">
          Por nombre, correo, número de control o ID de cuenta. Cambia de página para buscar en otras cuentas.
        </p>
      </div>
      {revokeSessions.isPending && <AdminBanner>Revocando las sesiones del profesional…</AdminBanner>}
      {revokeSessions.isSuccess && (
        <AdminBanner>Sesiones del profesional revocadas. Tendrá que volver a iniciar sesión.</AdminBanner>
      )}
      {revokeSessions.isError && (
        <AdminBanner error>
          {adminError(revokeSessions.error, { 404: "No se encontró la cuenta del profesional." })}
        </AdminBanner>
      )}
      {accounts.isError ? (
        <ListError error={accounts.error} retry={() => { void accounts.refetch(); }} />
      ) : accounts.data ? (
        <>
          {visibleAccounts?.length ? (
            <ul className="divide-y rounded-md border">
              {visibleAccounts.map((account) => {
                const name = `${account.givenName} ${account.familyName}`;
                const selected = account.id === selectedId;
                return (
                  <li key={account.id} className="grid gap-2 p-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{name}</p>
                      <p className="break-words text-sm text-muted-foreground">{account.email}</p>
                      <p className="text-sm text-muted-foreground">
                        {roleLabels[account.role]}{account.controlNumber && ` · Control: ${account.controlNumber}`}
                      </p>
                      <p className="wrap-anywhere text-sm text-muted-foreground">ID de cuenta: {account.id}</p>
                    </div>
                    {account.role !== "admin" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Elegir para asignación: ${accountLabel(account)}`}
                          aria-pressed={selected}
                          onClick={() => onSelect(selected ? "" : account.id)}
                        >
                          {selected ? "Elegida para asignación" : "Elegir para asignación"}
                        </Button>
                        {selected && <a className="text-sm underline" href="#crear-asignacion">Ir a crear asignación</a>}
                        {account.role === "clinician" && (
                          <ConfirmRevocation
                            label="Revocar sesiones"
                            subject={accountLabel(account)}
                            description="Se cerrarán todas las sesiones de este profesional y tendrá que volver a iniciar sesión."
                            pending={revokeSessions.isPending}
                            onConfirm={() => revokeSessions.mutate(account.id)}
                          />
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {accounts.data.items.length
                ? "No hay coincidencias en esta página."
                : "No hay cuentas en esta página."}
            </p>
          )}
        </>
      ) : <p role="status">Cargando {label}…</p>}
      <AdminPagination
        label={label}
        offset={accounts.data?.offset ?? offset}
        limit={accounts.data?.limit ?? pageSize}
        hasMore={!accounts.isError && Boolean(accounts.data?.hasMore)}
        onChange={setOffset}
      />
    </section>
  );
}
