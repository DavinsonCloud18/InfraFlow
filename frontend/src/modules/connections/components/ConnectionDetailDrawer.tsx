import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowRight,
  ClipboardCheck,
  ExternalLink,
  Eye,
  History,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  archiveConnection,
  deleteArchivedConnection,
  getConnection,
  restoreConnection,
} from '@/modules/connections/services/connectionsApi';
import type { ConnectionDetailDto } from '@/modules/connections/types';
import { getEnvironmentDisplay } from '@/modules/inventory/constants';
import {
  NetworkTestModal,
  type NetworkTestModalContext,
} from '@/modules/testing/components/NetworkTestModal';
import { TestRecordDetailModal } from '@/modules/testing/components/TestRecordDetailModal';
import {
  APPLICABILITY_META,
  CONNECTION_OVERALL_STATUS_META,
  EXECUTION_METHOD_META,
  PORT_STATUS_META,
  TEST_RESULT_META,
  formatTestAge,
} from '@/modules/testing/constants';
import {
  getConnectionNetworkTests,
  getConnectionTestingSummary,
} from '@/modules/testing/services/networkTestsApi';
import type { NetworkTestDto } from '@/modules/testing/types';
import { cn } from '@/utils/cn';

interface ConnectionDetailDrawerProps {
  connectionId: string | null;
  onClose: () => void;
  onEdit: (connection: ConnectionDetailDto) => void;
  onOpenDiagram: (diagramId: string) => void;
}

export function ConnectionDetailDrawer({
  connectionId,
  onClose,
  onEdit,
  onOpenDiagram,
}: ConnectionDetailDrawerProps) {
  const queryClient = useQueryClient();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [testModalState, setTestModalState] = useState<{
    open: boolean;
    context?: NetworkTestModalContext;
  }>({ open: false });
  const [selectedTestRecord, setSelectedTestRecord] = useState<NetworkTestDto | null>(null);

  const detailQuery = useQuery({
    queryKey: ['connections', 'detail', connectionId],
    queryFn: () => getConnection(connectionId!),
    enabled: Boolean(connectionId),
  });

  const testingSummaryQuery = useQuery({
    queryKey: ['network-tests', 'connection-summary', connectionId],
    queryFn: () => getConnectionTestingSummary(connectionId!),
    enabled: Boolean(connectionId),
  });

  const historyQuery = useQuery({
    queryKey: ['network-tests', 'connection-history', connectionId],
    queryFn: () => getConnectionNetworkTests(connectionId!, { page: 1, page_size: 20 }),
    enabled: Boolean(connectionId) && showHistory,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['connections'] });
    void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
  };

  const archiveMutation = useMutation({
    mutationFn: () => archiveConnection(connectionId!),
    onSuccess: () => {
      setConfirmArchive(false);
      invalidateAll();
    },
  });

  const restoreMutation = useMutation({
    mutationFn: () => restoreConnection(connectionId!),
    onSuccess: () => {
      setConfirmPermanentDelete(false);
      setDeleteError(null);
      invalidateAll();
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: () => deleteArchivedConnection(connectionId!),
    onSuccess: () => {
      setConfirmPermanentDelete(false);
      setDeleteError(null);
      invalidateAll();
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (err) => {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to permanently delete connection.',
      );
    },
  });

  if (!connectionId) return null;
  const conn = detailQuery.data;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connection details"
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/35"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-semibold text-foreground">
              {conn
                ? conn.name || `${conn.source_component.name} → ${conn.destination_component.name}`
                : 'Loading connection...'}
            </h2>
            {conn ? (
              <Badge variant={conn.status === 'active' ? 'success' : 'secondary'}>
                {conn.status === 'active' ? 'Active' : 'Archived'}
              </Badge>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connection detail"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {detailQuery.isPending ? (
            <p className="text-xs text-muted-foreground">Loading connection details...</p>
          ) : detailQuery.isError || !conn ? (
            <p className="text-xs text-destructive">Failed to load connection details.</p>
          ) : (
            <>
              {conn.requires_attention ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Requires Attention:</strong> One or both endpoint components are
                    currently archived. Existing documentation is preserved.
                  </span>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(conn)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit Connection
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setTestModalState({
                      open: true,
                      context: {
                        initialTab: 'local',
                        initialTestType: conn.ports.some((p) => p.protocol === 'tcp')
                          ? 'tcp'
                          : 'icmp',
                        connectionId: conn.id,
                        defaultDestinationIp: conn.destination_component.primary_ip,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Run Local Test
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setTestModalState({
                      open: true,
                      context: {
                        initialTab: 'pam',
                        initialTestType: conn.ports.some((p) => p.protocol === 'tcp')
                          ? 'tcp'
                          : 'icmp',
                        connectionId: conn.id,
                        defaultDestinationIp: conn.destination_component.primary_ip,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 hover:bg-violet-100"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Record PAM Test
                </button>

                <button
                  type="button"
                  onClick={() => setShowHistory((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  {showHistory ? 'Hide Test History' : 'View Test History'}
                </button>

                {conn.status === 'active' ? (
                  confirmArchive ? (
                    <div className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs">
                      <span className="text-amber-800">Archive connection?</span>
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

              {/* Directional Endpoints */}
              <div className="grid gap-3 sm:grid-cols-2">
                <section className="rounded-lg border border-border bg-background p-3.5 text-xs">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Source (Initiator)
                  </p>
                  <p className="mt-1 font-semibold text-foreground">{conn.source_component.name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {conn.source_component.hostname ?? '—'}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Zone: <span className="text-foreground">{conn.source_component.zone_name ?? 'Unassigned'}</span>
                  </p>
                  <p className="font-mono text-[11px] text-foreground">
                    IP: {conn.source_component.primary_ip ?? '—'}
                  </p>
                </section>

                <section className="rounded-lg border border-border bg-background p-3.5 text-xs">
                  <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    Destination (Target)
                  </p>
                  <p className="mt-1 font-semibold text-foreground">
                    {conn.destination_component.name}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {conn.destination_component.hostname ?? '—'}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Zone: <span className="text-foreground">{conn.destination_component.zone_name ?? 'Unassigned'}</span>
                  </p>
                  <p className="font-mono text-[11px] text-foreground">
                    IP: {conn.destination_component.primary_ip ?? '—'}
                  </p>
                </section>
              </div>

              {/* General Info */}
              <section className="rounded-lg border border-border bg-background p-4 text-xs">
                <dl className="grid grid-cols-2 gap-3">
                  <div>
                    <dt className="text-muted-foreground">Environment</dt>
                    <dd className="font-medium text-foreground">
                      {getEnvironmentDisplay(conn.environment)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Purpose</dt>
                    <dd className="font-medium text-foreground">{conn.purpose ?? '—'}</dd>
                  </div>
                  {conn.description ? (
                    <div className="col-span-2">
                      <dt className="text-muted-foreground">Description</dt>
                      <dd className="whitespace-pre-wrap text-foreground">{conn.description}</dd>
                    </div>
                  ) : null}
                </dl>
              </section>

              {/* Testing Summary (Derived Strictly from Applicable Direct Tests) */}
              <section
                data-testid="connection-testing-summary"
                className="rounded-lg border border-border bg-background p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Testing Summary
                    </h3>
                  </div>
                  {testingSummaryQuery.data?.overall_status &&
                  testingSummaryQuery.data.overall_status in CONNECTION_OVERALL_STATUS_META ? (
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                          CONNECTION_OVERALL_STATUS_META[testingSummaryQuery.data.overall_status]
                            .badgeClass,
                        )}
                      >
                        {
                          CONNECTION_OVERALL_STATUS_META[testingSummaryQuery.data.overall_status]
                            .label
                        }
                      </span>
                      {testingSummaryQuery.data.has_indirect_observations ? (
                        <span
                          className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700"
                          title="Indirect observations exist from another execution origin and do not mark this Connection as Verified."
                        >
                          Indirect Obs.
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {testingSummaryQuery.data?.has_indirect_observations &&
                !testingSummaryQuery.data.latest_applicable_test ? (
                  <p className="mt-2 rounded border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-800">
                    Only indirect observations (e.g. from{' '}
                    <strong>
                      {testingSummaryQuery.data.latest_indirect_test?.execution_origin}
                    </strong>
                    ) exist. Record a Direct PAM test from{' '}
                    <strong>{conn.source_component.name}</strong> to verify this documented
                    direction.
                  </p>
                ) : null}

                {Array.isArray(testingSummaryQuery.data?.ports) ? (
                  <ul className="mt-2.5 space-y-2">
                    {testingSummaryQuery.data.ports.map((ps) => {
                      const statusMeta = PORT_STATUS_META[ps.status];
                      const latest = ps.latest_applicable_test;
                      return (
                        <li
                          key={ps.connection_port_id}
                          className="rounded-md border border-border bg-card p-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold uppercase text-foreground">
                              {ps.protocol}
                              {ps.port != null ? ` : ${ps.port}` : ''}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={cn(
                                  'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                                  statusMeta.badgeClass,
                                )}
                              >
                                {statusMeta.label}
                              </span>
                              {ps.has_indirect_observations ? (
                                <span className="rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700">
                                  Indirect
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {latest ? (
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={cn(
                                    'rounded-full border px-1.5 py-0.5 text-[10px] font-semibold',
                                    EXECUTION_METHOD_META[latest.execution_method].badgeClass,
                                  )}
                                >
                                  {EXECUTION_METHOD_META[latest.execution_method].label}
                                </span>
                                <span>Origin: {latest.execution_origin}</span>
                                <span>• {formatTestAge(latest.tested_at)}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedTestRecord(latest)}
                                className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                Details
                              </button>
                            </div>
                          ) : ps.latest_indirect_test ? (
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-700">
                              <span>
                                Indirect ({ps.latest_indirect_test.execution_origin}):{' '}
                                {TEST_RESULT_META[ps.latest_indirect_test.result].label} •{' '}
                                {formatTestAge(ps.latest_indirect_test.tested_at)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSelectedTestRecord(ps.latest_indirect_test)}
                                className="inline-flex items-center gap-1 hover:underline"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                View
                              </button>
                            </div>
                          ) : (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              No applicable test recorded for this port yet.
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                {showHistory ? (
                  <div className="mt-3 border-t border-border pt-3">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Connection Test History
                    </h4>
                    {historyQuery.isPending ? (
                      <p className="mt-1.5 text-xs text-muted-foreground">Loading history...</p>
                    ) : !historyQuery.data || historyQuery.data.items.length === 0 ? (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        No tests recorded for this connection yet.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {historyQuery.data.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-2 rounded border border-border bg-card px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-semibold uppercase">
                                {item.test_type}
                                {item.destination_port != null ? `:${item.destination_port}` : ''}
                              </span>{' '}
                              <span className="font-medium text-foreground">
                                {item.execution_origin}
                              </span>{' '}
                              <span className="text-muted-foreground">
                                ({EXECUTION_METHOD_META[item.execution_method].label}
                                {item.applicability
                                  ? ` • ${APPLICABILITY_META[item.applicability].label}`
                                  : ''}
                                ) • {formatTestAge(item.tested_at)}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={cn(
                                  'rounded-full border px-1.5 py-0.5 text-[10px] font-semibold',
                                  TEST_RESULT_META[item.result].badgeClass,
                                )}
                              >
                                {TEST_RESULT_META[item.result].label}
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
                    )}
                  </div>
                ) : null}
              </section>

              {/* Protocol & Ports */}
              <section className="rounded-lg border border-border bg-background p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Protocol &amp; Ports ({conn.ports.length})
                </h3>
                <table className="mt-2.5 w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-[11px] text-muted-foreground">
                      <th className="py-1.5">Protocol</th>
                      <th className="py-1.5">Port</th>
                      <th className="py-1.5">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {conn.ports.map((p) => (
                      <tr key={p.id}>
                        <td className="py-1.5 font-semibold uppercase">{p.protocol}</td>
                        <td className="py-1.5 font-mono">{p.port ?? '—'}</td>
                        <td className="py-1.5 text-muted-foreground">{p.description ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {/* Linked Diagrams */}
              <section className="rounded-lg border border-border bg-background p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Visualized in Diagrams ({conn.diagrams.length})
                </h3>
                {conn.diagrams.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Not placed on any diagram yet.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {conn.diagrams.map((ref) => (
                      <li
                        key={`${ref.diagram_id}-${ref.edge_id}`}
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
            </>
          )}
        </div>
      </div>

      <NetworkTestModal
        open={testModalState.open}
        context={testModalState.context}
        onClose={() => setTestModalState({ open: false })}
      />

      <TestRecordDetailModal
        record={selectedTestRecord}
        onClose={() => setSelectedTestRecord(null)}
      />
    </div>
  );
}
