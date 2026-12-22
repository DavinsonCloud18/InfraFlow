import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ENVIRONMENT_OPTIONS, getEnvironmentDisplay } from '@/modules/inventory/constants';
import type { ComponentStatusFilter, EnvironmentType } from '@/modules/inventory/types';
import { ZoneDetailDrawer } from '@/modules/zones/components/ZoneDetailDrawer';
import { ZoneFormModal } from '@/modules/zones/components/ZoneFormModal';
import {
  getZoneDefaultColor,
  getZoneTypeLabel,
  ZONE_TYPE_LIST,
} from '@/modules/zones/constants';
import { createZone, listZones, updateZone } from '@/modules/zones/services/zonesApi';
import type { ZoneDetailDto, ZoneType } from '@/modules/zones/types';

interface ZonesPageProps {
  onOpenComponent: (componentId: string) => void;
}

export function ZonesPage({ onOpenComponent }: ZonesPageProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [zoneType, setZoneType] = useState<ZoneType | ''>('');
  const [environment, setEnvironment] = useState<EnvironmentType | ''>('');
  const [statusFilter, setStatusFilter] = useState<ComponentStatusFilter>('active');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [editingZone, setEditingZone] = useState<ZoneDetailDto | null>(null);

  const zonesQuery = useQuery({
    queryKey: ['zones', 'list', { search, zoneType, environment, statusFilter }],
    queryFn: () =>
      listZones({
        search,
        zone_type: zoneType,
        environment,
        status: statusFilter,
        page: 1,
        page_size: 50,
      }),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['zones'] });
    void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
    void queryClient.invalidateQueries({ queryKey: ['components'] });
  };

  const createMutation = useMutation({
    mutationFn: createZone,
    onSuccess: () => invalidateAll(),
  });

  const editMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateZone>[1] }) =>
      updateZone(id, payload),
    onSuccess: () => invalidateAll(),
  });

  const items = zonesQuery.data?.items ?? [];

  return (
    <div
      data-testid="zones-page"
      className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden px-6 py-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-foreground">Zone Management</h1>
          <p className="text-xs text-muted-foreground">
            Logical infrastructure zones used for documentation and topology grouping.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Zone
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
            placeholder="Search zones by name..."
            aria-label="Search zones"
            className="w-full rounded-md border border-border bg-background py-1.5 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by zone type"
          value={zoneType}
          onChange={(e) => setZoneType(e.target.value as ZoneType | '')}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
        >
          <option value="">All Zone Types</option>
          {ZONE_TYPE_LIST.map((zt) => (
            <option key={zt.value} value={zt.value}>
              {zt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter zones by environment"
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
          aria-label="Filter zones by status"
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
              <th className="px-4 py-2.5">Zone Name</th>
              <th className="px-4 py-2.5">Zone Type</th>
              <th className="px-4 py-2.5">Environment</th>
              <th className="px-4 py-2.5">Components</th>
              <th className="px-4 py-2.5">Diagrams</th>
              <th className="px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {zonesQuery.isPending ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  Loading zones...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  No zones found. Create a logical zone to organize infrastructure components.
                </td>
              </tr>
            ) : (
              items.map((zone) => (
                <tr
                  key={zone.id}
                  onClick={() => setSelectedZoneId(zone.id)}
                  className="cursor-pointer hover:bg-muted/40"
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full border border-slate-300"
                        style={{ backgroundColor: zone.color ?? getZoneDefaultColor(zone.zone_type) }}
                      />
                      <span className="font-semibold text-foreground">{zone.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-foreground">{getZoneTypeLabel(zone.zone_type)}</td>
                  <td className="px-4 py-2.5 text-foreground">
                    {getEnvironmentDisplay(zone.environment)}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{zone.component_count}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{zone.diagram_count}</td>
                  <td className="px-4 py-2.5">
                    <Badge variant={zone.status === 'active' ? 'success' : 'secondary'}>
                      {zone.status === 'active' ? 'Active' : 'Archived'}
                    </Badge>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ZoneFormModal
        isOpen={isCreateOpen}
        mode="create"
        isSubmitting={createMutation.isPending}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={async (payload) => {
          await createMutation.mutateAsync(payload);
        }}
      />

      <ZoneFormModal
        isOpen={Boolean(editingZone)}
        mode="edit"
        initialData={editingZone}
        isSubmitting={editMutation.isPending}
        onClose={() => setEditingZone(null)}
        onSubmit={async (payload) => {
          if (!editingZone) return;
          await editMutation.mutateAsync({ id: editingZone.id, payload });
        }}
      />

      <ZoneDetailDrawer
        zoneId={selectedZoneId}
        onClose={() => setSelectedZoneId(null)}
        onEdit={(z) => setEditingZone(z)}
        onOpenComponent={onOpenComponent}
      />
    </div>
  );
}
