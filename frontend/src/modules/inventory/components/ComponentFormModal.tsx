import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useFieldArray, useForm } from 'react-hook-form';
import { AlertTriangle, Plus, Trash2, X } from 'lucide-react';
import {
  COMPONENT_TYPE_LIST,
  ENVIRONMENT_OPTIONS,
  getEnvironmentDisplay,
} from '@/modules/inventory/constants';
import {
  componentFormSchema,
  isValidIpAddress,
  type ComponentFormValues,
} from '@/modules/inventory/schemas/component';
import {
  checkComponentIpConflicts,
  type CreateComponentPayload,
  type UpdateComponentPayload,
} from '@/modules/inventory/services/componentsApi';
import type { ComponentDetailDto } from '@/modules/inventory/types';
import { listZones } from '@/modules/zones/services/zonesApi';

export interface EditableIpPayload {
  ip_id?: string;
  address: string;
  label: string | null;
  is_primary: boolean;
}

interface ComponentFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialData?: ComponentDetailDto | null;
  submitLabel?: string;
  title?: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmitCreate?: (payload: CreateComponentPayload) => Promise<void>;
  onSubmitEdit?: (
    payload: UpdateComponentPayload,
    ipAddresses: EditableIpPayload[],
  ) => Promise<void>;
}

function toDefaultValues(initial?: ComponentDetailDto | null): ComponentFormValues {
  if (!initial) {
    return {
      name: '',
      component_type: 'application_server',
      custom_type_label: '',
      hostname: '',
      description: '',
      purpose: '',
      environment: 'unspecified',
      custom_environment_label: '',
      zone_id: '',
      owner: '',
      operating_system: '',
      cpu_cores: '',
      memory_gb: '',
      storage_gb: '',
      additional_specs: '',
      ip_addresses: [],
    };
  }
  return {
    name: initial.name,
    component_type: initial.component_type,
    custom_type_label: initial.custom_type_label ?? '',
    hostname: initial.hostname ?? '',
    description: initial.description ?? '',
    purpose: initial.purpose ?? '',
    environment: initial.environment,
    custom_environment_label: initial.custom_environment_label ?? '',
    zone_id: initial.zone_id ?? '',
    owner: initial.owner ?? '',
    operating_system: initial.operating_system ?? '',
    cpu_cores: initial.cpu_cores != null ? String(initial.cpu_cores) : '',
    memory_gb: initial.memory_gb != null ? String(initial.memory_gb) : '',
    storage_gb: initial.storage_gb != null ? String(initial.storage_gb) : '',
    additional_specs: initial.additional_specs ?? '',
    ip_addresses: initial.ip_addresses.map((ip) => ({
      ip_id: ip.id,
      address: ip.address,
      label: ip.label ?? '',
      is_primary: ip.is_primary,
    })),
  };
}

export function ComponentFormModal({
  isOpen,
  mode,
  initialData,
  submitLabel,
  title,
  isSubmitting = false,
  onClose,
  onSubmitCreate,
  onSubmitEdit,
}: ComponentFormModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingEditPayload, setPendingEditPayload] = useState<{
    component: UpdateComponentPayload;
    ipAddresses: EditableIpPayload[];
  } | null>(null);

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ComponentFormValues>({
    resolver: zodResolver(componentFormSchema),
    defaultValues: toDefaultValues(initialData),
  });

  const { fields, append, remove, replace } = useFieldArray({
    control,
    name: 'ip_addresses',
  });

  const watchedType = watch('component_type');
  const watchedEnvironment = watch('environment');
  const watchedIps = watch('ip_addresses') ?? [];
  const validTypedIps = watchedIps
    .map((row) => (row?.address ?? '').trim())
    .filter((addr) => addr.length >= 2 && isValidIpAddress(addr));
  const validTypedIpsKey = validTypedIps.join(',');
  const excludeComponentIdForCheck = mode === 'edit' ? initialData?.id ?? null : null;

  const envZonesQuery = useQuery({
    queryKey: ['zones', 'for-env', watchedEnvironment],
    queryFn: () =>
      listZones({
        environment: watchedEnvironment ?? 'unspecified',
        status: 'active',
        page: 1,
        page_size: 100,
      }),
    enabled: isOpen,
  });

  const ipConflictsQuery = useQuery({
    queryKey: [
      'components',
      'ip-conflicts',
      watchedEnvironment ?? 'unspecified',
      validTypedIpsKey,
      excludeComponentIdForCheck,
    ],
    queryFn: () =>
      checkComponentIpConflicts({
        environment: watchedEnvironment ?? 'unspecified',
        addresses: validTypedIps,
        exclude_component_id: excludeComponentIdForCheck,
      }),
    enabled: isOpen && validTypedIps.length > 0,
  });

  const ipConflicts = Array.isArray(ipConflictsQuery.data?.conflicts)
    ? ipConflictsQuery.data.conflicts
    : [];
  const conflictsByAddress = new Map<string, string[]>();
  for (const c of ipConflicts) {
    const key = c.address.trim().toLowerCase();
    const list = conflictsByAddress.get(key) ?? [];
    list.push(c.component_name);
    conflictsByAddress.set(key, list);
  }

  useEffect(() => {
    if (isOpen) {
      setServerError(null);
      setConfirmDiscard(false);
      setPendingEditPayload(null);
      const defaults = toDefaultValues(initialData);
      replace(defaults.ip_addresses ?? []);
      reset(defaults);
    } else {
      const empty = toDefaultValues(null);
      replace([]);
      reset(empty);
    }
  }, [isOpen, initialData, reset, replace]);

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
    if (!pendingEditPayload || !onSubmitEdit) return;
    setServerError(null);
    try {
      await onSubmitEdit(pendingEditPayload.component, pendingEditPayload.ipAddresses);
      setPendingEditPayload(null);
      setConfirmDiscard(false);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Failed to save component.');
      setPendingEditPayload(null);
    }
  };

  const handleSetPrimary = (targetIndex: number) => {
    watchedIps.forEach((_row, idx) => {
      setValue(`ip_addresses.${idx}.is_primary`, idx === targetIndex, { shouldDirty: true });
    });
  };

  const onValidSubmit = async (values: ComponentFormValues) => {
    setServerError(null);
    const common: UpdateComponentPayload = {
      name: values.name.trim(),
      component_type: values.component_type,
      custom_type_label:
        values.component_type === 'custom' ? values.custom_type_label?.trim() || null : null,
      hostname: values.hostname?.trim() || null,
      description: values.description?.trim() || null,
      purpose: values.purpose?.trim() || null,
      environment: values.environment ?? 'unspecified',
      custom_environment_label:
        values.environment === 'other' ? values.custom_environment_label?.trim() || null : null,
      zone_id: values.zone_id?.trim() || null,
      owner: values.owner?.trim() || null,
      operating_system: values.operating_system?.trim() || null,
      cpu_cores: values.cpu_cores ? Number(values.cpu_cores) : null,
      memory_gb: values.memory_gb ? Number(values.memory_gb) : null,
      storage_gb: values.storage_gb ? Number(values.storage_gb) : null,
      additional_specs: values.additional_specs?.trim() || null,
    };

    const normalizedIps: EditableIpPayload[] = (values.ip_addresses ?? []).map((ip) => ({
      ip_id: ip.ip_id,
      address: ip.address.trim(),
      label: ip.label?.trim() || null,
      is_primary: Boolean(ip.is_primary),
    }));

    try {
      if (mode === 'create' && onSubmitCreate) {
        await onSubmitCreate({
          ...common,
          ip_addresses: normalizedIps.map((ip) => ({
            address: ip.address,
            label: ip.label,
            is_primary: ip.is_primary,
          })),
        });
        onClose();
      } else if (mode === 'edit' && onSubmitEdit) {
        setConfirmDiscard(false);
        setPendingEditPayload({ component: common, ipAddresses: normalizedIps });
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Failed to save component.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ?? (mode === 'create' ? 'Register Infrastructure Component' : 'Edit Infrastructure Component')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            {title ?? (mode === 'create' ? 'Add Infrastructure Component' : 'Edit Component')}
          </h2>
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="Close component form"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(onValidSubmit)(e)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {serverError ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {serverError}
              </div>
            ) : null}

            {/* Section 1: Basic Information */}
            <fieldset className="space-y-3">
              <legend className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Basic Information
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="comp-name" className="block text-xs font-medium text-foreground">
                    Component Name *
                  </label>
                  <input
                    id="comp-name"
                    type="text"
                    placeholder="e.g. APP-SERVER-01"
                    {...register('name')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  {errors.name ? (
                    <p className="mt-1 text-[11px] text-destructive">{errors.name.message}</p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="comp-type" className="block text-xs font-medium text-foreground">
                    Component Type *
                  </label>
                  <select
                    id="comp-type"
                    {...register('component_type')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    {COMPONENT_TYPE_LIST.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                {watchedType === 'custom' ? (
                  <div>
                    <label htmlFor="comp-custom-type" className="block text-xs font-medium text-foreground">
                      Custom Type Label
                    </label>
                    <input
                      id="comp-custom-type"
                      type="text"
                      placeholder="e.g. Message Broker"
                      {...register('custom_type_label')}
                      className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                    />
                  </div>
                ) : null}

                <div>
                  <label htmlFor="comp-hostname" className="block text-xs font-medium text-foreground">
                    Hostname / DNS
                  </label>
                  <input
                    id="comp-hostname"
                    type="text"
                    placeholder="e.g. app-01.prod.internal"
                    {...register('hostname')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="comp-purpose" className="block text-xs font-medium text-foreground">
                    Purpose
                  </label>
                  <input
                    id="comp-purpose"
                    type="text"
                    placeholder="e.g. Core API runtime"
                    {...register('purpose')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="comp-description" className="block text-xs font-medium text-foreground">
                  Description
                </label>
                <textarea
                  id="comp-description"
                  rows={2}
                  placeholder="Optional operational notes or architecture context"
                  {...register('description')}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>
            </fieldset>

            {/* Section 2: Environment and Ownership */}
            <fieldset className="space-y-3 border-t border-border pt-4">
              <legend className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Environment &amp; Ownership
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="comp-env" className="block text-xs font-medium text-foreground">
                    Environment
                  </label>
                  <select
                    id="comp-env"
                    {...register('environment')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  >
                    {ENVIRONMENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {watchedEnvironment === 'other' ? (
                  <div>
                    <label htmlFor="comp-custom-env" className="block text-xs font-medium text-foreground">
                      Custom Environment Label
                    </label>
                    <input
                      id="comp-custom-env"
                      type="text"
                      placeholder="e.g. Sandbox"
                      {...register('custom_environment_label')}
                      className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                    />
                  </div>
                ) : null}

                <div>
                  <label htmlFor="comp-zone" className="block text-xs font-medium text-foreground">
                    Infrastructure Zone (Optional)
                  </label>
                  <select
                    id="comp-zone"
                    {...register('zone_id')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  >
                    <option value="">No Zone Assigned</option>
                    {(envZonesQuery.data?.items ?? []).map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="comp-owner" className="block text-xs font-medium text-foreground">
                    Owner / Team
                  </label>
                  <input
                    id="comp-owner"
                    type="text"
                    placeholder="e.g. Platform Engineering"
                    {...register('owner')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </fieldset>

            {/* Section 3: Technical Specifications */}
            <fieldset className="space-y-3 border-t border-border pt-4">
              <legend className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Technical Specifications (Optional)
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="comp-os" className="block text-xs font-medium text-foreground">
                    Operating System
                  </label>
                  <input
                    id="comp-os"
                    type="text"
                    placeholder="e.g. Ubuntu 24.04 LTS / RHEL 9"
                    {...register('operating_system')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="comp-cpu" className="block text-xs font-medium text-foreground">
                    CPU (vCPU / Cores)
                  </label>
                  <input
                    id="comp-cpu"
                    type="number"
                    min={1}
                    max={4096}
                    placeholder="e.g. 8"
                    {...register('cpu_cores')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                  {errors.cpu_cores ? (
                    <p className="mt-1 text-[11px] text-destructive">{errors.cpu_cores.message}</p>
                  ) : null}
                </div>
                <div>
                  <label htmlFor="comp-mem" className="block text-xs font-medium text-foreground">
                    Memory (GB)
                  </label>
                  <input
                    id="comp-mem"
                    type="number"
                    step="any"
                    min={0.1}
                    placeholder="e.g. 32"
                    {...register('memory_gb')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                  {errors.memory_gb ? (
                    <p className="mt-1 text-[11px] text-destructive">{errors.memory_gb.message}</p>
                  ) : null}
                </div>
                <div>
                  <label htmlFor="comp-storage" className="block text-xs font-medium text-foreground">
                    Storage (GB)
                  </label>
                  <input
                    id="comp-storage"
                    type="number"
                    step="any"
                    min={0.1}
                    placeholder="e.g. 500"
                    {...register('storage_gb')}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                  {errors.storage_gb ? (
                    <p className="mt-1 text-[11px] text-destructive">{errors.storage_gb.message}</p>
                  ) : null}
                </div>
              </div>
              <div>
                <label htmlFor="comp-specs" className="block text-xs font-medium text-foreground">
                  Additional Specifications
                </label>
                <textarea
                  id="comp-specs"
                  rows={2}
                  placeholder="Optional RAID, NIC speed, cluster role, etc."
                  {...register('additional_specs')}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>
            </fieldset>

            {/* Section 4: Network Information (IP addresses — editable in both create and edit modes) */}
            <fieldset className="space-y-2.5 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Network Information (IP Addresses)
                </legend>
                <button
                  type="button"
                  onClick={() =>
                    append({
                      address: '',
                      label: '',
                      is_primary: fields.length === 0,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add IP Address
                </button>
              </div>

              {errors.ip_addresses?.message ? (
                <p className="text-[11px] text-destructive">{errors.ip_addresses.message}</p>
              ) : null}

              {fields.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No IP addresses added yet. IP addresses are optional and managed as separate
                  records.
                </p>
              ) : (
                <div className="space-y-2">
                  {fields.map((field, index) => (
                    <div
                      key={field.id}
                      className="flex flex-wrap items-start gap-2 rounded-md border border-border bg-background p-2.5"
                    >
                      <div className="min-w-[160px] flex-1">
                        <input
                          type="text"
                          placeholder="IPv4 or IPv6 (e.g. 10.10.1.15)"
                          aria-label={`IP address ${index + 1}`}
                          {...register(`ip_addresses.${index}.address`)}
                          className="w-full rounded-md border border-border bg-card px-2 py-1 text-xs"
                        />
                        {errors.ip_addresses?.[index]?.address ? (
                          <p className="mt-1 text-[11px] text-destructive">
                            {errors.ip_addresses[index]?.address?.message}
                          </p>
                        ) : (() => {
                            const typed = (watchedIps[index]?.address ?? '').trim().toLowerCase();
                            const usedBy = typed ? conflictsByAddress.get(typed) : undefined;
                            if (!usedBy || usedBy.length === 0) return null;
                            return (
                              <p
                                data-testid={`ip-conflict-warning-${index}`}
                                className="mt-1 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400"
                              >
                                <AlertTriangle
                                  className="mt-0.5 h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  Already used by <strong>{usedBy.join(', ')}</strong> in{' '}
                                  {getEnvironmentDisplay(watchedEnvironment ?? 'unspecified')}{' '}
                                  (allowed for VIP, co-located services, or separate VPCs).
                                </span>
                              </p>
                            );
                          })()}
                      </div>
                      <div className="w-36">
                        <input
                          type="text"
                          placeholder="Label (e.g. eth0)"
                          aria-label={`IP label ${index + 1}`}
                          {...register(`ip_addresses.${index}.label`)}
                          className="w-full rounded-md border border-border bg-card px-2 py-1 text-xs"
                        />
                      </div>
                      <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-foreground">
                        <input
                          type="radio"
                          name="primary-ip-radio"
                          checked={Boolean(watchedIps[index]?.is_primary)}
                          onChange={() => handleSetPrimary(index)}
                        />
                        Primary
                      </label>
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        aria-label={`Remove IP ${index + 1}`}
                        className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </fieldset>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
            {confirmDiscard ? (
              <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <span className="font-medium">You have unsaved changes. Discard them?</span>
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
                  Confirm saving changes to <strong>{pendingEditPayload.component.name}</strong>?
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
                  {isSubmitting
                    ? 'Saving...'
                    : submitLabel ?? (mode === 'create' ? 'Create Component' : 'Save Changes')}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
