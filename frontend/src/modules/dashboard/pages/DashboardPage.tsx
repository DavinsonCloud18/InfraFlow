import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  Info,
  LayoutDashboard,
  Network,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { AppView } from '@/app/layouts/AppShell';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  SummaryCard,
} from '@/components/ui/StateViews';
import {
  fetchDashboardOverview,
  type AttentionItemDto,
  type DistributionItemDto,
} from '@/modules/dashboard/services/dashboardApi';
import { formatTestAge } from '@/modules/testing/constants';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { cn } from '@/utils/cn';

interface DashboardPageProps {
  onNavigateView: (view: AppView) => void;
  onOpenDiagram: (diagramId: string) => void;
  onOpenComponent: (componentId: string) => void;
  onOpenConnection: (connectionId: string) => void;
}

function DistributionBarList({
  title,
  items,
  emptyLabel,
}: {
  title: string;
  items: DistributionItemDto[];
  emptyLabel: string;
}) {
  const total = items.reduce((acc, item) => acc + item.count, 0);
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      {items.length === 0 || total === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((item) => {
            const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
            return (
              <li key={item.key} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 truncate font-medium text-foreground">
                    {item.color ? (
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                    ) : null}
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                    {item.count} ({pct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(4, pct)}%`,
                      backgroundColor: item.color || '#2563eb',
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DashboardPage({
  onNavigateView,
  onOpenDiagram,
  onOpenComponent,
  onOpenConnection,
}: DashboardPageProps) {
  const dateFormat = usePreferencesStore((s) => s.dateFormat);

  const overviewQuery = useQuery({
    queryKey: ['dashboard', 'overview'],
    queryFn: fetchDashboardOverview,
  });

  const formatTimestamp = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    if (dateFormat === 'iso_utc') return d.toISOString();
    return `${formatTestAge(iso).replace(/^Tested /, '')} (${d.toLocaleString()})`;
  };

  const handleOpenAttentionItem = (item: AttentionItemDto) => {
    if (item.entity_type === 'component') onOpenComponent(item.entity_id);
    else if (item.entity_type === 'connection') onOpenConnection(item.entity_id);
    else if (item.entity_type === 'diagram') onOpenDiagram(item.entity_id);
    else if (item.entity_type === 'zone') onNavigateView('zones');
    else if (item.entity_type === 'discovery_session') onNavigateView('discovery');
    else onNavigateView('testing');
  };

  const data = overviewQuery.data;

  return (
    <div data-testid="dashboard-page" className="flex h-full flex-col overflow-hidden bg-background">
      <PageHeader
        title="Operational Dashboard"
        subtitle="Authoritative overview of documented infrastructure, topology diagrams, and connectivity verification."
        icon={<LayoutDashboard className="h-4 w-4 text-primary" aria-hidden="true" />}
        actions={
          <>
            <button
              type="button"
              onClick={() => void overviewQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', overviewQuery.isFetching && 'animate-spin')}
                aria-hidden="true"
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('topology')}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Open Topology Designer
            </button>
          </>
        }
      />

      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {overviewQuery.isPending ? (
          <LoadingState message="Loading infrastructure overview..." />
        ) : overviewQuery.isError || !data ? (
          <ErrorState
            title="Unable to load operational dashboard"
            message={
              overviewQuery.error instanceof Error
                ? overviewQuery.error.message
                : 'Make sure the local InfraFlow backend is running on 127.0.0.1:8000.'
            }
            onRetry={() => void overviewQuery.refetch()}
          />
        ) : (
          <>
            {/* Top Summary Cards */}
            <section
              aria-label="Dashboard summary metrics"
              className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
            >
              <SummaryCard
                label="Active Components"
                value={data.counts.active_components}
                sublabel={`${data.counts.total_components} total (${data.counts.archived_components} archived)`}
                onClick={() => onNavigateView('inventory')}
              />
              <SummaryCard
                label="Active Zones"
                value={data.counts.active_zones}
                sublabel={`${data.counts.total_zones} total zones`}
                onClick={() => onNavigateView('zones')}
              />
              <SummaryCard
                label="Active Connections"
                value={data.counts.active_connections}
                sublabel={`${data.counts.total_connections} total documented`}
                onClick={() => onNavigateView('connections')}
              />
              <SummaryCard
                label="Verified Connections"
                value={data.counts.verified_connections}
                sublabel={
                  data.counts.partially_verified_connections > 0
                    ? `+ ${data.counts.partially_verified_connections} partially verified`
                    : 'Direct applicable tests'
                }
                accentClass="border-emerald-200 bg-emerald-50/50"
                onClick={() => onNavigateView('testing')}
              />
              <SummaryCard
                label="Failed Connections"
                value={data.counts.failed_connections}
                sublabel="Latest direct test failed"
                accentClass={
                  data.counts.failed_connections > 0 ? 'border-red-200 bg-red-50/50' : undefined
                }
                onClick={() => onNavigateView('testing')}
              />
              <SummaryCard
                label="Untested Connections"
                value={data.counts.untested_connections}
                sublabel={
                  data.counts.indirect_only_connections > 0
                    ? `${data.counts.indirect_only_connections} indirect obs. only`
                    : 'No direct test yet'
                }
                onClick={() => onNavigateView('testing')}
              />
            </section>

            {/* Connection Testing Status Breakdown (Authoritative Phase 4 Aggregate Rules) */}
            <section
              aria-label="Connection testing overview"
              className="rounded-lg border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                  Connection Testing Overview (Active Connections)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateView('testing')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                >
                  Open Network Testing
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3 lg:grid-cols-6">
                {[
                  {
                    label: 'All Verified',
                    count: data.counts.verified_connections,
                    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
                    desc: 'All ports succeeded via Direct test',
                  },
                  {
                    label: 'Partially Verified',
                    count: data.counts.partially_verified_connections,
                    badge: 'border-teal-200 bg-teal-50 text-teal-800',
                    desc: 'Some ports verified, others untested',
                  },
                  {
                    label: 'Failed',
                    count: data.counts.failed_connections,
                    badge: 'border-red-200 bg-red-50 text-red-800',
                    desc: 'One or more ports failed direct test',
                  },
                  {
                    label: 'Untested',
                    count: data.counts.untested_connections,
                    badge: 'border-slate-200 bg-slate-100 text-slate-700',
                    desc: 'No applicable direct test recorded',
                  },
                  {
                    label: 'Error / Unknown',
                    count: data.counts.error_or_unknown_connections,
                    badge: 'border-amber-200 bg-amber-50 text-amber-800',
                    desc: 'Execution error or inconclusive',
                  },
                  {
                    label: 'Indirect Only',
                    count: data.counts.indirect_only_connections,
                    badge: 'border-blue-200 bg-blue-50 text-blue-800',
                    desc: 'Local/non-source observation only',
                  },
                ].map((item) => (
                  <div key={item.label} className={cn('rounded-md border p-2.5', item.badge)}>
                    <div className="text-[11px] font-semibold">{item.label}</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums">{item.count}</div>
                    <div className="mt-0.5 text-[10px] opacity-80">{item.desc}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* Infrastructure Distributions */}
            <section
              aria-label="Infrastructure distribution"
              className="grid gap-4 lg:grid-cols-3"
            >
              <DistributionBarList
                title="Components by Type"
                items={data.components_by_type}
                emptyLabel="No active components recorded yet."
              />
              <DistributionBarList
                title="Components by Environment"
                items={data.components_by_environment}
                emptyLabel="No active components recorded yet."
              />
              <DistributionBarList
                title="Components by Zone"
                items={data.components_by_zone}
                emptyLabel="No zones or components recorded yet."
              />
            </section>

            {/* Recent Diagrams & Actionable Attention Items */}
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Recent Diagrams */}
              <section className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Network className="h-3.5 w-3.5" aria-hidden="true" />
                    Recent Diagrams ({data.counts.total_diagrams})
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigateView('topology')}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    View all
                  </button>
                </div>

                {data.recent_diagrams.length === 0 ? (
                  <EmptyState
                    className="mt-3 py-6"
                    title="No topology diagrams have been created."
                    description="Create a diagram to organize components, zones, directional connections, and annotations."
                    action={
                      <button
                        type="button"
                        onClick={() => onNavigateView('topology')}
                        className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Create Diagram
                      </button>
                    }
                  />
                ) : (
                  <ul className="mt-3 space-y-2">
                    {data.recent_diagrams.map((diag) => (
                      <li key={diag.id}>
                        <button
                          type="button"
                          onClick={() => onOpenDiagram(diag.id)}
                          className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-blue-300 hover:bg-muted/40"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {diag.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {diag.component_count} component
                              {diag.component_count === 1 ? '' : 's'} • {diag.connection_count}{' '}
                              connection{diag.connection_count === 1 ? '' : 's'} • Infrastructure /
                              Flow / Testing
                            </p>
                          </div>
                          <div className="shrink-0 text-right text-[10px] text-muted-foreground">
                            <div>{new Date(diag.updated_at).toLocaleDateString()}</div>
                            <span className="font-medium text-blue-600">Open →</span>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Actionable Attention Items */}
              <section className="rounded-lg border border-border bg-card p-4">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  Actionable Attention Items ({data.attention_items.length})
                </h2>

                {data.attention_items.length === 0 ? (
                  <p className="mt-3 rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-800">
                    All documented active components and connections are complete and verified.
                  </p>
                ) : (
                  <ul
                    data-testid="dashboard-attention-list"
                    className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1"
                  >
                    {data.attention_items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleOpenAttentionItem(item)}
                          className={cn(
                            'flex w-full items-start justify-between gap-2 rounded-lg border p-2.5 text-left text-xs transition-colors hover:opacity-90',
                            item.severity === 'error'
                              ? 'border-red-200 bg-red-50/70 text-red-900'
                              : item.severity === 'warning'
                                ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                                : 'border-border bg-background text-foreground hover:border-blue-300',
                          )}
                        >
                          <div className="flex min-w-0 items-start gap-2">
                            {item.severity === 'info' ? (
                              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold">{item.title}</p>
                              <p className="mt-0.5 text-[11px] opacity-80">{item.description}</p>
                            </div>
                          </div>
                          <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Recent Activity */}
            <section className="rounded-lg border border-border bg-card p-4">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Recent Activity
              </h2>
              {data.recent_activity.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  No recent activity recorded yet. Start by creating a component, diagram, or
                  connectivity test.
                </p>
              ) : (
                <ul data-testid="dashboard-activity-list" className="mt-3 divide-y divide-border">
                  {data.recent_activity.map((act) => (
                    <li
                      key={act.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                          {act.entity_type.replace('_', ' ')}
                        </span>
                        <span className="font-semibold text-foreground">{act.entity_name}</span>
                        <span className="ml-2 text-muted-foreground">{act.summary}</span>
                      </div>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {formatTimestamp(act.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
