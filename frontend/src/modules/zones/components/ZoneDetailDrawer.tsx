import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ExternalLink, Pencil, RotateCcw, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ComponentTypeIcon } from '@/modules/inventory/components/ComponentTypeIcon';
import { getEnvironmentDisplay } from '@/modules/inventory/constants';
import { getZoneDefaultColor, getZoneTypeLabel } from '@/modules/zones/constants';
import {
  archiveZone,
  deleteArchivedZone,
  getZone,
  restoreZone,
} from '@/modules/zones/services/zonesApi';
import type { ZoneDetailDto } from '@/modules/zones/types';

interface ZoneDetailDrawerProps {
  zoneId: string | null;
  onClose: () => void;
  onEdit: (zone: ZoneDetailDto) => void;
  onOpenComponent: (componentId: string) => void;
}

export function ZoneDetailDrawer({
  zoneId,
  onClose,
  onEdit,
  onOpenComponent,
}: ZoneDetailDrawerProps) {
  const queryClient = useQueryClient();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['zones', 'detail', zoneId],
    queryFn: () => getZone(zoneId!),
    enabled: Boolean(zoneId),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['zones'] });
    void queryClient.invalidateQueries({ queryKey: ['components'] });
    void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
  };

  const archiveMutation = useMutation({
    mutationFn: () => archiveZone(zoneId!),
    onSuccess: () => {
      setConfirmArchive(false);
      invalidateAll();
    },
  });

  const restoreMutation = useMutation({
    mutationFn: () => restoreZone(zoneId!),
    onSuccess: () => {
      setConfirmPermanentDelete(false);
      setDeleteError(null);
      invalidateAll();
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: () => deleteArchivedZone(zoneId!),
    onSuccess: () => {
      setConfirmPermanentDelete(false);
      setDeleteError(null);
      invalidateAll();
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (err) => {
      setDeleteError(err instanceof Error ? err.message : 'Failed to permanently delete zone.');
    },
  });

  if (!zoneId) return null;
  const zone = detailQuery.data;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Zone details"
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/35"
    >
      <div className="flex h-full w-full max-w-lg flex-col border-l border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            {zone ? (
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300"
                style={{ backgroundColor: zone.color ?? getZoneDefaultColor(zone.zone_type) }}
              />
            ) : null}
            <h2 className="truncate text-sm font-semibold text-foreground">
              {zone ? zone.name : 'Loading zone...'}
            </h2>
            {zone ? (
              <Badge variant={zone.status === 'active' ? 'success' : 'secondary'}>
                {zone.status === 'active' ? 'Active' : 'Archived'}
              </Badge>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close zone detail"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {detailQuery.isPending ? (
            <p className="text-xs text-muted-foreground">Loading zone details...</p>
          ) : detailQuery.isError || !zone ? (
            <p className="text-xs text-destructive">Failed to load zone details.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(zone)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit Zone
                </button>
                {zone.status === 'active' ? (
                  confirmArchive ? (
                    <div className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs">
                      <span className="text-amber-800">Archive zone?</span>
                      <button
                        type="button"
                        onClick={() => archiveMutation.mutate()}
                        className="rounded bg-amber-600 px-2 py-0.5 font-medium text-white"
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
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Restore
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

              <section className="rounded-lg border border-border bg-background p-4">
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Zone Type</dt>
                    <dd className="font-medium text-foreground">{getZoneTypeLabel(zone.zone_type)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Environment</dt>
                    <dd className="font-medium text-foreground">
                      {getEnvironmentDisplay(zone.environment)}
                    </dd>
                  </div>
                  {zone.description ? (
                    <div className="col-span-2">
                      <dt className="text-muted-foreground">Description</dt>
                      <dd className="whitespace-pre-wrap text-foreground">{zone.description}</dd>
                    </div>
                  ) : null}
                </dl>
              </section>

              <section className="rounded-lg border border-border bg-background p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Assigned Components ({zone.components.length})
                </h3>
                {zone.components.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No infrastructure components assigned to this zone yet. Assign a zone from
                    Inventory component details.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-1.5">
                    {zone.components.map((comp) => (
                      <li
                        key={comp.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <ComponentTypeIcon type={comp.component_type} />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{comp.name}</p>
                            {comp.primary_ip ? (
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {comp.primary_ip}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenComponent(comp.id);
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
