import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { X } from 'lucide-react';
import { ENVIRONMENT_OPTIONS } from '@/modules/inventory/constants';
import { getZoneDefaultColor, ZONE_TYPE_LIST } from '@/modules/zones/constants';
import { zoneFormSchema, type ZoneFormValues } from '@/modules/zones/schemas/zone';
import type { SaveZonePayload } from '@/modules/zones/services/zonesApi';
import type { ZoneDetailDto } from '@/modules/zones/types';

interface ZoneFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialData?: ZoneDetailDto | null;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (payload: SaveZonePayload) => Promise<void>;
}

function toDefaults(initial?: ZoneDetailDto | null): ZoneFormValues {
  if (!initial) {
    return {
      name: '',
      zone_type: 'application',
      environment: 'production',
      description: '',
      color: getZoneDefaultColor('application'),
    };
  }
  return {
    name: initial.name,
    zone_type: initial.zone_type,
    environment: initial.environment,
    description: initial.description ?? '',
    color: initial.color ?? getZoneDefaultColor(initial.zone_type),
  };
}

export function ZoneFormModal({
  isOpen,
  mode,
  initialData,
  isSubmitting = false,
  onClose,
  onSubmit,
}: ZoneFormModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingEditPayload, setPendingEditPayload] = useState<SaveZonePayload | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ZoneFormValues>({
    resolver: zodResolver(zoneFormSchema),
    defaultValues: toDefaults(initialData),
  });

  const watchedZoneType = watch('zone_type');

  useEffect(() => {
    if (isOpen) {
      setServerError(null);
      setConfirmDiscard(false);
      setPendingEditPayload(null);
      reset(toDefaults(initialData));
    }
  }, [isOpen, initialData, reset]);

  if (!isOpen) return null;

  const handleRequestClose = () => {
    if (mode === 'edit' && isDirty && !confirmDiscard) {
      setPendingEditPayload(null);
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    setPendingEditPayload(null);
    onClose();
  };

  const handleConfirmEditSave = async () => {
    if (!pendingEditPayload) return;
    setServerError(null);
    try {
      await onSubmit(pendingEditPayload);
      setPendingEditPayload(null);
      setConfirmDiscard(false);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Failed to save zone.');
      setPendingEditPayload(null);
    }
  };

  const handleValid = async (values: ZoneFormValues) => {
    setServerError(null);
    const payload: SaveZonePayload = {
      name: values.name.trim(),
      zone_type: values.zone_type,
      environment: values.environment ?? 'unspecified',
      description: values.description?.trim() || null,
      color: values.color?.trim() || getZoneDefaultColor(values.zone_type),
    };
    if (mode === 'edit') {
      setConfirmDiscard(false);
      setPendingEditPayload(payload);
      return;
    }
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Failed to save zone.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? 'Create Zone' : 'Edit Zone'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex w-full max-w-lg flex-col rounded-xl border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            {mode === 'create' ? 'Create Infrastructure Zone' : 'Edit Zone'}
          </h2>
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="Close zone form"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(handleValid)(e)} className="space-y-4 p-5">
          {serverError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {serverError}
            </div>
          ) : null}

          <div>
            <label htmlFor="zone-name" className="block text-xs font-medium text-foreground">
              Zone Name *
            </label>
            <input
              id="zone-name"
              type="text"
              placeholder="e.g. Production Database Zone"
              {...register('name')}
              className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
            {errors.name ? (
              <p className="mt-1 text-[11px] text-destructive">{errors.name.message}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="zone-type" className="block text-xs font-medium text-foreground">
                Zone Type *
              </label>
              <select
                id="zone-type"
                {...register('zone_type', {
                  onChange: (e) => {
                    if (mode === 'create') {
                      setValue('color', getZoneDefaultColor(e.target.value));
                    }
                  },
                })}
                className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
              >
                {ZONE_TYPE_LIST.map((zt) => (
                  <option key={zt.value} value={zt.value}>
                    {zt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="zone-env" className="block text-xs font-medium text-foreground">
                Environment *
              </label>
              <select
                id="zone-env"
                {...register('environment')}
                className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
              >
                {ENVIRONMENT_OPTIONS.map((env) => (
                  <option key={env.value} value={env.value}>
                    {env.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="zone-color" className="block text-xs font-medium text-foreground">
              Preferred Visualization Color
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                id="zone-color"
                type="color"
                {...register('color')}
                className="h-8 w-14 cursor-pointer rounded border border-border bg-background p-0.5"
              />
              <button
                type="button"
                onClick={() => setValue('color', getZoneDefaultColor(watchedZoneType))}
                className="rounded border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted"
              >
                Reset to Type Default
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="zone-desc" className="block text-xs font-medium text-foreground">
              Description
            </label>
            <textarea
              id="zone-desc"
              rows={3}
              placeholder="Optional documentation notes for this logical zone"
              {...register('description')}
              className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
            {confirmDiscard ? (
              <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <span className="font-medium">Discard unsaved changes?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="rounded-md border border-border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Keep Editing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDiscard(false);
                      onClose();
                    }}
                    className="rounded-md bg-destructive px-3 py-1 text-xs font-medium text-white hover:bg-destructive/90"
                  >
                    Discard Changes
                  </button>
                </div>
              </div>
            ) : pendingEditPayload ? (
              <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                <span className="font-medium">
                  Confirm saving changes to <strong>{pendingEditPayload.name}</strong>?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingEditPayload(null)}
                    disabled={isSubmitting}
                    className="rounded-md border border-border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmEditSave()}
                    disabled={isSubmitting}
                    className="rounded-md bg-primary px-3.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {isSubmitting ? 'Saving...' : 'Confirm Save'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleRequestClose}
                  className="rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : mode === 'create' ? 'Create Zone' : 'Save Changes'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
