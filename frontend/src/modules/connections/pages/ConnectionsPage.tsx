import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ConnectionDetailDrawer } from '@/modules/connections/components/ConnectionDetailDrawer';
import { ConnectionFormModal } from '@/modules/connections/components/ConnectionFormModal';
import {
  formatConnectionPortsLabel,
  PROTOCOL_OPTIONS,
} from '@/modules/connections/constants';
import {
  createConnection,
  listConnections,
  updateConnection,
} from '@/modules/connections/services/connectionsApi';
import type { ConnectionDetailDto, ConnectionProtocol } from '@/modules/connections/types';
import { ENVIRONMENT_OPTIONS, getEnvironmentDisplay } from '@/modules/inventory/constants';
import type { ComponentStatusFilter, EnvironmentType } from '@/modules/inventory/types';

interface ConnectionsPageProps {
  initialConnectionId?: string | null;
  onClearInitialSelection?: () => void;
  onOpenDiagram: (diagramId: string) => void;
}

export function ConnectionsPage({
  initialConnectionId = null,
  onClearInitialSelection,
  onOpenDiagram,
}: ConnectionsPageProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [environment, setEnvironment] = useState<EnvironmentType | ''>('');
  const [protocol, setProtocol] = useState<ConnectionProtocol | ''>('');
  const [portFilter, setPortFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<ComponentStatusFilter>('active');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialConnectionId);
  const [editingConn, setEditingConn] = useState<ConnectionDetailDto | null>(null);

  const activeDetailId = selectedId ?? initialConnectionId;
  const parsedPort = portFilter.trim() ? Number(portFilter.trim()) : null;

  const connectionsQuery = useQuery({
    queryKey: [
      'connections',
      'list',
      { search, environment, protocol, parsedPort, statusFilter },
    ],
    queryFn: () =>
      listConnections({
        search,
        environment,
        protocol,
        port: parsedPort && Number.isInteger(parsedPort) ? parsedPort : null,
        status: statusFilter,
        page: 1,
        page_size: 50,
      }),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['connections'] });
    void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
  };

  const createMutation = useMutation({
    mutationFn: createConnection,
    onSuccess: () => invalidateAll(),
  });

  const editMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateConnection>[1] }) =>
      updateConnection(id, payload),
    onSuccess: () => invalidateAll(),
  });

  const items = connectionsQuery.data?.items ?? [];

  return (
    <div
      data-testid="connections-page"
      className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden px-6 py-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-foreground">
            Connection Management
          </h1>
          <p className="text-xs text-muted-foreground">
            Documented directional network relationships, protocols, and ports (documentation only;
            connectivity testing is introduced in Phase 4).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Connection
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by component, hostname, IP, or connection name..."
            aria-label="Search connections"
            className="w-full rounded-md border border-border bg-background py-1.5 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter connections by environment"
          value={environment}
          onChange={(e) => setEnvironment(e.target.value as EnvironmentType | '')}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
        >
          <option value="">All Environments</option>
          {ENVIRONMENT_OPTIONS.map((env) => (
            <option key={env.value} value={env.value}>
              {env.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter connections by protocol"
          value={protocol}
          onChange={(e) => setProtocol(e.target.value as ConnectionProtocol | '')}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
        >
          <option value="">All Protocols</option>
          {PROTOCOL_OPTIONS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>

        <input
          type="number"
          min={1}
          max={65535}
          value={portFilter}
          onChange={(e) => setPortFilter(e.target.value)}
          placeholder="Port..."
          aria-label="Filter by port"
          className="w-24 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
        />

        <select
          aria-label="Filter connections by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ComponentStatusFilter)}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All Statuses</option>
        </select>
      </div>

      <div className="mt-4 flex-1 overflow-auto rounded-lg border border-border bg-card">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 border-b border-border bg-muted/70 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5">Connection</th>
              <th className="px-4 py-2.5">Direction (Source → Destination)</th>
              <th className="px-4 py-2.5">Protocol / Ports</th>
              <th className="px-4 py-2.5">Environment</th>
              <th className="px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {connectionsQuery.isPending ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  Loading connections...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  No connections documented yet.
                </td>
              </tr>
            ) : (
              items.map((conn) => (
                <tr
                  key={conn.id}
                  onClick={() => setSelectedId(conn.id)}
                  className="cursor-pointer hover:bg-muted/40"
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-foreground">
                        {conn.name || conn.purpose || 'Direct connection'}
                      </span>
                      {conn.requires_attention ? (
                        <span
                          title="Endpoint component is archived"
                          className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
                        >
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Attention
                        </span>
                      ) : null}
                    </div>
                    {conn.name && conn.purpose ? (
                      <div className="text-[11px] text-muted-foreground">{conn.purpose}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <span>{conn.source_component_name}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      <span>{conn.destination_component_name}</span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-foreground">
                    {formatConnectionPortsLabel(conn.ports)}
                  </td>
                  <td className="px-4 py-2.5 text-foreground">
                    {getEnvironmentDisplay(conn.environment)}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={conn.status === 'active' ? 'success' : 'secondary'}>
                      {conn.status === 'active' ? 'Active' : 'Archived'}
                    </Badge>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConnectionFormModal
        isOpen={isCreateOpen}
        mode="create"
        isSubmitting={createMutation.isPending}
        onClose={() => setIsCreateOpen(false)}
        onSelectExisting={(connId) => {
          setIsCreateOpen(false);
          setSelectedId(connId);
        }}
        onSubmit={async (payload) => {
          await createMutation.mutateAsync(payload);
        }}
      />

      <ConnectionFormModal
        isOpen={Boolean(editingConn)}
        mode="edit"
        initialData={editingConn}
        isSubmitting={editMutation.isPending}
        onClose={() => setEditingConn(null)}
        onSubmit={async (payload) => {
          if (!editingConn) return;
          await editMutation.mutateAsync({ id: editingConn.id, payload });
        }}
      />

      <ConnectionDetailDrawer
        connectionId={activeDetailId}
        onClose={() => {
          setSelectedId(null);
          onClearInitialSelection?.();
        }}
        onEdit={(c) => setEditingConn(c)}
        onOpenDiagram={onOpenDiagram}
      />
    </div>
  );
}
