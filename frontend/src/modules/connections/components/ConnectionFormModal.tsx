import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useFieldArray, useForm } from 'react-hook-form';
import { AlertTriangle, CheckCircle2, ExternalLink, Plus, Trash2, X } from 'lucide-react';
import { formatConnectionPortsLabel, PROTOCOL_OPTIONS } from '@/modules/connections/constants';
import {
  connectionFormSchema,
  type ConnectionFormValues,
} from '@/modules/connections/schemas/connection';
import {
  listConnections,
  type SaveConnectionPayload,
} from '@/modules/connections/services/connectionsApi';
import type { ConnectionDetailDto } from '@/modules/connections/types';
import { listComponents } from '@/modules/inventory/services/componentsApi';

interface ConnectionFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialData?: ConnectionDetailDto | null;
  lockedEndpoints?: { sourceComponentId: string; destinationComponentId: string } | null;
  title?: string;
  submitLabel?: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (payload: SaveConnectionPayload) => Promise<void>;
  onSelectExisting?: (connectionId: string) => void;
}

function toDefaults(
  initial?: ConnectionDetailDto | null,
  locked?: { sourceComponentId: string; destinationComponentId: string } | null,
): ConnectionFormValues {
  if (initial) {
    return {
      name: initial.name ?? '',
      source_component_id: initial.source_component.id,
      destination_component_id: initial.destination_component.id,
      purpose: initial.purpose ?? '',
      description: initial.description ?? '',
      ports: initial.ports.map((p) => ({
        protocol: p.protocol,
        port: p.port != null ? String(p.port) : '',
        description: p.description ?? '',
      })),
    };
  }
  return {
    name: '',
    source_component_id: locked?.sourceComponentId ?? '',
    destination_component_id: locked?.destinationComponentId ?? '',
    purpose: '',
    description: '',
    ports: [{ protocol: 'tcp', port: '443', description: '' }],
  };
}

export function ConnectionFormModal({
  isOpen,
  mode,
  initialData,
  lockedEndpoints = null,
  title,
  submitLabel,
  isSubmitting = false,
  onClose,
  onSubmit,
  onSelectExisting,
}: ConnectionFormModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingEditPayload, setPendingEditPayload] = useState<SaveConnectionPayload | null>(null);

  const componentsQuery = useQuery({
    queryKey: ['components', 'connection-endpoints'],
    queryFn: () => listComponents({ status: 'active', page: 1, page_size: 100 }),
    enabled: isOpen,
  });

  const lockedSourceId = lockedEndpoints?.sourceComponentId?.trim() || '';
  const lockedDestId = lockedEndpoints?.destinationComponentId?.trim() || '';

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ConnectionFormValues>({
    resolver: zodResolver(connectionFormSchema),
    defaultValues: toDefaults(initialData, lockedEndpoints),
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'ports' });
  const watchedPorts = watch('ports') ?? [];
  const watchedSourceId = watch('source_component_id');
  const watchedDestId = watch('destination_component_id');

  const canCheckDuplicate =
    isOpen &&
    mode === 'create' &&
    Boolean(watchedSourceId) &&
    Boolean(watchedDestId) &&
    watchedSourceId !== watchedDestId;

  const duplicateCheckQuery = useQuery({
    queryKey: ['connections', 'duplicate-check', watchedSourceId, watchedDestId],
    queryFn: () =>
      listConnections({
        status: 'active',
        source_component_id: watchedSourceId,
        destination_component_id: watchedDestId,
        page: 1,
        page_size: 5,
      }),
    enabled: canCheckDuplicate,
  });

  const existingDuplicate = canCheckDuplicate
    ? (duplicateCheckQuery.data?.items ?? [])[0] ?? null
    : null;

  useEffect(() => {
    if (isOpen) {
      setServerError(null);
      setConfirmDiscard(false);
      setPendingEditPayload(null);
      reset(
        toDefaults(
          initialData,
          lockedSourceId || lockedDestId
            ? { sourceComponentId: lockedSourceId, destinationComponentId: lockedDestId }
            : null,
        ),
      );
    }
  }, [isOpen, initialData, lockedSourceId, lockedDestId, reset]);

  const activeComponents = componentsQuery.data?.items ?? [];

  // Re-apply pre-selected source/destination once component options finish loading so HTML <select> displays them
  useEffect(() => {
    if (!isOpen || activeComponents.length === 0) return;
    const targetSrc = initialData?.source_component.id ?? lockedSourceId;
    const targetDst = initialData?.destination_component.id ?? lockedDestId;
    if (targetSrc) {
      setValue('source_component_id', targetSrc, { shouldDirty: false });
    }
    if (targetDst) {
      setValue('destination_component_id', targetDst, { shouldDirty: false });
    }
  }, [isOpen, activeComponents.length, initialData, lockedSourceId, lockedDestId, setValue]);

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
      setServerError(err instanceof Error ? err.message : 'Failed to save connection.');
      setPendingEditPayload(null);
    }
  };

  const handleValid = async (values: ConnectionFormValues) => {
    setServerError(null);
    const payload: SaveConnectionPayload = {
      name: values.name?.trim() || null,
      source_component_id: values.source_component_id,
      destination_component_id: values.destination_component_id,
      purpose: values.purpose?.trim() || null,
      description: values.description?.trim() || null,
      ports: values.ports.map((p) => ({
        protocol: p.protocol,
        port: p.protocol === 'icmp' ? null : p.port ? Number(p.port) : null,
        description: p.description?.trim() || null,
      })),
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
      setServerError(err instanceof Error ? err.message : 'Failed to save connection.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ?? (mode === 'create' ? 'Create Connection' : 'Edit Connection')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            {title ??
              (mode === 'create' ? 'Document Directional Connection' : 'Edit Connection')}
          </h2>
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="Close connection form"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(handleValid)(e)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {serverError ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {serverError}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="conn-source" className="block text-xs font-medium text-foreground">
                  Source Component (Initiator) *
                </label>
                <select
                  id="conn-source"
                  disabled={Boolean(lockedSourceId) || componentsQuery.isPending}
                  {...register('source_component_id')}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs disabled:opacity-70"
                >
                  <option value="">
                    {componentsQuery.isPending
                      ? 'Loading components...'
                      : activeComponents.length === 0
                        ? 'No active components found'
                        : 'Select source component...'}
                  </option>
                  {activeComponents.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.environment})
                    </option>
                  ))}
                </select>
                {errors.source_component_id ? (
                  <p className="mt-1 text-[11px] text-destructive">
                    {errors.source_component_id.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="conn-dest" className="block text-xs font-medium text-foreground">
                  Destination Component (Target) *
                </label>
                <select
                  id="conn-dest"
                  disabled={Boolean(lockedDestId) || componentsQuery.isPending}
                  {...register('destination_component_id')}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs disabled:opacity-70"
                >
                  <option value="">
                    {componentsQuery.isPending
                      ? 'Loading components...'
                      : activeComponents.length === 0
                        ? 'No active components found'
                        : 'Select destination component...'}
                  </option>
                  {activeComponents.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.environment})
                    </option>
                  ))}
                </select>
                {errors.destination_component_id ? (
                  <p className="mt-1 text-[11px] text-destructive">
                    {errors.destination_component_id.message}
                  </p>
                ) : null}
              </div>
            </div>

            {componentsQuery.isError ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                Failed to load active components for selection. Please ensure the backend server is
                running and refreshed.
              </div>
            ) : null}

            {canCheckDuplicate && existingDuplicate ? (
              <div
                data-testid="duplicate-connection-alert"
                className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">
                        An active connection already exists between these servers
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-900">
                        <strong>
                          {existingDuplicate.source_component_name} →{' '}
                          {existingDuplicate.destination_component_name}
                        </strong>{' '}
                        ({formatConnectionPortsLabel(existingDuplicate.ports)})
                        {existingDuplicate.name ? ` • ${existingDuplicate.name}` : ''}. Duplicate
                        connections are not allowed—edit the existing connection to add more ports.
                      </p>
                    </div>
                  </div>
                  {onSelectExisting ? (
                    <button
                      type="button"
                      onClick={() => onSelectExisting(existingDuplicate.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      Use / Edit Existing
                    </button>
                  ) : null}
                </div>
              </div>
            ) : canCheckDuplicate && !duplicateCheckQuery.isPending && !existingDuplicate ? (
              <div className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>No active connection exists for this direction — ready to create.</span>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="conn-name" className="block text-xs font-medium text-foreground">
                  Connection Name (optional)
                </label>
                <input
                  id="conn-name"
                  type="text"
                  placeholder="e.g. App to Primary DB"
                  {...register('name')}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="conn-purpose" className="block text-xs font-medium text-foreground">
                  Purpose
                </label>
                <input
                  id="conn-purpose"
                  type="text"
                  placeholder="e.g. Transactional SQL queries"
                  {...register('purpose')}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="conn-desc" className="block text-xs font-medium text-foreground">
                Description
              </label>
              <textarea
                id="conn-desc"
                rows={2}
                placeholder="Additional documentation notes"
                {...register('description')}
                className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
              />
            </div>

            {/* Multiple Protocols & Ports under ONE Connection */}
            <fieldset className="space-y-2.5 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Protocols &amp; Ports *
                </legend>
                <button
                  type="button"
                  onClick={() => append({ protocol: 'tcp', port: '', description: '' })}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Port
                </button>
              </div>

              {errors.ports?.message ? (
                <p className="text-[11px] text-destructive">{errors.ports.message}</p>
              ) : null}

              <div className="space-y-2">
                {fields.map((field, idx) => {
                  const proto = watchedPorts[idx]?.protocol ?? 'tcp';
                  return (
                    <div
                      key={field.id}
                      className="flex flex-wrap items-start gap-2 rounded-md border border-border bg-background p-2.5"
                    >
                      <select
                        aria-label={`Protocol ${idx + 1}`}
                        {...register(`ports.${idx}.protocol`)}
                        className="w-24 rounded-md border border-border bg-card px-2 py-1 text-xs"
                      >
                        {PROTOCOL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <div className="w-28">
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          disabled={proto === 'icmp'}
                          placeholder={proto === 'icmp' ? 'N/A' : 'Port'}
                          aria-label={`Port ${idx + 1}`}
                          {...register(`ports.${idx}.port`)}
                          className="w-full rounded-md border border-border bg-card px-2 py-1 text-xs disabled:bg-muted"
                        />
                        {errors.ports?.[idx]?.port ? (
                          <p className="mt-1 text-[10px] text-destructive">
                            {errors.ports[idx]?.port?.message}
                          </p>
                        ) : null}
                      </div>

                      <input
                        type="text"
                        placeholder="Port purpose (e.g. PostgreSQL, Pooler)"
                        aria-label={`Port description ${idx + 1}`}
                        {...register(`ports.${idx}.description`)}
                        className="min-w-[160px] flex-1 rounded-md border border-border bg-card px-2 py-1 text-xs"
                      />

                      {fields.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => remove(idx)}
                          aria-label={`Remove port ${idx + 1}`}
                          className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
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
                <span className="font-medium">Confirm saving changes to this connection?</span>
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
                  disabled={isSubmitting || Boolean(existingDuplicate)}
                  className="rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting
                    ? 'Saving...'
                    : submitLabel ?? (mode === 'create' ? 'Create Connection' : 'Save Changes')}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
