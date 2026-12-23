import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Archive,
  ExternalLink,
  Eye,
  Network,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ComponentEnvironmentAndHostingPanel } from '@/modules/hosting/components/ComponentEnvironmentAndHostingPanel';
import { ComponentTypeIcon } from '@/modules/inventory/components/ComponentTypeIcon';
import {
  getComponentTypeDisplay,
  getEnvironmentDisplay,
} from '@/modules/inventory/constants';
import { isValidIpAddress } from '@/modules/inventory/schemas/component';
import {
  addComponentIp,
  archiveComponent,
  deleteArchivedComponent,
  deleteComponentIp,
  getComponent,
  restoreComponent,
  updateComponentIp,
} from '@/modules/inventory/services/componentsApi';
import type { ComponentDetailDto } from '@/modules/inventory/types';
import { NetworkTestModal } from '@/modules/testing/components/NetworkTestModal';
import { TestRecordDetailModal } from '@/modules/testing/components/TestRecordDetailModal';
import {
  EXECUTION_METHOD_META,
  SERVER_ICMP_STATUS_META,
  TEST_RESULT_META,
  formatTestAge,
} from '@/modules/testing/constants';
import { getComponentNetworkTests } from '@/modules/testing/services/networkTestsApi';
import type { NetworkTestDto } from '@/modules/testing/types';
import { cn } from '@/utils/cn';

interface ComponentDetailDrawerProps {
  componentId: string | null;
  onClose: () => void;
  onEdit: (component: ComponentDetailDto) => void;
  onOpenDiagram: (diagramId: string) => void;
}

export function ComponentDetailDrawer({
  componentId,
  onClose,
  onEdit,
  onOpenDiagram,
}: ComponentDetailDrawerProps) {
  const queryClient = useQueryClient();
  const [newIpAddress, setNewIpAddress] = useState('');
  const [newIpLabel, setNewIpLabel] = useState('');
  const [newIpPrimary, setNewIpPrimary] = useState(false);
  const [ipError, setIpError] = useState<string | null>(null);
  const [confirmAddIp, setConfirmAddIp] = useState(false);
  const [confirmDeleteIpId, setConfirmDeleteIpId] = useState<string | null>(null);
  const [confirmDiscardDrawer, setConfirmDiscardDrawer] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const [selectedTestRecord, setSelectedTestRecord] = useState<NetworkTestDto | null>(null);

  const detailQuery = useQuery({
    queryKey: ['components', 'detail', componentId],
    queryFn: () => getComponent(componentId!),
    enabled: Boolean(componentId),
  });

  const testingQuery = useQuery({
    queryKey: ['network-tests', 'component', componentId],
    queryFn: () => getComponentNetworkTests(componentId!, { page: 1, page_size: 10 }),
    enabled: Boolean(componentId),
  });

  const invalidateInventoryAndDiagrams = () => {
    void queryClient.invalidateQueries({ queryKey: ['components'] });
    void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
  };

  const archiveMutation = useMutation({
    mutationFn: () => archiveComponent(componentId!),
    onSuccess: () => {
      setConfirmArchive(false);
      invalidateInventoryAndDiagrams();
    },
  });

  const restoreMutation = useMutation({
    mutationFn: () => restoreComponent(componentId!),
    onSuccess: () => {
      setConfirmPermanentDelete(false);
      setDeleteError(null);
      invalidateInventoryAndDiagrams();
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: () => deleteArchivedComponent(componentId!),
    onSuccess: () => {
      setConfirmPermanentDelete(false);
      setDeleteError(null);
      invalidateInventoryAndDiagrams();
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (err) => {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to permanently delete component.',
      );
    },
  });

  const addIpMutation = useMutation({
    mutationFn: () =>
      addComponentIp(componentId!, {
        address: newIpAddress.trim(),
        label: newIpLabel.trim() || null,
        is_primary: newIpPrimary,
      }),
    onSuccess: () => {
      setNewIpAddress('');
      setNewIpLabel('');
      setNewIpPrimary(false);
      setIpError(null);
      setConfirmAddIp(false);
      setConfirmDiscardDrawer(false);
      invalidateInventoryAndDiagrams();
    },
    onError: (err) => {
      setIpError(err instanceof Error ? err.message : 'Failed to add IP address.');
    },
  });

  const setPrimaryIpMutation = useMutation({
    mutationFn: (ipId: string) => updateComponentIp(componentId!, ipId, { is_primary: true }),
    onSuccess: () => {
      invalidateInventoryAndDiagrams();
    },
  });

  const deleteIpMutation = useMutation({
    mutationFn: (ipId: string) => deleteComponentIp(componentId!, ipId),
    onSuccess: () => {
      setConfirmDeleteIpId(null);
      invalidateInventoryAndDiagrams();
    },
  });

  if (!componentId) return null;

  const component = detailQuery.data;
  const hasUnsavedInlineInput = Boolean(newIpAddress.trim() || newIpLabel.trim());

  const handleRequestDrawerClose = () => {
    if (hasUnsavedInlineInput && !confirmDiscardDrawer) {
      setConfirmDiscardDrawer(true);
      return;
    }
    setConfirmDiscardDrawer(false);
    setConfirmAddIp(false);
    setConfirmDeleteIpId(null);
    setNewIpAddress('');
    setNewIpLabel('');
    setNewIpPrimary(false);
    onClose();
  };

  const handleAddIpSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!isValidIpAddress(newIpAddress)) {
      setIpError('Enter a valid IPv4 or IPv6 address.');
      return;
    }
    setIpError(null);
    setConfirmAddIp(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Component details"
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/35"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            {component ? <ComponentTypeIcon type={component.component_type} /> : null}
            <h2 className="truncate text-sm font-semibold text-foreground">
              {component ? component.name : 'Loading component...'}
            </h2>
            {component ? (
              <Badge variant={component.status === 'active' ? 'success' : 'secondary'}>
                {component.status === 'active' ? 'Active' : 'Archived'}
              </Badge>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleRequestDrawerClose}
            aria-label="Close component detail"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {confirmDiscardDrawer ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-900">
            <span className="font-medium">You have unsaved changes. Discard them and close?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardDrawer(false)}
                className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscardDrawer(false);
                  setConfirmAddIp(false);
                  setNewIpAddress('');
                  setNewIpLabel('');
                  setNewIpPrimary(false);
                  onClose();
                }}
                className="rounded-md bg-destructive px-2.5 py-1 text-xs font-medium text-white hover:bg-destructive/90"
              >
                Discard Changes
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {detailQuery.isPending ? (
            <p className="text-xs text-muted-foreground">Loading infrastructure details...</p>
          ) : detailQuery.isError || !component ? (
            <p className="text-xs text-destructive">Failed to load component details.</p>
          ) : (
            <>
              {component.status === 'archived' ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                  This component is <strong>Archived</strong>. Existing diagram references and IP
                  records are preserved, but it cannot be placed onto new diagrams until restored.
                </div>
              ) : null}

              {/* Action bar */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(component)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit Component
                </button>

                <button
                  type="button"
                  onClick={() => setIsTestModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Run ICMP Test
                </button>

                {component.status === 'active' ? (
                  confirmArchive ? (
                    <div className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs">
                      <span className="text-amber-800">Archive component?</span>
                      <button
                        type="button"
                        onClick={() => archiveMutation.mutate()}
                        disabled={archiveMutation.isPending}
                        className="rounded bg-amber-600 px-2 py-0.5 font-medium text-white hover:bg-amber-700"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmArchive(false)}
                        className="rounded border border-border bg-card px-2 py-0.5"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmArchive(true)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                    >
                      <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                      Archive
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => restoreMutation.mutate()}
                      disabled={restoreMutation.isPending}
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Restore to Active
                    </button>

                    {confirmPermanentDelete ? (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs">
                        <span className="font-medium text-red-800">
                          Delete permanently? Cannot be undone.
                        </span>
                        <button
                          type="button"
                          onClick={() => permanentDeleteMutation.mutate()}
                          disabled={permanentDeleteMutation.isPending}
                          className="rounded bg-destructive px-2 py-0.5 font-medium text-white hover:bg-destructive/90 disabled:opacity-50"
                        >
                          {permanentDeleteMutation.isPending ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmPermanentDelete(false);
                            setDeleteError(null);
                          }}
                          className="rounded border border-border bg-card px-2 py-0.5 text-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmPermanentDelete(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete Permanently
                      </button>
                    )}
                  </>
                )}
              </div>

              {deleteError ? (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  {deleteError}
                </div>
              ) : null}

              {/* Basic & Environment Info */}
              <section className="rounded-lg border border-border bg-background p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Overview
                </h3>
                <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Type</dt>
                    <dd className="font-medium text-foreground">
                      {getComponentTypeDisplay(
                        component.component_type,
                        component.custom_type_label,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Environment</dt>
                    <dd className="font-medium text-foreground">
                      {getEnvironmentDisplay(
                        component.environment,
                        component.custom_environment_label,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Hostname</dt>
                    <dd className="font-mono text-foreground">{component.hostname ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Owner</dt>
                    <dd className="font-medium text-foreground">{component.owner ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Assigned Zone</dt>
                    <dd className="font-medium text-foreground">
                      {component.zone_name ?? 'Unassigned'}
                    </dd>
                  </div>
                  {component.purpose ? (
                    <div className="col-span-2">
                      <dt className="text-muted-foreground">Purpose</dt>
                      <dd className="text-foreground">{component.purpose}</dd>
                    </div>
                  ) : null}
                  {component.description ? (
                    <div className="col-span-2">
                      <dt className="text-muted-foreground">Description</dt>
                      <dd className="whitespace-pre-wrap text-foreground">
                        {component.description}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>

              {/* Technical Specifications */}
              <section className="rounded-lg border border-border bg-background p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Technical Specifications
                </h3>
                <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Operating System</dt>
                    <dd className="font-medium text-foreground">
                      {component.operating_system ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">CPU</dt>
                    <dd className="font-medium text-foreground">
                      {component.cpu_cores != null ? `${component.cpu_cores} cores` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Memory</dt>
                    <dd className="font-medium text-foreground">
                      {component.memory_gb != null ? `${component.memory_gb} GB` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Storage</dt>
                    <dd className="font-medium text-foreground">
                      {component.storage_gb != null ? `${component.storage_gb} GB` : '—'}
                    </dd>
                  </div>
                  {component.additional_specs ? (
                    <div className="col-span-2">
                      <dt className="text-muted-foreground">Additional Specs</dt>
                      <dd className="whitespace-pre-wrap text-foreground">
                        {component.additional_specs}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>

              {/* IP Address Management */}
              <section className="rounded-lg border border-border bg-background p-4">
                <div className="flex items-center gap-1.5">
                  <Network className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    IP Addresses ({component.ip_addresses.length})
                  </h3>
                </div>

                {component.ip_addresses.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No IP addresses registered for this component.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-1.5">
                    {component.ip_addresses.map((ip) => (
                      <li
                        key={ip.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-mono font-medium text-foreground">
                            {ip.address}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                            {ip.address_type}
                          </span>
                          {ip.label ? (
                            <span className="truncate text-muted-foreground">{ip.label}</span>
                          ) : null}
                          {ip.is_primary ? (
                            <Badge variant="success">Primary</Badge>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1">
                          {confirmDeleteIpId === ip.id ? (
                            <div className="flex items-center gap-1 text-[11px]">
                              <button
                                type="button"
                                onClick={() => deleteIpMutation.mutate(ip.id)}
                                disabled={deleteIpMutation.isPending}
                                className="rounded bg-destructive px-2 py-0.5 font-medium text-white hover:bg-destructive/90"
                              >
                                Confirm Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteIpId(null)}
                                className="rounded border border-border bg-card px-2 py-0.5 text-foreground hover:bg-muted"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              {!ip.is_primary ? (
                                <button
                                  type="button"
                                  onClick={() => setPrimaryIpMutation.mutate(ip.id)}
                                  title="Set as primary IP"
                                  aria-label={`Set ${ip.address} as primary`}
                                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <Star className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteIpId(ip.id)}
                                title="Remove IP address"
                                aria-label={`Delete ${ip.address}`}
                                className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <form onSubmit={handleAddIpSubmit} className="mt-3 space-y-2 border-t border-border pt-3">
                  <p className="text-[11px] font-medium text-muted-foreground">Add IP Address</p>
                  {ipError ? <p className="text-[11px] text-destructive">{ipError}</p> : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newIpAddress}
                      onChange={(e) => setNewIpAddress(e.target.value)}
                      placeholder="10.0.1.25 or 2001:db8::1"
                      aria-label="New IP address"
                      className="min-w-[150px] flex-1 rounded-md border border-border bg-card px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      value={newIpLabel}
                      onChange={(e) => setNewIpLabel(e.target.value)}
                      placeholder="Label (optional)"
                      aria-label="New IP label"
                      className="w-28 rounded-md border border-border bg-card px-2 py-1 text-xs"
                    />
                    <label className="inline-flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={newIpPrimary}
                        onChange={(e) => setNewIpPrimary(e.target.checked)}
                      />
                      Primary
                    </label>
                    <button
                      type="submit"
                      disabled={addIpMutation.isPending}
                      className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add
                    </button>
                  </div>
                  {confirmAddIp ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                      <span>
                        Confirm adding IP <strong className="font-mono">{newIpAddress.trim()}</strong>?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmAddIp(false)}
                          disabled={addIpMutation.isPending}
                          className="rounded border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => addIpMutation.mutate()}
                          disabled={addIpMutation.isPending}
                          className="rounded bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                        >
                          {addIpMutation.isPending ? 'Saving...' : 'Confirm Save'}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </form>
              </section>

              {/* Server Availability & Network Test Observations */}
              <section
                data-testid="component-testing-section"
                className="rounded-lg border border-border bg-background p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Server Availability &amp; Test History
                    </h3>
                  </div>
                  {testingQuery.data?.icmp_status &&
                  testingQuery.data.icmp_status in SERVER_ICMP_STATUS_META ? (
                    <span
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                        SERVER_ICMP_STATUS_META[testingQuery.data.icmp_status].badgeClass,
                      )}
                      title={SERVER_ICMP_STATUS_META[testingQuery.data.icmp_status].description}
                    >
                      {SERVER_ICMP_STATUS_META[testingQuery.data.icmp_status].label}
                    </span>
                  ) : null}
                </div>

                {testingQuery.isPending ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Loading network test observations...
                  </p>
                ) : testingQuery.data?.icmp_status &&
                  testingQuery.data.icmp_status in SERVER_ICMP_STATUS_META ? (
                  <div className="mt-2.5 space-y-3 text-xs">
                    <p className="text-[11px] text-muted-foreground">
                      {SERVER_ICMP_STATUS_META[testingQuery.data.icmp_status].description}
                    </p>

                    {testingQuery.data.latest_icmp_test ? (
                      <div className="rounded-md border border-border bg-card p-2.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            Latest ICMP Observation ({testingQuery.data.latest_icmp_test.destination_ip})
                          </span>
                          <span className="text-muted-foreground">
                            {formatTestAge(testingQuery.data.latest_icmp_test.tested_at)}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground">
                          <span>Origin: {testingQuery.data.latest_icmp_test.execution_origin}</span>
                          {testingQuery.data.latest_icmp_test.response_time_ms != null ? (
                            <span className="font-mono">
                              {testingQuery.data.latest_icmp_test.response_time_ms}ms
                            </span>
                          ) : null}
                          {testingQuery.data.latest_icmp_test.packet_loss_percent != null ? (
                            <span className="font-mono">
                              Loss {testingQuery.data.latest_icmp_test.packet_loss_percent}%
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    {testingQuery.data.latest_tcp_tests.length > 0 ? (
                      <div>
                        <p className="text-[11px] font-semibold text-muted-foreground">
                          Latest Relevant TCP Observations
                        </p>
                        <ul className="mt-1 space-y-1">
                          {testingQuery.data.latest_tcp_tests.slice(0, 5).map((t) => (
                            <li
                              key={t.id}
                              className="flex items-center justify-between rounded border border-border bg-card px-2.5 py-1.5 text-[11px]"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-foreground">
                                  {t.destination_ip}:{t.destination_port}
                                </span>
                                <span
                                  className={cn(
                                    'rounded-full border px-1.5 py-0.5 text-[10px] font-semibold',
                                    TEST_RESULT_META[t.result].badgeClass,
                                  )}
                                >
                                  {TEST_RESULT_META[t.result].label}
                                </span>
                                <span
                                  className={cn(
                                    'rounded-full border px-1.5 py-0.5 text-[10px]',
                                    EXECUTION_METHOD_META[t.execution_method].badgeClass,
                                  )}
                                >
                                  {EXECUTION_METHOD_META[t.execution_method].label}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedTestRecord(t)}
                                className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                View
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {testingQuery.data.items.length > 0 ? (
                      <div>
                        <p className="text-[11px] font-semibold text-muted-foreground">
                          Recent Component Test History ({testingQuery.data.total})
                        </p>
                        <ul className="mt-1 space-y-1">
                          {testingQuery.data.items.slice(0, 5).map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between rounded border border-border bg-card px-2.5 py-1.5 text-[11px]"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-semibold uppercase">
                                  {item.test_type}
                                  {item.destination_port != null ? `:${item.destination_port}` : ''}
                                </span>{' '}
                                <span className="font-mono text-muted-foreground">
                                  {item.destination_ip}
                                </span>{' '}
                                <span className="text-muted-foreground">
                                  • {item.execution_origin} ({formatTestAge(item.tested_at)})
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <span
                                  className={cn(
                                    'rounded-full border px-1.5 py-0.5 text-[10px] font-semibold',
                                    TEST_RESULT_META[item.result].badgeClass,
                                  )}
                                >
                                  {item.test_type === 'icmp' && item.result === 'failed'
                                    ? 'No ICMP Response'
                                    : TEST_RESULT_META[item.result].label}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSelectedTestRecord(item)}
                                  aria-label="View test record"
                                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <Eye className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </section>

              {/* Phase 9: Multi-Environment Assignments & Hosting Hierarchy */}
              <ComponentEnvironmentAndHostingPanel
                componentId={component.id}
                componentStatus={component.status}
              />

              {/* Represented Diagrams */}
              <section className="rounded-lg border border-border bg-background p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Linked Diagrams ({component.diagrams.length})
                </h3>
                {component.diagrams.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Not placed on any topology diagram yet.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {component.diagrams.map((ref) => (
                      <li
                        key={`${ref.diagram_id}-${ref.node_id}`}
                        className="flex items-center justify-between rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-medium text-foreground">
                          {ref.diagram_name}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenDiagram(ref.diagram_id);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                        >
                          Open
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Timestamps & Stable Identity */}
              <div className="border-t border-border pt-3 text-[11px] text-muted-foreground">
                <p>Component ID: <span className="font-mono">{component.id}</span></p>
                <p>Created: {new Date(component.created_at).toLocaleString()}</p>
                <p>Updated: {new Date(component.updated_at).toLocaleString()}</p>
                {component.archived_at ? (
                  <p>Archived: {new Date(component.archived_at).toLocaleString()}</p>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>

      {component ? (
        <NetworkTestModal
          open={isTestModalOpen}
          context={{
            initialTab: 'local',
            initialTestType: 'icmp',
            targetComponentId: component.id,
            defaultDestinationIp:
              component.ip_addresses.find((ip) => ip.is_primary)?.address ??
              component.ip_addresses[0]?.address ??
              null,
          }}
          onClose={() => setIsTestModalOpen(false)}
        />
      ) : null}

      <TestRecordDetailModal
        record={selectedTestRecord}
        onClose={() => setSelectedTestRecord(null)}
      />
    </div>
  );
}
