import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpDown, ChevronLeft, ChevronRight, Copy, Plus, Search, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ComponentDetailDrawer } from '@/modules/inventory/components/ComponentDetailDrawer';
import {
  ComponentFormModal,
  type EditableIpPayload,
} from '@/modules/inventory/components/ComponentFormModal';
import { ComponentTypeIcon } from '@/modules/inventory/components/ComponentTypeIcon';
import { SmartAddComponentsModal } from '@/modules/inventory/components/SmartAddComponentsModal';
import {
  COMPONENT_TYPE_LIST,
  ENVIRONMENT_OPTIONS,
  getComponentTypeDisplay,
  getEnvironmentDisplay,
} from '@/modules/inventory/constants';
import {
  addComponentIp,
  createComponent,
  deleteComponentIp,
  getComponent,
  listComponents,
  updateComponent,
  updateComponentIp,
} from '@/modules/inventory/services/componentsApi';
import type {
  ComponentDetailDto,
  ComponentSortBy,
  ComponentStatusFilter,
  ComponentType,
  EnvironmentType,
  SortOrder,
} from '@/modules/inventory/types';

interface InventoryPageProps {
  initialSelectedComponentId?: string | null;
  onClearInitialSelection?: () => void;
  onOpenDiagram: (diagramId: string) => void;
}

function suggestDuplicateName(name: string): string {
  const match = name.match(/^(.*?)(\d+)$/);
  if (match) {
    const [, prefix, digits] = match;
    const nextNum = String(Number(digits) + 1).padStart(digits.length, '0');
    return `${prefix}${nextNum}`;
  }
  return `${name} (Copy)`;
}

export function InventoryPage({
  initialSelectedComponentId = null,
  onClearInitialSelection,
  onOpenDiagram,
}: InventoryPageProps) {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ComponentType | ''>('');
  const [envFilter, setEnvFilter] = useState<EnvironmentType | ''>('');
  const [statusFilter, setStatusFilter] = useState<ComponentStatusFilter>('active');
  const [sortBy, setSortBy] = useState<ComponentSortBy>('name');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [page, setPage] = useState(1);

  const [selectedDetailId, setSelectedDetailId] = useState<string | null>(
    initialSelectedComponentId,
  );
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSmartAddOpen, setIsSmartAddOpen] = useState(false);
  const [duplicateTemplate, setDuplicateTemplate] = useState<ComponentDetailDto | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [editingComponent, setEditingComponent] = useState<ComponentDetailDto | null>(null);

  const handleDuplicateComponent = async (componentId: string) => {
    setDuplicatingId(componentId);
    try {
      const detail = await getComponent(componentId);
      setDuplicateTemplate({
        ...detail,
        name: suggestDuplicateName(detail.name),
        ip_addresses: detail.ip_addresses.map((ip) => ({ ...ip })),
      });
    } finally {
      setDuplicatingId(null);
    }
  };

  const activeDetailId = selectedDetailId ?? initialSelectedComponentId;

  const listQuery = useQuery({
    queryKey: [
      'components',
      'list',
      { search, typeFilter, envFilter, statusFilter, sortBy, sortOrder, page },
    ],
    queryFn: () =>
      listComponents({
        search,
        type: typeFilter,
        environment: envFilter,
        status: statusFilter,
        sort_by: sortBy,
        sort_order: sortOrder,
        page,
        page_size: 20,
      }),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['components'] });
    void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
  };

  const createMutation = useMutation({
    mutationFn: createComponent,
    onSuccess: () => invalidateAll(),
  });

  const editMutation = useMutation({
    mutationFn: async ({
      id,
      payload,
      originalIps,
      nextIps,
    }: {
      id: string;
      payload: Parameters<typeof updateComponent>[1];
      originalIps: ComponentDetailDto['ip_addresses'];
      nextIps: EditableIpPayload[];
    }) => {
      await updateComponent(id, payload);

      const originalById = new Map(originalIps.map((ip) => [ip.id, ip]));
      const keptIds = new Set(nextIps.map((ip) => ip.ip_id).filter((v): v is string => Boolean(v)));

      // 1. Delete removed IPs
      for (const orig of originalIps) {
        if (!keptIds.has(orig.id)) {
          await deleteComponentIp(id, orig.id);
        }
      }

      // 2. Update existing IPs whose address/label/primary flag changed
      for (const row of nextIps) {
        if (row.ip_id) {
          const orig = originalById.get(row.ip_id);
          if (
            orig &&
            (orig.address !== row.address ||
              (orig.label ?? null) !== row.label ||
              orig.is_primary !== row.is_primary)
          ) {
            await updateComponentIp(id, row.ip_id, {
              address: row.address,
              label: row.label,
              is_primary: row.is_primary,
            });
          }
        }
      }

      // 3. Add newly created IPs
      for (const row of nextIps) {
        if (!row.ip_id) {
          await addComponentIp(id, {
            address: row.address,
            label: row.label,
            is_primary: row.is_primary,
          });
        }
      }
    },
    onSuccess: () => {
      invalidateAll();
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const toggleSort = (col: ComponentSortBy) => {
    if (sortBy === col) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const data = listQuery.data;
  const hasFilters = Boolean(search.trim() || typeFilter || envFilter);

  const getEmptyMessage = (): string => {
    if (search.trim()) {
      return `No components match search "${search.trim()}".`;
    }
    if (typeFilter || envFilter) {
      return 'No components match the selected filters.';
    }
    if (statusFilter === 'archived') {
      return 'No archived components.';
    }
    return 'No infrastructure components registered yet. Click "Add Component" to create your first asset.';
  };

  return (
    <div
      data-testid="inventory-page"
      className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden px-6 py-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-foreground">
            Infrastructure Inventory
          </h1>
          <p className="text-xs text-muted-foreground">
            Authoritative registry of infrastructure assets, specifications, and IP addresses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsSmartAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Smart Add
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Component
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, hostname, IP address, or description..."
            aria-label="Search components"
            className="w-full rounded-md border border-border bg-background py-1.5 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by component type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as ComponentType | '');
            setPage(1);
          }}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
        >
          <option value="">All Types</option>
          {COMPONENT_TYPE_LIST.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by environment"
          value={envFilter}
          onChange={(e) => {
            setEnvFilter(e.target.value as EnvironmentType | '');
            setPage(1);
          }}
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
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as ComponentStatusFilter);
            setPage(1);
          }}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All Statuses</option>
        </select>

        <select
          aria-label="Sort components"
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [col, ord] = e.target.value.split(':') as [ComponentSortBy, SortOrder];
            setSortBy(col);
            setSortOrder(ord);
            setPage(1);
          }}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
        >
          <option value="name:asc">Name (A-Z)</option>
          <option value="name:desc">Name (Z-A)</option>
          <option value="component_type:asc">Type (A-Z)</option>
          <option value="environment:asc">Environment (A-Z)</option>
          <option value="updated_at:desc">Recently Updated</option>
          <option value="created_at:desc">Recently Created</option>
        </select>
      </div>

      {/* Inventory Table */}
      <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-border bg-muted/70 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Name
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('component_type')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Type
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('environment')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Environment
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="px-4 py-2.5">Primary IP</th>
                <th className="px-4 py-2.5">Diagrams</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {listQuery.isPending ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    Loading infrastructure inventory...
                  </td>
                </tr>
              ) : listQuery.isError ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-destructive">
                    Failed to load inventory. Check that the local backend is running.
                  </td>
                </tr>
              ) : data && data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    <p>{getEmptyMessage()}</p>
                    {hasFilters ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setTypeFilter('');
                          setEnvFilter('');
                          setPage(1);
                        }}
                        className="mt-2 rounded-md border border-border bg-background px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        Reset Filters
                      </button>
                    ) : null}
                  </td>
                </tr>
              ) : (
                data?.items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedDetailId(item.id)}
                    className="cursor-pointer transition-colors hover:bg-muted/40"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <ComponentTypeIcon type={item.component_type} />
                        <div className="min-w-0">
                          <div className="font-semibold text-foreground">{item.name}</div>
                          {item.hostname ? (
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {item.hostname}
                            </div>
                          ) : null}
                          {item.hosted_on_name ? (
                            <div className="mt-0.5 text-[10px] text-indigo-600 dark:text-indigo-400">
                              Hosted on: {item.hosted_on_name}
                              {item.shared_infrastructure ? ' • Shared' : ''}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-foreground">
                      {getComponentTypeDisplay(item.component_type, item.custom_type_label)}
                    </td>
                    <td className="px-4 py-2.5 text-foreground">
                      {item.assigned_environments && item.assigned_environments.length > 1 ? (
                        <div className="flex flex-wrap gap-1">
                          {item.assigned_environments.map((env) => (
                            <span
                              key={env}
                              className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium"
                            >
                              {getEnvironmentDisplay(env)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        getEnvironmentDisplay(item.environment, item.custom_environment_label)
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {item.primary_ip ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-foreground">{item.primary_ip}</span>
                          {item.ip_count > 1 ? (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                              +{item.ip_count - 1}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {item.diagram_count}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={item.status === 'active' ? 'success' : 'secondary'}>
                        {item.status === 'active' ? 'Active' : 'Archived'}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        aria-label={`Duplicate ${item.name}`}
                        title="Duplicate component specs with a new IP"
                        disabled={duplicatingId === item.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDuplicateComponent(item.id);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        Duplicate
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data ? (
          <div className="flex items-center justify-between border-t border-border bg-background px-4 py-2 text-xs text-muted-foreground">
            <span>
              Showing {data.items.length} of {data.total} component(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-1 text-foreground hover:bg-muted disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev
              </button>
              <span className="tabular-nums">
                Page {data.page} / {data.total_pages}
              </span>
              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-1 text-foreground hover:bg-muted disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Smart Add Multiple Similar Components Modal */}
      <SmartAddComponentsModal
        open={isSmartAddOpen}
        onClose={() => setIsSmartAddOpen(false)}
        onCreated={() => {
          invalidateAll();
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        }}
      />

      {/* Duplicate Component Modal (pre-filled from existing specs with cleared IP/hostname) */}
      <ComponentFormModal
        isOpen={Boolean(duplicateTemplate)}
        mode="create"
        initialData={duplicateTemplate}
        title="Duplicate Infrastructure Component"
        submitLabel="Create Duplicate"
        isSubmitting={createMutation.isPending}
        onClose={() => setDuplicateTemplate(null)}
        onSubmitCreate={async (payload) => {
          await createMutation.mutateAsync(payload);
          setDuplicateTemplate(null);
        }}
      />

      {/* Create Component Modal */}
      <ComponentFormModal
        isOpen={isCreateOpen}
        mode="create"
        isSubmitting={createMutation.isPending}
        onClose={() => setIsCreateOpen(false)}
        onSubmitCreate={async (payload) => {
          await createMutation.mutateAsync(payload);
        }}
      />

      {/* Edit Component Modal */}
      <ComponentFormModal
        isOpen={Boolean(editingComponent)}
        mode="edit"
        initialData={editingComponent}
        isSubmitting={editMutation.isPending}
        onClose={() => setEditingComponent(null)}
        onSubmitEdit={async (payload, ipAddresses) => {
          if (!editingComponent) return;
          await editMutation.mutateAsync({
            id: editingComponent.id,
            payload,
            originalIps: editingComponent.ip_addresses,
            nextIps: ipAddresses,
          });
        }}
      />

      {/* Component Detail Drawer */}
      <ComponentDetailDrawer
        componentId={activeDetailId}
        onClose={() => {
          setSelectedDetailId(null);
          onClearInitialSelection?.();
        }}
        onEdit={(comp) => setEditingComponent(comp)}
        onOpenDiagram={onOpenDiagram}
      />
    </div>
  );
}
