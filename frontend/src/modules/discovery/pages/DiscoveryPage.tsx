import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckSquare,
  Download,
  Eye,
  Plus,
  Radar,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  SummaryCard,
} from '@/components/ui/StateViews';
import { DiscoveryHostImportModal } from '@/modules/discovery/components/DiscoveryHostImportModal';
import { NewDiscoverySessionModal } from '@/modules/discovery/components/NewDiscoverySessionModal';
import {
  DISCOVERY_SESSION_STATUS_META,
  HOST_AVAILABILITY_META,
  IMPORT_STATUS_META,
  MATCH_STATUS_META,
  PORT_RESULT_META,
} from '@/modules/discovery/constants';
import {
  bulkImportDiscoveryHosts,
  cancelDiscoverySession,
  excludeDiscoveryHost,
  getDiscoveryOverview,
  getDiscoverySession,
  listDiscoverySessionHosts,
  listDiscoverySessions,
} from '@/modules/discovery/services/discoveryApi';
import type { DiscoveryHostDto } from '@/modules/discovery/types';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

interface DiscoveryPageProps {
  initialSessionId?: string | null;
  onClearInitialSelection?: () => void;
  onOpenComponent?: (componentId: string) => void;
}

export function DiscoveryPage({
  initialSessionId = null,
  onClearInitialSelection,
  onOpenComponent,
}: DiscoveryPageProps) {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialSessionId);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [importTargetHost, setImportTargetHost] = useState<DiscoveryHostDto | null>(null);
  const [inspectedHost, setInspectedHost] = useState<DiscoveryHostDto | null>(null);
  const [selectedHostIds, setSelectedHostIds] = useState<string[]>([]);

  // Filters for hosts table
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [importStatusFilter, setImportStatusFilter] = useState('all');
  const [matchStatusFilter, setMatchStatusFilter] = useState('all');
  const [hostSearch, setHostSearch] = useState('');

  useEffect(() => {
    if (initialSessionId) {
      setSelectedSessionId(initialSessionId);
      onClearInitialSelection?.();
    }
  }, [initialSessionId, onClearInitialSelection]);

  const overviewQuery = useQuery({
    queryKey: ['discovery', 'overview'],
    queryFn: getDiscoveryOverview,
  });

  const sessionsQuery = useQuery({
    queryKey: ['discovery', 'sessions'],
    queryFn: () => listDiscoverySessions({ page: 1, page_size: 50 }),
  });

  useEffect(() => {
    if (!selectedSessionId && sessionsQuery.data && sessionsQuery.data.items.length > 0) {
      setSelectedSessionId(sessionsQuery.data.items[0].id);
    }
  }, [sessionsQuery.data, selectedSessionId]);

  const activeSessionQuery = useQuery({
    queryKey: ['discovery', 'session', selectedSessionId],
    queryFn: () => getDiscoverySession(selectedSessionId!),
    enabled: Boolean(selectedSessionId),
    // Poll ONLY while the selected session is actively running (never background monitoring!)
    refetchInterval: (query) => (query.state.data?.status === 'running' ? 1500 : false),
  });

  const isRunning = activeSessionQuery.data?.status === 'running';

  const hostsQuery = useQuery({
    queryKey: [
      'discovery',
      'hosts',
      selectedSessionId,
      { availabilityFilter, importStatusFilter, matchStatusFilter, hostSearch },
    ],
    queryFn: () =>
      listDiscoverySessionHosts(selectedSessionId!, {
        availability: availabilityFilter,
        import_status: importStatusFilter,
        match_status: matchStatusFilter,
        search: hostSearch || undefined,
        page: 1,
        page_size: 100,
      }),
    enabled: Boolean(selectedSessionId),
    refetchInterval: isRunning ? 1500 : false,
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelDiscoverySession(selectedSessionId!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['discovery'] });
      pushToast('warning', 'Cancellation requested for discovery session.');
    },
  });

  const excludeMutation = useMutation({
    mutationFn: (hostId: string) => excludeDiscoveryHost(hostId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['discovery'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      pushToast('info', 'Discovered host excluded from import.');
    },
  });

  const bulkImportMutation = useMutation({
    mutationFn: async () => {
      const hosts = hostsQuery.data?.items ?? [];
      const toImport = hosts.filter(
        (h) => selectedHostIds.includes(h.id) && h.import_status === 'not_imported',
      );
      return bulkImportDiscoveryHosts(
        toImport.map((h) => ({
          host_id: h.id,
          action: 'create',
          name: `HOST-${h.ip_address.replace(/[:.]/g, '-')}`,
          component_type: 'application_server',
          environment: 'unspecified',
          description: `Bulk imported from Discovery (${h.ip_address})`,
        })),
      );
    },
    onSuccess: (res) => {
      setSelectedHostIds([]);
      void queryClient.invalidateQueries({ queryKey: ['discovery'] });
      void queryClient.invalidateQueries({ queryKey: ['components'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      pushToast('success', `Imported ${res.imported_count} discovered host(s) into Inventory.`);
    },
    onError: (err) => {
      pushToast('error', err instanceof Error ? err.message : 'Bulk import failed.');
    },
  });

  const overview = overviewQuery.data;
  const session = activeSessionQuery.data;
  const hosts = hostsQuery.data?.items ?? [];

  const toggleHostCheck = (hostId: string) => {
    setSelectedHostIds((prev) =>
      prev.includes(hostId) ? prev.filter((id) => id !== hostId) : [...prev, hostId],
    );
  };

  return (
    <div data-testid="discovery-page" className="flex h-full flex-col overflow-hidden bg-background">
      <PageHeader
        title="Infrastructure Discovery"
        subtitle="On-demand, scope-limited host & TCP port discovery from InfraFlow Host. Results require explicit review before entering Inventory."
        icon={<Radar className="h-4 w-4 text-primary" aria-hidden="true" />}
        actions={
          <button
            type="button"
            onClick={() => setIsNewModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New Discovery Session
          </button>
        }
      />

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {/* Overview Summary Cards */}
        <section
          aria-label="Discovery summary"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        >
          <SummaryCard label="Total Sessions" value={overview?.total_sessions ?? 0} />
          <SummaryCard label="Running Sessions" value={overview?.running_sessions ?? 0} />
          <SummaryCard label="Discovered Hosts" value={overview?.total_discovered_hosts ?? 0} />
          <SummaryCard
            label="Awaiting Review"
            value={overview?.awaiting_review_hosts ?? 0}
            accentClass={
              (overview?.awaiting_review_hosts ?? 0) > 0
                ? 'border-sky-200 bg-sky-50/50'
                : undefined
            }
          />
          <SummaryCard
            label="Imported to Inventory"
            value={overview?.imported_hosts ?? 0}
            accentClass="border-emerald-200 bg-emerald-50/50"
          />
        </section>

        {sessionsQuery.isPending ? (
          <LoadingState message="Loading discovery sessions..." />
        ) : sessionsQuery.isError ? (
          <ErrorState
            message="Failed to load discovery sessions."
            onRetry={() => void sessionsQuery.refetch()}
          />
        ) : !sessionsQuery.data || sessionsQuery.data.items.length === 0 ? (
          <EmptyState
            title="No discovery sessions have been executed."
            description="Create a scope-limited, authorized discovery session to probe individual IPs or CIDR ranges and review findings before importing into Inventory."
            action={
              <button
                type="button"
                onClick={() => setIsNewModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Start Discovery
              </button>
            }
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left: Session History List */}
            <aside className="space-y-2 rounded-lg border border-border bg-card p-3.5 lg:col-span-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Session History ({sessionsQuery.data.total})
                </h2>
                <button
                  type="button"
                  onClick={() => void sessionsQuery.refetch()}
                  aria-label="Refresh discovery sessions"
                  className="rounded p-1 text-muted-foreground hover:bg-muted"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <ul className="max-h-[540px] space-y-1.5 overflow-y-auto">
                {sessionsQuery.data.items.map((s) => {
                  const meta = DISCOVERY_SESSION_STATUS_META[s.status];
                  const isSel = s.id === selectedSessionId;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSessionId(s.id);
                          setSelectedHostIds([]);
                          setInspectedHost(null);
                        }}
                        className={cn(
                          'w-full rounded-lg border p-2.5 text-left text-xs transition-colors',
                          isSel
                            ? 'border-primary bg-primary/5'
                            : 'border-border bg-background hover:bg-muted/40',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-foreground">{s.name}</span>
                          <span
                            className={cn(
                              'shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold',
                              meta.badgeClass,
                            )}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                          {s.target_scope}
                        </p>
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          {s.completed_targets}/{s.target_count} targets • {s.awaiting_review_count}{' '}
                          awaiting review • {new Date(s.created_at).toLocaleString()}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            {/* Right: Selected Session Details & Discovered Hosts */}
            <div className="space-y-4 lg:col-span-8">
              {session ? (
                <>
                  <section className="space-y-3 rounded-lg border border-border bg-card p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-semibold text-foreground">{session.name}</h2>
                          <span
                            className={cn(
                              'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                              DISCOVERY_SESSION_STATUS_META[session.status].badgeClass,
                            )}
                          >
                            {DISCOVERY_SESSION_STATUS_META[session.status].label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Execution Origin: <strong>{session.execution_origin}</strong> •
                          Authorization Confirmed:{' '}
                          <strong>{session.authorization_confirmed ? 'Yes' : 'No'}</strong>
                        </p>
                      </div>

                      {session.status === 'running' ? (
                        <button
                          type="button"
                          onClick={() => cancelMutation.mutate()}
                          disabled={cancelMutation.isPending}
                          className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                        >
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                          Cancel Discovery
                        </button>
                      ) : null}
                    </div>

                    {/* Progress bar */}
                    <div>
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>
                          Progress: {session.completed_targets} / {session.target_count} target(s)
                        </span>
                        <span>Errors: {session.error_count}</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{
                            width: `${
                              session.target_count > 0
                                ? Math.min(
                                    100,
                                    Math.round(
                                      (session.completed_targets / session.target_count) * 100,
                                    ),
                                  )
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-2 rounded-md border border-border bg-background p-2.5 text-[11px] sm:grid-cols-3">
                      <div>
                        <dt className="text-muted-foreground">Scope</dt>
                        <dd className="truncate font-mono text-foreground">{session.target_scope}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Methods</dt>
                        <dd className="uppercase text-foreground">
                          {session.discovery_methods.join(', ')}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Ports</dt>
                        <dd className="font-mono text-foreground">
                          {session.selected_ports.length > 0
                            ? session.selected_ports.join(', ')
                            : 'None'}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  {/* Discovered Hosts Filter & Bulk Actions */}
                  <section className="overflow-hidden rounded-lg border border-border bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="search"
                          aria-label="Filter discovered hosts by IP"
                          placeholder="Filter IP..."
                          value={hostSearch}
                          onChange={(e) => setHostSearch(e.target.value)}
                          className="h-7 w-36 rounded-md border border-border bg-background px-2 text-xs"
                        />
                        <select
                          aria-label="Filter by availability"
                          value={availabilityFilter}
                          onChange={(e) => setAvailabilityFilter(e.target.value)}
                          className="h-7 rounded-md border border-border bg-background px-2 text-xs"
                        >
                          <option value="all">All Availability</option>
                          <option value="responsive">Responsive</option>
                          <option value="no_response">No Response</option>
                          <option value="error">Error</option>
                          <option value="not_tested">Not Tested</option>
                        </select>
                        <select
                          aria-label="Filter by import status"
                          value={importStatusFilter}
                          onChange={(e) => setImportStatusFilter(e.target.value)}
                          className="h-7 rounded-md border border-border bg-background px-2 text-xs"
                        >
                          <option value="all">All Review States</option>
                          <option value="not_imported">Awaiting Review</option>
                          <option value="imported">Imported</option>
                          <option value="excluded">Excluded</option>
                        </select>
                        <select
                          aria-label="Filter by inventory match"
                          value={matchStatusFilter}
                          onChange={(e) => setMatchStatusFilter(e.target.value)}
                          className="h-7 rounded-md border border-border bg-background px-2 text-xs"
                        >
                          <option value="all">All Matches</option>
                          <option value="no_match">No Match</option>
                          <option value="exact_ip_match">Exact IP Match</option>
                          <option value="multiple_matches">Multiple Matches</option>
                        </select>
                      </div>

                      {selectedHostIds.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => bulkImportMutation.mutate()}
                          disabled={bulkImportMutation.isPending}
                          className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                        >
                          <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                          Bulk Import ({selectedHostIds.length})
                        </button>
                      ) : null}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                            <th className="w-8 px-3 py-2" />
                            <th className="px-3 py-2">IP Address</th>
                            <th className="px-3 py-2">Availability</th>
                            <th className="px-3 py-2">Open TCP Ports</th>
                            <th className="px-3 py-2">Inventory Match</th>
                            <th className="px-3 py-2">Review Status</th>
                            <th className="px-3 py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {hosts.length === 0 ? (
                            <tr>
                              <td
                                colSpan={7}
                                className="px-4 py-8 text-center text-muted-foreground"
                              >
                                {session.status === 'running'
                                  ? 'Probing targets from InfraFlow Host...'
                                  : 'No discovered hosts match the selected filters.'}
                              </td>
                            </tr>
                          ) : (
                            hosts.map((h) => {
                              const avail = HOST_AVAILABILITY_META[h.host_availability];
                              const match = MATCH_STATUS_META[h.match_status];
                              const imp = IMPORT_STATUS_META[h.import_status];
                              const openPorts = h.port_results.filter((p) => p.result === 'open');
                              return (
                                <tr key={h.id} className="hover:bg-muted/30">
                                  <td className="px-3 py-2">
                                    {h.import_status === 'not_imported' ? (
                                      <input
                                        type="checkbox"
                                        aria-label={`Select ${h.ip_address}`}
                                        checked={selectedHostIds.includes(h.id)}
                                        onChange={() => toggleHostCheck(h.id)}
                                      />
                                    ) : null}
                                  </td>
                                  <td className="px-3 py-2 font-mono font-semibold text-foreground">
                                    {h.ip_address}
                                  </td>
                                  <td className="px-3 py-2">
                                    <span
                                      className={cn(
                                        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                        avail.badgeClass,
                                      )}
                                    >
                                      {avail.label}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 font-mono text-[11px]">
                                    {openPorts.length > 0
                                      ? openPorts.map((p) => p.port).join(', ')
                                      : '—'}
                                  </td>
                                  <td className="px-3 py-2">
                                    <span
                                      className={cn(
                                        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                        match.badgeClass,
                                      )}
                                    >
                                      {match.label}
                                    </span>
                                    {h.matched_components.length > 0 ? (
                                      <div className="mt-0.5 text-[10px] text-muted-foreground">
                                        {h.matched_components.map((c) => c.name).join(', ')}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="px-3 py-2">
                                    <span
                                      className={cn(
                                        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                        imp.badgeClass,
                                      )}
                                    >
                                      {imp.label}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setInspectedHost(h)}
                                        title="View port observations"
                                        className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[11px] hover:bg-muted"
                                      >
                                        <Eye className="h-3 w-3" aria-hidden="true" />
                                        Inspect
                                      </button>
                                      {h.import_status !== 'imported' ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => setImportTargetHost(h)}
                                            className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
                                          >
                                            <Download className="h-3 w-3" aria-hidden="true" />
                                            Import
                                          </button>
                                          {h.import_status !== 'excluded' ? (
                                            <button
                                              type="button"
                                              onClick={() => excludeMutation.mutate(h.id)}
                                              title="Exclude host"
                                              aria-label={`Exclude ${h.ip_address}`}
                                              className="rounded border border-border bg-background p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                            >
                                              <Ban className="h-3 w-3" aria-hidden="true" />
                                            </button>
                                          ) : null}
                                        </>
                                      ) : h.import_records[0] && onOpenComponent ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenComponent(h.import_records[0].component_id)
                                          }
                                          className="text-[11px] font-medium text-blue-600 hover:underline"
                                        >
                                          Open →
                                        </button>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Host Detail Panel (Port Results) */}
                  {inspectedHost ? (
                    <section
                      data-testid="discovery-host-detail"
                      className="rounded-lg border border-border bg-card p-4 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-foreground">
                          Port Observations — {inspectedHost.ip_address}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setInspectedHost(null)}
                          className="rounded p-1 text-muted-foreground hover:bg-muted"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      {inspectedHost.port_results.length === 0 ? (
                        <p className="mt-2 text-muted-foreground">
                          No TCP port probes were executed for this host.
                        </p>
                      ) : (
                        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                          {inspectedHost.port_results.map((pr) => (
                            <li
                              key={pr.id}
                              className="flex items-center justify-between rounded border border-border bg-background px-2.5 py-1.5"
                            >
                              <span className="font-mono font-semibold">
                                TCP : {pr.port}
                              </span>
                              <div className="flex items-center gap-2">
                                {pr.response_time_ms != null ? (
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    {pr.response_time_ms}ms
                                  </span>
                                ) : null}
                                <span
                                  className={cn(
                                    'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                    PORT_RESULT_META[pr.result].badgeClass,
                                  )}
                                >
                                  {PORT_RESULT_META[pr.result].label}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>

      <NewDiscoverySessionModal
        open={isNewModalOpen}
        limits={overview?.limits}
        onClose={() => setIsNewModalOpen(false)}
        onSessionStarted={(created) => setSelectedSessionId(created.id)}
      />

      <DiscoveryHostImportModal
        host={importTargetHost}
        onClose={() => setImportTargetHost(null)}
      />
    </div>
  );
}
