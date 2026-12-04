import { useId } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { clinicalNoteFields } from './api';
import { maxNoteLength, maxSessionCount, type RecordFormValues } from './form-state';

export function RecordFields({
  form,
  readOnly,
}: {
  form: UseFormReturn<RecordFormValues>;
  readOnly?: boolean;
}) {
  const id = useId();
  const { register, formState: { errors } } = form;
  const countId = `${id}-sessionCount`;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={countId}>Número de sesiones</Label>
        <Input
          id={countId}
          type="number"
          min={0}
          max={maxSessionCount}
          step={1}
          readOnly={readOnly}
          aria-invalid={Boolean(errors.sessionCount)}
          aria-describedby={`${countId}-help${errors.sessionCount ? ` ${countId}-error` : ''}`}
          {...register('sessionCount', { valueAsNumber: true })}
        />
        <p id={`${countId}-help`} className="text-sm text-muted-foreground">
          Recuento del expediente. Cambiarlo no modifica las citas de la agenda.
        </p>
        {errors.sessionCount && (
          <p id={`${countId}-error`} className="text-sm text-destructive">{errors.sessionCount.message}</p>
        )}
      </div>
      {clinicalNoteFields.map(([name, label]) => {
        const fieldId = `${id}-${name}`;
        const error = errors[name];
        return (
          <div className="space-y-2" key={name}>
            <Label htmlFor={fieldId}>{label}</Label>
            <Textarea
              id={fieldId}
              rows={4}
              maxLength={maxNoteLength}
              readOnly={readOnly}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${fieldId}-error` : undefined}
              {...register(name)}
            />
            {error && <p id={`${fieldId}-error`} className="text-sm text-destructive">{error.message}</p>}
          </div>
        );
      })}
    </div>
  );
}
