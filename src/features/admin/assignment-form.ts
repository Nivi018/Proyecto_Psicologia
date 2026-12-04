import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

const accountId = z.string().trim().max(128, "Usa un máximo de 128 caracteres.")
  .refine((value) => !value.includes("\0"), "Introduce un ID válido.");

const createSchema = z.object({
  patientId: z.string().trim().min(1, "Elige un paciente o indica su ID.").pipe(accountId),
  clinicianId: z.string().trim().min(1, "Elige un profesional o indica su ID.").pipe(accountId),
});

export const assignmentFiltersSchema = z.object({
  patientId: accountId,
  clinicianId: accountId,
  includeRevoked: z.boolean(),
});

export type CreateAssignmentValues = z.infer<typeof createSchema>;

export function useAssignmentForm() {
  return useForm({
    resolver: zodResolver(createSchema),
    defaultValues: { patientId: "", clinicianId: "" },
  });
}
