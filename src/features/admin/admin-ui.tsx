import type { ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";

import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { adminError, maxOffset } from "./admin-api";

export function AdminBanner({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <Alert role={error ? "alert" : "status"} variant={error ? "destructive" : "default"}>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export function ListError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <AdminBanner error>
      <div className="flex flex-wrap items-center gap-2">
        <span>{adminError(error)}</span>
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          Reintentar carga
        </Button>
      </div>
    </AdminBanner>
  );
}

export function AdminPagination({
  label,
  offset,
  limit,
  hasMore,
  onChange,
}: {
  label: string;
  offset: number;
  limit: number;
  hasMore: boolean;
  onChange: (offset: number) => void;
}) {
  return (
    <nav aria-label={`Paginación de ${label}`} className="flex flex-wrap items-center gap-3">
      <Button type="button" size="sm" variant="outline" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
        Anterior
      </Button>
      <span role="status">Página {Math.floor(offset / limit) + 1}</span>
      <Button type="button" size="sm" variant="outline" disabled={!hasMore || offset + limit > maxOffset} onClick={() => onChange(offset + limit)}>
        Siguiente
      </Button>
    </nav>
  );
}

export function AdminField({
  id,
  label,
  registration,
  description,
  error,
  type = "text",
  required = true,
}: {
  id: string;
  label: string;
  registration: UseFormRegisterReturn;
  description?: string;
  error?: string;
  type?: "email" | "text";
  required?: boolean;
}) {
  const describedBy = [description && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        autoComplete="off"
        required={required}
        {...registration}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy || undefined}
      />
      {description && <p id={`${id}-help`} className="wrap-anywhere text-sm text-muted-foreground">{description}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

export function ConfirmRevocation({
  label,
  subject,
  description,
  pending,
  onConfirm,
}: {
  label: string;
  subject: string;
  description: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={pending} aria-label={`${label}: ${subject}`}>{label}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{label}: {subject}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>Confirmar revocación</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
