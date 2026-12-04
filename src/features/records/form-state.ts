import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { ClinicalFields } from './api';

export const maxNoteLength = 4_000;
export const maxSessionCount = 2_147_483_647;
const note = z.string().max(maxNoteLength, 'Escribe hasta 4000 caracteres.')
  .refine((value) => !value.includes('\0'), 'El texto contiene un carácter no válido.');

const recordFormSchema = z.object({
  sessionCount: z.number({ error: 'Escribe el número de sesiones.' }).int('Escribe un número entero de sesiones.')
    .min(0, 'El número de sesiones no puede ser negativo.')
    .max(maxSessionCount, 'El número de sesiones es demasiado alto.'),
  consultationReason: note,
  triggers: note,
  orientationPlan: note,
  followUp: note,
});

export type RecordFormValues = z.infer<typeof recordFormSchema>;

export function recordFormValues(fields?: ClinicalFields): RecordFormValues {
  return {
    sessionCount: fields?.sessionCount ?? 0,
    consultationReason: fields?.consultationReason ?? '',
    triggers: fields?.triggers ?? '',
    orientationPlan: fields?.orientationPlan ?? '',
    followUp: fields?.followUp ?? '',
  };
}

export function clinicalFields(values: RecordFormValues): ClinicalFields {
  return {
    sessionCount: values.sessionCount,
    consultationReason: values.consultationReason || null,
    triggers: values.triggers || null,
    orientationPlan: values.orientationPlan || null,
    followUp: values.followUp || null,
  };
}

export function useRecordForm() {
  return useForm({ resolver: zodResolver(recordFormSchema), defaultValues: recordFormValues() });
}
