import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Loader2, Plus, X } from 'lucide-react';
import { COMPONENT_TYPE_LIST, ENVIRONMENT_OPTIONS } from '@/modules/inventory/constants';
import { listComponents } from '@/modules/inventory/services/componentsApi';
import type { ComponentType, EnvironmentType } from '@/modules/inventory/types';
import { listZones } from '@/modules/zones/services/zonesApi';
import { importDiscoveryHost } from '@/modules/discovery/services/discoveryApi';
import type { DiscoveryHostDto } from '@/modules/discovery/types';
import { useToastStore } from '@/stores/useToastStore';

interface DiscoveryHostImportModalProps {
  host: DiscoveryHostDto | null;
  onClose: () => void;
}

export function DiscoveryHostImportModal({ host, onClose }: DiscoveryHostImportModalProps) {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [action, setAction] = useState<'create' | 'link'>('create');
  const [name, setName] = useState('');
  const [componentType, setComponentType] = useState<ComponentType>('application_server');
  const [environment, setEnvironment] = useState<EnvironmentType>('production');
  const [zoneId, setZoneId] = useState('');
  const [owner, setOwner] = useState('');
  const [description, setDescription] = useState('');
  const [existingComponentId, setExistingComponentId] = useState('');
  const [addIpIfMissing, setAddIpIfMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const componentsQuery = useQuery({
    queryKey: ['components', 'discovery-link-options'],
    queryFn: () => listComponents({ status: 'active', page: 1, page_size: 100 }),
    enabled: Boolean(host),
  });

  const zonesQuery = useQuery({
    queryKey: ['zones', 'discovery-import-options'],
    queryFn: () => listZones({ status: 'active', page: 1, page_size: 100 }),
    enabled: Boolean(host),
  });

  useEffect(() => {
    if (!host) return;
    const hasMatch = host.matched_components.length > 0;
    setAction(hasMatch ? 'link' : 'create');
    setName(`HOST-${host.ip_address.replace(/[:.]/g, '-')}`);
    setComponentType('application_server');
    setEnvironment('production');
    setZoneId('');
    setOwner('');
    setDescription(`Imported from Discovery (${host.ip_address})`);
    setExistingComponentId(host.matched_components[0]?.id ?? '');
    setAddIpIfMissing(false);
    setErrorMsg(null);
  }, [host]);

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!host) throw new Error('No host selected.');
      return importDiscoveryHost(host.id, {
        action,
        ...(action === 'create'
          ? {
              name: name.trim(),
              component_type: componentType,
              environment,
              zone_id: zoneId || null,
              owner: owner.trim() || null,
              description: description.trim() || null,
            }
          : {
              existing_component_id: existingComponentId,
              add_ip_if_missing: addIpIfMissing,
            }),
      });
    },
    onSuccess: (record) => {
      void queryClient.invalidateQueries({ queryKey: ['discovery'] });
      void queryClient.invalidateQueries({ queryKey: ['components'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      pushToast(
        'success',
        record.import_action === 'created'
          ? `Created component "${record.component_name}" in Inventory.`
          : `Linked host to "${record.component_name}".`,
      );
      onClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import discovered host.');
    },
  });

  if (!host) return null;

  const filteredZones = (zonesQuery.data?.items ?? []).filter(
    (z) =>
      environment === 'unspecified' ||
      z.environment === 'unspecified' ||
      z.environment === environment,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import discovered host"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            Review &amp; Import Host ({host.ip_address})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (action === 'create' && !name.trim()) {
              setErrorMsg('Component name is required.');
              return;
            }
            if (action === 'link' && !existingComponentId) {
              setErrorMsg('Select an existing inventory component to link.');
              return;
            }
            setErrorMsg(null);
            importMutation.mutate();
          }}
          className="flex-1 space-y-4 overflow-y-auto p-5 text-xs"
        >
          {/* Action Switch */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAction('create')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 font-medium ${
                action === 'create'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted'
              }`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create New Component
            </button>
            <button
              type="button"
              onClick={() => setAction('link')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 font-medium ${
                action === 'link'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              Link Existing Component
            </button>
          </div>

          {action === 'create' ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="imp-name" className="block font-medium text-foreground">
                  Component Name *
                </label>
                <input
                  id="imp-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="imp-type" className="block font-medium text-foreground">
                    Component Type
                  </label>
                  <select
                    id="imp-type"
                    value={componentType}
                    onChange={(e) => setComponentType(e.target.value as ComponentType)}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    {COMPONENT_TYPE_LIST.map((ct) => (
                      <option key={ct.value} value={ct.value}>
                        {ct.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="imp-env" className="block font-medium text-foreground">
                    Environment
                  </label>
                  <select
                    id="imp-env"
                    value={environment}
                    onChange={(e) => {
                      setEnvironment(e.target.value as EnvironmentType);
                      setZoneId('');
                    }}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    {ENVIRONMENT_OPTIONS.map((env) => (
                      <option key={env.value} value={env.value}>
                        {env.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="imp-zone" className="block font-medium text-foreground">
                    Zone (Optional)
                  </label>
                  <select
                    id="imp-zone"
                    value={zoneId}
                    onChange={(e) => setZoneId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {filteredZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="imp-owner" className="block font-medium text-foreground">
                    Owner (Optional)
                  </label>
                  <input
                    id="imp-owner"
                    type="text"
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="imp-desc" className="block font-medium text-foreground">
                  Description (Optional)
                </label>
                <textarea
                  id="imp-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-md border border-blue-200 bg-blue-50 p-2.5 text-[11px] text-blue-900">
                Linking records traceability without overwriting any existing component metadata.
              </div>
              <div>
                <label htmlFor="imp-existing" className="block font-medium text-foreground">
                  Existing Infrastructure Component *
                </label>
                <select
                  id="imp-existing"
                  value={existingComponentId}
                  onChange={(e) => setExistingComponentId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="">Select component...</option>
                  {(componentsQuery.data?.items ?? []).map((comp) => (
                    <option key={comp.id} value={comp.id}>
                      {comp.name} {comp.primary_ip ? `(${comp.primary_ip})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={addIpIfMissing}
                  onChange={(e) => setAddIpIfMissing(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Also add discovered IP <code className="font-mono">{host.ip_address}</code> to
                  this component if not already present (explicit confirmation).
                </span>
              </label>
            </div>
          )}

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {errorMsg}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {importMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              {action === 'create' ? 'Import to Inventory' : 'Link Component'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
