import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ChevronRight, Cpu, Layers, Plus, RotateCcw, Server } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  archiveComponentAssignment,
  archiveHostingRelationship,
  createComponentAssignment,
  createHostingRelationship,
  getComponentHostingHierarchy,
  HOSTING_RELATIONSHIP_TYPE_LABELS,
  listComponentAssignments,
  restoreComponentAssignment,
  type HostingRelationshipType,
} from '@/modules/hosting/services/hostingApi';
import {
  ENVIRONMENT_OPTIONS,
  getComponentTypeDisplay,
  getEnvironmentDisplay,
} from '@/modules/inventory/constants';
import { listComponents } from '@/modules/inventory/services/componentsApi';
import type { EnvironmentType } from '@/modules/inventory/types';
import { listZones } from '@/modules/zones/services/zonesApi';

interface ComponentEnvironmentAndHostingPanelProps {
  componentId: string;
  componentStatus: 'active' | 'archived';
  onNavigateComponent?: (componentId: string) => void;
}

export function ComponentEnvironmentAndHostingPanel({
  componentId,
  componentStatus,
  onNavigateComponent,
}: ComponentEnvironmentAndHostingPanelProps) {
  const queryClient = useQueryClient();

  // Environment assignment form state
  const [showAddEnv, setShowAddEnv] = useState(false);
  const [newEnv, setNewEnv] = useState<EnvironmentType>('staging');
  const [newZoneId, setNewZoneId] = useState('');
  const [envError, setEnvError] = useState<string | null>(null);

  // Hosting relationship form state
  const [showSetHost, setShowSetHost] = useState(false);
  const [selectedHostId, setSelectedHostId] = useState('');
  const [relType, setRelType] = useState<HostingRelationshipType>('virtual');
  const [hostError, setHostError] = useState<string | null>(null);

  const assignmentsQuery = useQuery({
    queryKey: ['components', 'assignments', componentId],
    queryFn: () => listComponentAssignments(componentId),
  });

  const hostingQuery = useQuery({
    queryKey: ['hosting', 'hierarchy', componentId],
    queryFn: () => getComponentHostingHierarchy(componentId),
  });

  const zonesForEnvQuery = useQuery({
    queryKey: ['zones', 'for-assignment', newEnv],
    queryFn: () => listZones({ environment: newEnv, status: 'active', page: 1, page_size: 100 }),
    enabled: showAddEnv,
  });

  const candidateHostsQuery = useQuery({
    queryKey: ['components', 'hosting-candidates'],
    queryFn: () => listComponents({ status: 'active', page: 1, page_size: 100 }),
    enabled: showSetHost,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['components'] });
    void queryClient.invalidateQueries({ queryKey: ['hosting'] });
    void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
  };

  const addAssignmentMutation = useMutation({
    mutationFn: () =>
      createComponentAssignment(componentId, {
        environment: newEnv,
        zone_id: newZoneId || null,
      }),
    onSuccess: () => {
      setShowAddEnv(false);
      setNewZoneId('');
      setEnvError(null);
      invalidateAll();
    },
    onError: (err) => {
      setEnvError(err instanceof Error ? err.message : 'Failed to assign environment.');
    },
  });

  const archiveAssignmentMutation = useMutation({
    mutationFn: (assignmentId: string) => archiveComponentAssignment(componentId, assignmentId),
    onSuccess: () => invalidateAll(),
  });

  const restoreAssignmentMutation = useMutation({
    mutationFn: (assignmentId: string) => restoreComponentAssignment(componentId, assignmentId),
    onSuccess: () => invalidateAll(),
  });

  const setHostMutation = useMutation({
    mutationFn: () =>
      createHostingRelationship({
        host_component_id: selectedHostId,
        hosted_component_id: componentId,
        relationship_type: relType,
      }),
    onSuccess: () => {
      setShowSetHost(false);
      setSelectedHostId('');
      setHostError(null);
      invalidateAll();
    },
    onError: (err) => {
      setHostError(err instanceof Error ? err.message : 'Failed to create hosting relationship.');
    },
  });

  const archiveHostingMutation = useMutation({
    mutationFn: (relationshipId: string) => archiveHostingRelationship(relationshipId),
    onSuccess: () => invalidateAll(),
  });

  const assignments = Array.isArray(assignmentsQuery.data) ? assignmentsQuery.data : [];
  const hosting = hostingQuery.data && typeof hostingQuery.data === 'object' ? hostingQuery.data : undefined;
  const hostingAncestors = Array.isArray(hosting?.ancestors) ? hosting.ancestors : [];
  const directHosted = Array.isArray(hosting?.direct_hosted_components)
    ? hosting.direct_hosted_components
    : [];
  const candidateHosts = (
    Array.isArray(candidateHostsQuery.data?.items) ? candidateHostsQuery.data.items : []
  ).filter((c) => c.id !== componentId);

  return (
    <div className="space-y-4">
      {/* 1. Environment Assignments */}
      <section
        data-testid="environment-assignments-section"
        className="rounded-lg border border-border bg-background p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Environment Assignments ({assignments.length})
          </h3>
          {componentStatus === 'active' ? (
            <button
              type="button"
              onClick={() => {
                setShowAddEnv((prev) => !prev);
                setEnvError(null);
              }}
              className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Assign Environment
            </button>
          ) : null}
        </div>

        {showAddEnv ? (
          <div className="mt-3 space-y-2 rounded-md border border-border bg-card p-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="assign-env-select" className="block text-[11px] font-medium">
                  Environment
                </label>
                <select
                  id="assign-env-select"
                  value={newEnv}
                  onChange={(e) => {
                    setNewEnv(e.target.value as EnvironmentType);
                    setNewZoneId('');
                  }}
                  className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-xs"
                >
                  {ENVIRONMENT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="assign-zone-select" className="block text-[11px] font-medium">
                  Zone (Optional)
                </label>
                <select
                  id="assign-zone-select"
                  value={newZoneId}
                  onChange={(e) => setNewZoneId(e.target.value)}
                  className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-xs"
                >
                  <option value="">Unassigned</option>
                  {(zonesForEnvQuery.data?.items ?? []).map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {envError ? <p className="text-[11px] text-destructive">{envError}</p> : null}
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowAddEnv(false)}
                className="rounded border border-border px-2.5 py-1 text-[11px] hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={addAssignmentMutation.isPending}
                onClick={() => addAssignmentMutation.mutate()}
                className="rounded bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {addAssignmentMutation.isPending ? 'Saving...' : 'Save Assignment'}
              </button>
            </div>
          </div>
        ) : null}

        {assignments.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">No environment assignments recorded.</p>
        ) : (
          <ul className="mt-2.5 space-y-1.5 text-xs">
            {assignments.map((asgn) => (
              <li
                key={asgn.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-foreground">
                      {getEnvironmentDisplay(asgn.environment, asgn.custom_environment_label)}
                    </span>
                    <Badge variant={asgn.status === 'active' ? 'success' : 'secondary'}>
                      {asgn.status === 'active' ? 'Active' : 'Archived'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Zone: {asgn.zone_name ?? 'Unassigned'} • IPs: {asgn.ip_addresses.length}
                  </p>
                </div>
                {asgn.status === 'active' ? (
                  <button
                    type="button"
                    onClick={() => archiveAssignmentMutation.mutate(asgn.id)}
                    title="Archive this environment assignment (does not archive the component)"
                    className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Archive className="h-3 w-3" aria-hidden="true" />
                    Archive
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => restoreAssignmentMutation.mutate(asgn.id)}
                    className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-700 hover:bg-emerald-100"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Restore
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 2. Hosting Hierarchy Information */}
      <section
        data-testid="hosting-information-section"
        className="rounded-lg border border-border bg-background p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            Hosting Information
          </h3>
          {componentStatus === 'active' && !hosting?.hosted_on ? (
            <button
              type="button"
              onClick={() => {
                setShowSetHost((prev) => !prev);
                setHostError(null);
              }}
              className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Set Host Machine
            </button>
          ) : null}
        </div>

        {showSetHost ? (
          <div className="mt-3 space-y-2 rounded-md border border-border bg-card p-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="host-comp-select" className="block text-[11px] font-medium">
                  Host Component
                </label>
                <select
                  id="host-comp-select"
                  value={selectedHostId}
                  onChange={(e) => setSelectedHostId(e.target.value)}
                  className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-xs"
                >
                  <option value="">Select Physical / Virtual Machine...</option>
                  {candidateHosts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({getComponentTypeDisplay(c.component_type, c.custom_type_label)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="host-rel-type" className="block text-[11px] font-medium">
                  Hosting Type
                </label>
                <select
                  id="host-rel-type"
                  value={relType}
                  onChange={(e) => setRelType(e.target.value as HostingRelationshipType)}
                  className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-xs"
                >
                  <option value="physical">Physical</option>
                  <option value="virtual">Virtual</option>
                  <option value="logical">Logical</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            {hostError ? <p className="text-[11px] text-destructive">{hostError}</p> : null}
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowSetHost(false)}
                className="rounded border border-border px-2.5 py-1 text-[11px] hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedHostId || setHostMutation.isPending}
                onClick={() => setHostMutation.mutate()}
                className="rounded bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {setHostMutation.isPending ? 'Saving...' : 'Save Host'}
              </button>
            </div>
          </div>
        ) : null}

        <div className="mt-2.5 space-y-2.5 text-xs">
          {/* Hosted On & Full Hierarchy Breadcrumb */}
          <div className="rounded-md border border-border bg-card p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground">Hosted On</span>
              {hosting?.hosted_on ? (
                <button
                  type="button"
                  onClick={() => archiveHostingMutation.mutate(hosting.hosted_on!.relationship_id)}
                  className="text-[10px] text-muted-foreground hover:text-destructive hover:underline"
                >
                  Unlink Host
                </button>
              ) : null}
            </div>
            {hosting?.hosted_on ? (
              <>
                <div className="mt-1 flex flex-wrap items-center gap-1 font-medium text-foreground">
                  {[...hostingAncestors].reverse().map((anc) => (
                    <span key={anc.component_id} className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onNavigateComponent?.(anc.component_id)}
                        className="rounded bg-muted px-1.5 py-0.5 text-[11px] hover:underline"
                      >
                        {anc.name}
                      </button>
                      <ChevronRight className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                    </span>
                  ))}
                  <span className="text-[11px] font-semibold text-primary">This Component</span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Hosting Type:{' '}
                  <strong>
                    {HOSTING_RELATIONSHIP_TYPE_LABELS[hosting.hosted_on.relationship_type]}
                  </strong>
                  {hosting.shared_infrastructure ? (
                    <span className="ml-2 rounded-full border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                      Shared Machine
                    </span>
                  ) : null}
                </p>
              </>
            ) : (
              <p className="mt-1 text-muted-foreground">Not hosted on another documented machine.</p>
            )}
          </div>

          {/* Direct Hosted Components */}
          <div className="rounded-md border border-border bg-card p-2.5">
            <span className="text-[11px] font-medium text-muted-foreground">
              Direct Hosted Components ({directHosted.length})
            </span>
            {directHosted.length === 0 ? (
              <p className="mt-1 text-muted-foreground">No components directly hosted here.</p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {directHosted.map((child) => (
                  <li
                    key={child.relationship_id}
                    className="flex items-center justify-between rounded border border-border bg-background px-2 py-1"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigateComponent?.(child.component_id)}
                      className="inline-flex items-center gap-1.5 text-left font-medium text-foreground hover:underline"
                    >
                      <Server className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                      {child.name}
                    </button>
                    <span className="text-[10px] text-muted-foreground">
                      {HOSTING_RELATIONSHIP_TYPE_LABELS[child.relationship_type]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
