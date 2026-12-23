import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Eye,
  Group,
  Link2,
  Play,
  Plus,
  Trash2,
  Ungroup,
  Unlink,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  getComponentTypeDisplay,
  getEnvironmentDisplay,
} from '@/modules/inventory/constants';
import { addComponentIp } from '@/modules/inventory/services/componentsApi';
import type { NetworkTestModalContext } from '@/modules/testing/components/NetworkTestModal';
import {
  CONNECTION_OVERALL_STATUS_META,
  EXECUTION_METHOD_META,
  PORT_STATUS_META,
  formatTestAge,
} from '@/modules/testing/constants';
import type { ConnectionTestingSummaryDto, NetworkTestDto } from '@/modules/testing/types';
import {
  EDGE_TYPE_OPTIONS,
  STROKE_STYLE_OPTIONS,
  VISUAL_NODE_TYPE_LIST,
} from '@/modules/topology/constants';
import type { EdgeType, StrokeStyle, VisualNodeType } from '@/modules/topology/types';
import { getZoneTypeLabel } from '@/modules/zones/constants';
import { useTopologyStore } from '@/stores';
import { cn } from '@/utils/cn';

interface RightPropertiesPanelProps {
  connectionTestingSummaries?: Record<string, ConnectionTestingSummaryDto>;
  onRequestLinkNode: (nodeId: string) => void;
  onUnlinkNode: (nodeId: string) => void;
  onOpenComponentDetail: (componentId: string) => void;
  onRemoveDiagramZone: (diagramZoneId: string) => void;
  onSetNodeDiagramZone: (nodeId: string, diagramZoneId: string | null) => void;
  onRequestLinkEdge: (edgeId: string, mode: 'link-existing-edge' | 'create-from-edge') => void;
  onUnlinkEdge: (edgeId: string) => void;
  onOpenConnectionDetail: (connectionId: string) => void;
  onOpenNetworkTest?: (context: NetworkTestModalContext) => void;
  onInspectTestRecord?: (record: NetworkTestDto) => void;
}

export function RightPropertiesPanel({
  connectionTestingSummaries,
  onRequestLinkNode,
  onUnlinkNode,
  onOpenComponentDetail,
  onRemoveDiagramZone,
  onSetNodeDiagramZone,
  onRequestLinkEdge,
  onUnlinkEdge,
  onOpenConnectionDetail,
  onOpenNetworkTest,
  onInspectTestRecord,
}: RightPropertiesPanelProps) {
  const diagramZones = useTopologyStore((s) => s.diagramZones);
  const nodes = useTopologyStore((s) => s.nodes);
  const edges = useTopologyStore((s) => s.edges);
  const annotations = useTopologyStore((s) => s.annotations);
  const selectedZoneId = useTopologyStore((s) => s.selectedZoneId);
  const selectedZoneIds = useTopologyStore((s) => s.selectedZoneIds);
  const selectedNodeIds = useTopologyStore((s) => s.selectedNodeIds);
  const selectedEdgeIds = useTopologyStore((s) => s.selectedEdgeIds);
  const selectedAnnotationId = useTopologyStore((s) => s.selectedAnnotationId);
  const selectedAnnotationIds = useTopologyStore((s) => s.selectedAnnotationIds);
  const visualizationMode = useTopologyStore((s) => s.visualizationMode);

  const beginInteraction = useTopologyStore((s) => s.beginInteraction);
  const commitInteraction = useTopologyStore((s) => s.commitInteraction);
  const setSelection = useTopologyStore((s) => s.setSelection);
  const updateDiagramZone = useTopologyStore((s) => s.updateDiagramZone);
  const updateNode = useTopologyStore((s) => s.updateNode);
  const updateEdge = useTopologyStore((s) => s.updateEdge);
  const updateAnnotation = useTopologyStore((s) => s.updateAnnotation);
  const groupSelectedNodes = useTopologyStore((s) => s.groupSelectedNodes);
  const ungroupSelectedNodes = useTopologyStore((s) => s.ungroupSelectedNodes);
  const duplicateSelection = useTopologyStore((s) => s.duplicateSelection);
  const requestDeleteSelection = useTopologyStore((s) => s.requestDeleteSelection);
  const queryClient = useQueryClient();

  const [isAddingIp, setIsAddingIp] = useState(false);
  const [newIpAddress, setNewIpAddress] = useState('');
  const [newIpPrimary, setNewIpPrimary] = useState(true);
  const [ipError, setIpError] = useState<string | null>(null);

  const addIpMutation = useMutation({
    mutationFn: async (params: { componentId: string; address: string; isPrimary: boolean }) =>
      addComponentIp(params.componentId, {
        address: params.address,
        is_primary: params.isPrimary,
      }),
    onSuccess: (createdIp, variables) => {
      // Sync linkedComponent IP list across all nodes in the current diagram immediately
      useTopologyStore.setState((state) => ({
        nodes: state.nodes.map((node) => {
          if (node.componentId !== variables.componentId || !node.linkedComponent) return node;
          const prevIps = node.linkedComponent.ip_addresses.map((ip) =>
            createdIp.is_primary ? { ...ip, is_primary: false } : ip,
          );
          const nextIps = [...prevIps, createdIp];
          const primaryIp =
            nextIps.find((ip) => ip.is_primary)?.address ??
            node.linkedComponent.primary_ip ??
            createdIp.address;
          return {
            ...node,
            linkedComponent: {
              ...node.linkedComponent,
              primary_ip: primaryIp,
              ip_addresses: nextIps,
            },
          };
        }),
      }));
      setNewIpAddress('');
      setIpError(null);
      setIsAddingIp(false);
      void queryClient.invalidateQueries({ queryKey: ['components'] });
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
    },
    onError: (err) => {
      setIpError(err instanceof Error ? err.message : 'Failed to add IP address.');
    },
  });

  const totalSelected =
    selectedNodeIds.length +
    selectedEdgeIds.length +
    selectedZoneIds.length +
    selectedAnnotationIds.length;
  const totalGroupableSelected =
    selectedNodeIds.length + selectedZoneIds.length + selectedAnnotationIds.length;
  const hasGroupedSelection =
    nodes.some((n) => selectedNodeIds.includes(n.id) && Boolean(n.styleData.group_id)) ||
    diagramZones.some((z) => selectedZoneIds.includes(z.id) && Boolean(z.visualSettings.group_id)) ||
    annotations.some((a) => selectedAnnotationIds.includes(a.id) && Boolean(a.styleData.group_id));

  const selectedZone =
    totalSelected === 1 && selectedZoneId
      ? diagramZones.find((z) => z.id === selectedZoneId) ?? null
      : null;
  const singleNode =
    totalSelected === 1 && selectedNodeIds.length === 1
      ? nodes.find((n) => n.id === selectedNodeIds[0]) ?? null
      : null;
  const singleEdge =
    totalSelected === 1 && selectedEdgeIds.length === 1
      ? edges.find((e) => e.id === selectedEdgeIds[0]) ?? null
      : null;
  const selectedAnnotation =
    totalSelected === 1 && selectedAnnotationId
      ? annotations.find((a) => a.id === selectedAnnotationId) ?? null
      : null;

  return (
    <aside
      aria-label="Element properties"
      className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Properties
        </h2>
        <span
          data-testid="properties-active-mode"
          className={cn(
            'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
            visualizationMode === 'testing'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : visualizationMode === 'network_flow'
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-100 text-slate-700',
          )}
        >
          {visualizationMode === 'testing'
            ? 'Testing View'
            : visualizationMode === 'network_flow'
              ? 'Network Flow'
              : 'Infrastructure'}
        </span>
      </div>

      {/* Case 0: Diagram Zone Selected */}
      {selectedZone ? (
        <div className="mt-3 space-y-4" data-testid="zone-properties-panel">
          <div className="space-y-2 rounded-lg border border-border bg-background p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Infrastructure Zone
              </p>
              {selectedZone.linkedZone ? (
                <Badge
                  variant={selectedZone.linkedZone.status === 'active' ? 'success' : 'secondary'}
                >
                  {selectedZone.linkedZone.status === 'active' ? 'Active' : 'Archived'}
                </Badge>
              ) : null}
            </div>
            <p className="font-semibold text-foreground">
              {selectedZone.linkedZone?.name ?? selectedZone.zoneId}
            </p>
            {selectedZone.linkedZone ? (
              <dl className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <dt className="text-muted-foreground">Type</dt>
                  <dd className="text-foreground">
                    {getZoneTypeLabel(selectedZone.linkedZone.zone_type)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Environment</dt>
                  <dd className="text-foreground">
                    {getEnvironmentDisplay(selectedZone.linkedZone.environment)}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Assigned Components (Inventory)</dt>
                  <dd className="font-medium text-foreground">
                    {selectedZone.linkedZone.component_count}
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>

          <div className="space-y-3 border-t border-border pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Visual Container (Diagram Only)
            </p>
              <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="zone-pos-x" className="block text-xs text-muted-foreground">
                  X
                </label>
                <input
                  id="zone-pos-x"
                  type="number"
                  value={Math.round(selectedZone.positionX)}
                  onFocus={beginInteraction}
                  onBlur={commitInteraction}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) {
                      updateDiagramZone(selectedZone.id, { positionX: v }, { recordHistory: false });
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label htmlFor="zone-pos-y" className="block text-xs text-muted-foreground">
                  Y
                </label>
                <input
                  id="zone-pos-y"
                  type="number"
                  value={Math.round(selectedZone.positionY)}
                  onFocus={beginInteraction}
                  onBlur={commitInteraction}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) {
                      updateDiagramZone(selectedZone.id, { positionY: v }, { recordHistory: false });
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label htmlFor="zone-width" className="block text-xs text-muted-foreground">
                  Width
                </label>
                <input
                  id="zone-width"
                  type="number"
                  min={160}
                  value={Math.round(selectedZone.width)}
                  onFocus={beginInteraction}
                  onBlur={commitInteraction}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) {
                      updateDiagramZone(selectedZone.id, { width: v }, { recordHistory: false });
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label htmlFor="zone-height" className="block text-xs text-muted-foreground">
                  Height
                </label>
                <input
                  id="zone-height"
                  type="number"
                  min={120}
                  value={Math.round(selectedZone.height)}
                  onFocus={beginInteraction}
                  onBlur={commitInteraction}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) {
                      updateDiagramZone(selectedZone.id, { height: v }, { recordHistory: false });
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onRemoveDiagramZone(selectedZone.id)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
              title="Removes only this visual container; the Zone entity and component assignments remain intact."
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Remove from Diagram
            </button>
          </div>
        </div>
      ) : singleNode ? (
        <div className="mt-3 space-y-4" data-testid="node-properties-panel">
          {visualizationMode === 'network_flow' ? (
            (() => {
              const outbound = edges.filter((e) => e.sourceNodeId === singleNode.id);
              const inbound = edges.filter((e) => e.targetNodeId === singleNode.id);
              return (
                <div
                  data-testid="node-flow-paths-section"
                  className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-800">
                    Documented Communication Paths
                  </p>
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground">
                      Outbound ({outbound.length})
                    </p>
                    {outbound.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">None on this diagram</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {outbound.map((e) => {
                          const targetNode = nodes.find((n) => n.id === e.targetNodeId);
                          return (
                            <li key={e.id}>
                              <button
                                type="button"
                                onClick={() => setSelection([], [e.id])}
                                className="flex w-full items-center justify-between rounded border border-border bg-card px-2 py-1 text-left text-[11px] hover:bg-muted"
                              >
                                <span className="truncate font-medium text-foreground">
                                  → {e.linkedConnection?.destination_component_name ?? targetNode?.label ?? e.targetNodeId}
                                </span>
                                {e.linkedConnection && e.linkedConnection.ports.length > 0 ? (
                                  <span className="ml-1 shrink-0 font-mono text-[10px] text-blue-700">
                                    {e.linkedConnection.ports[0].protocol.toUpperCase()}
                                    {e.linkedConnection.ports[0].port != null
                                      ? `:${e.linkedConnection.ports[0].port}`
                                      : ''}
                                  </span>
                                ) : null}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground">
                      Inbound ({inbound.length})
                    </p>
                    {inbound.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">None on this diagram</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {inbound.map((e) => {
                          const sourceNode = nodes.find((n) => n.id === e.sourceNodeId);
                          return (
                            <li key={e.id}>
                              <button
                                type="button"
                                onClick={() => setSelection([], [e.id])}
                                className="flex w-full items-center justify-between rounded border border-border bg-card px-2 py-1 text-left text-[11px] hover:bg-muted"
                              >
                                <span className="truncate font-medium text-foreground">
                                  ← {e.linkedConnection?.source_component_name ?? sourceNode?.label ?? e.sourceNodeId}
                                </span>
                                {e.linkedConnection && e.linkedConnection.ports.length > 0 ? (
                                  <span className="ml-1 shrink-0 font-mono text-[10px] text-blue-700">
                                    {e.linkedConnection.ports[0].protocol.toUpperCase()}
                                    {e.linkedConnection.ports[0].port != null
                                      ? `:${e.linkedConnection.ports[0].port}`
                                      : ''}
                                  </span>
                                ) : null}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })()
          ) : null}

          {singleNode.linkedComponent ? (
            /* Linked Node: Authoritative Infrastructure Information (separate from Visual Properties) */
            <div
              data-testid="linked-component-section"
              className="space-y-2.5 rounded-lg border border-border bg-background p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Infrastructure Component
                </p>
                <Badge
                  variant={singleNode.linkedComponent.status === 'active' ? 'success' : 'secondary'}
                >
                  {singleNode.linkedComponent.status === 'active' ? 'Active' : 'Archived'}
                </Badge>
              </div>

              {singleNode.linkedComponent.status === 'archived' ? (
                <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                  This component is archived. Existing diagram reference is preserved.
                </p>
              ) : null}

              <dl className="space-y-1.5 text-xs">
                <div>
                  <dt className="text-[11px] text-muted-foreground">Component Name</dt>
                  <dd className="font-semibold text-foreground">
                    {singleNode.linkedComponent.name}
                  </dd>
                </div>
                  <div className="grid grid-cols-2 gap-2">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Type</dt>
                    <dd className="text-foreground">
                      {getComponentTypeDisplay(
                        singleNode.linkedComponent.component_type,
                        singleNode.linkedComponent.custom_type_label,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Environment</dt>
                    <dd className="text-foreground">
                      {getEnvironmentDisplay(
                        singleNode.linkedComponent.environment,
                        singleNode.linkedComponent.custom_environment_label,
                      )}
                    </dd>
                  </div>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Hostname</dt>
                  <dd className="font-mono text-foreground">
                    {singleNode.linkedComponent.hostname ?? '—'}
                  </dd>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[11px] text-muted-foreground">IP Addresses</dt>
                    {singleNode.linkedComponent.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingIp((prev) => !prev);
                          setNewIpPrimary(singleNode.linkedComponent!.ip_addresses.length === 0);
                          setIpError(null);
                        }}
                        className="inline-flex items-center gap-0.5 text-[10px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Add IP
                      </button>
                    ) : null}
                  </div>
                  {singleNode.linkedComponent.ip_addresses.length === 0 ? (
                    <dd className="text-muted-foreground">—</dd>
                  ) : (
                    <dd className="mt-0.5 space-y-0.5">
                      {singleNode.linkedComponent.ip_addresses.map((ip) => (
                        <div key={ip.id} className="flex items-center gap-1.5 font-mono text-[11px]">
                          <span>{ip.address}</span>
                          {ip.is_primary ? (
                            <span className="rounded bg-emerald-100 px-1 text-[9px] font-sans font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                              Primary
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </dd>
                  )}

                  {isAddingIp ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = newIpAddress.trim();
                        if (!trimmed) {
                          setIpError('Enter a valid IPv4 or IPv6 address.');
                          return;
                        }
                        addIpMutation.mutate({
                          componentId: singleNode.linkedComponent!.id,
                          address: trimmed,
                          isPrimary: newIpPrimary,
                        });
                      }}
                      className="mt-2 space-y-1.5 rounded-md border border-border bg-card p-2"
                    >
                      <input
                        type="text"
                        aria-label="New IP address"
                        placeholder="e.g. 10.10.20.15"
                        value={newIpAddress}
                        onChange={(e) => setNewIpAddress(e.target.value)}
                        className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground"
                      />
                      <label className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={newIpPrimary}
                          onChange={(e) => setNewIpPrimary(e.target.checked)}
                        />
                        Set as primary IP
                      </label>
                      {ipError ? (
                        <p className="text-[10px] text-red-600 dark:text-red-400">{ipError}</p>
                      ) : null}
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingIp(false);
                            setIpError(null);
                          }}
                          className="rounded border border-border px-2 py-0.5 text-[10px] hover:bg-muted"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={addIpMutation.isPending}
                          className="rounded bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                        >
                          {addIpMutation.isPending ? 'Saving...' : 'Save IP'}
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>
                  <div className="grid grid-cols-2 gap-2">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">OS</dt>
                    <dd className="truncate text-foreground">
                      {singleNode.linkedComponent.operating_system ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Owner</dt>
                    <dd className="truncate text-foreground">
                      {singleNode.linkedComponent.owner ?? '—'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[11px] text-muted-foreground">Assigned Zone (Inventory)</dt>
                    <dd className="font-medium text-foreground">
                      {singleNode.linkedComponent.zone_name ?? 'Unassigned'}
                    </dd>
                  </div>
                </div>
              </dl>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {onOpenNetworkTest ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenNetworkTest({
                        initialTab: 'local',
                        initialTestType: 'icmp',
                        targetComponentId: singleNode.linkedComponent!.id,
                        defaultDestinationIp: singleNode.linkedComponent!.primary_ip,
                      })
                    }
                    className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Run ICMP Test
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onOpenComponentDetail(singleNode.linkedComponent!.id)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  Open Detail
                </button>
                <button
                  type="button"
                  onClick={() => onUnlinkNode(singleNode.id)}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  title="Unlink from infrastructure component (keeps node and inventory record)"
                >
                  <Unlink className="h-3 w-3" aria-hidden="true" />
                  Unlink
                </button>
              </div>
            </div>
          ) : (
            /* Unlinked Node: Action to associate with an inventory component */
            <div className="rounded-lg border border-dashed border-border bg-background p-3">
              <p className="text-[11px] text-muted-foreground">
                Visual node (not linked to an Inventory component). Link or create a component to
                attach IP addresses, hostname, and zone.
              </p>
              <button
                type="button"
                onClick={() => onRequestLinkNode(singleNode.id)}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Link Infrastructure Component
              </button>
            </div>
          )}

          {/* Visual Properties (Diagram-Only — never modifies Inventory Component) */}
          <div className="space-y-3 border-t border-border pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Visual Properties (Diagram Only)
            </p>

            {singleNode.linkedComponent ? (
              <div>
                <label
                  htmlFor="node-custom-label"
                  className="block text-xs font-medium text-foreground"
                >
                  Diagram Label Override (optional)
                </label>
                <input
                  id="node-custom-label"
                  type="text"
                  placeholder={singleNode.linkedComponent.name}
                  value={singleNode.customLabel ?? ''}
                  onFocus={beginInteraction}
                  onBlur={commitInteraction}
                  onChange={(e) =>
                    updateNode(
                      singleNode.id,
                      { customLabel: e.target.value || null },
                      { recordHistory: false },
                    )
                  }
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                />
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  Applies only to this diagram; does not rename the inventory component.
                </p>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="node-label" className="block text-xs font-medium text-foreground">
                    Display Name
                  </label>
                  <input
                    id="node-label"
                    type="text"
                    value={singleNode.label}
                    onFocus={beginInteraction}
                    onBlur={commitInteraction}
                    onChange={(e) =>
                      updateNode(singleNode.id, { label: e.target.value }, { recordHistory: false })
                    }
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="node-visual-type"
                    className="block text-xs font-medium text-foreground"
                  >
                    Visual Type
                  </label>
                  <select
                    id="node-visual-type"
                    value={singleNode.visualType}
                    onChange={(e) =>
                      updateNode(singleNode.id, { visualType: e.target.value as VisualNodeType })
                    }
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    {VISUAL_NODE_TYPE_LIST.map((item) => (
                      <option key={item.type} value={item.type}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

              {diagramZones.length > 0 ? (
              <div>
                <label
                  htmlFor="node-visual-zone"
                  className="block text-xs font-medium text-foreground"
                >
                  Visual Zone Container (Diagram Only)
                </label>
                <select
                  id="node-visual-zone"
                  value={singleNode.diagramZoneId ?? ''}
                  onChange={(e) => onSetNodeDiagramZone(singleNode.id, e.target.value || null)}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="">None (Ungrouped)</option>
                  {diagramZones.map((dz) => (
                    <option key={dz.id} value={dz.id}>
                      {dz.linkedZone?.name ?? dz.zoneId}
                    </option>
                  ))}
                </select>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  Visual grouping on this diagram only; does not modify component zone membership.
                </p>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="node-pos-x" className="block text-xs font-medium text-muted-foreground">
                X
              </label>
              <input
                id="node-pos-x"
                type="number"
                value={Math.round(singleNode.positionX)}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    updateNode(singleNode.id, { positionX: val }, { recordHistory: false });
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label htmlFor="node-pos-y" className="block text-xs font-medium text-muted-foreground">
                Y
              </label>
              <input
                id="node-pos-y"
                type="number"
                value={Math.round(singleNode.positionY)}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    updateNode(singleNode.id, { positionY: val }, { recordHistory: false });
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label htmlFor="node-width" className="block text-xs font-medium text-muted-foreground">
                Width
              </label>
              <input
                id="node-width"
                type="number"
                min={80}
                max={1200}
                value={Math.round(singleNode.width)}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    updateNode(singleNode.id, { width: val }, { recordHistory: false });
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label htmlFor="node-height" className="block text-xs font-medium text-muted-foreground">
                Height
              </label>
              <input
                id="node-height"
                type="number"
                min={44}
                max={800}
                value={Math.round(singleNode.height)}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    updateNode(singleNode.id, { height: val }, { recordHistory: false });
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </div>
          </div>

            <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="node-border-color" className="block text-xs font-medium text-muted-foreground">
                Border Color
              </label>
              <input
                id="node-border-color"
                type="color"
                value={singleNode.styleData.border_color || '#2563eb'}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) =>
                  updateNode(
                    singleNode.id,
                    { styleData: { border_color: e.target.value } },
                    { recordHistory: false },
                  )
                }
                className="mt-1 h-7 w-full cursor-pointer rounded border border-border bg-background p-0.5"
              />
            </div>
            <div>
              <label htmlFor="node-bg-color" className="block text-xs font-medium text-muted-foreground">
                Background
              </label>
              <input
                id="node-bg-color"
                type="color"
                value={singleNode.styleData.background_color || '#ffffff'}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) =>
                  updateNode(
                    singleNode.id,
                    { styleData: { background_color: e.target.value } },
                    { recordHistory: false },
                  )
                }
                className="mt-1 h-7 w-full cursor-pointer rounded border border-border bg-background p-0.5"
              />
            </div>
          </div>

          <div className="flex gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={duplicateSelection}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Duplicate
            </button>
            <button
              type="button"
              onClick={requestDeleteSelection}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>
          </div>
          </div>
        </div>
      ) : singleEdge ? (
        /* Case 2: Single Edge Selected */
        <div className="mt-3 space-y-3" data-testid="edge-properties-panel">
          {visualizationMode === 'testing' && singleEdge.linkedConnection ? (
            (() => {
              const summary = connectionTestingSummaries?.[singleEdge.linkedConnection.id];
              const latestDirect = summary?.latest_applicable_test ?? null;
              const latestIndirect = summary?.latest_indirect_test ?? null;
              return (
                <div
                  data-testid="edge-testing-priority-card"
                  className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-900">
                      Testing Observation
                    </p>
                    {summary ? (
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          CONNECTION_OVERALL_STATUS_META[summary.overall_status].badgeClass,
                        )}
                      >
                        {CONNECTION_OVERALL_STATUS_META[summary.overall_status].label}
                      </span>
                    ) : null}
                  </div>
                  {latestDirect ? (
                    <dl className="space-y-1 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Method</dt>
                        <dd className="font-semibold text-foreground">
                          {EXECUTION_METHOD_META[latestDirect.execution_method].label}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Origin</dt>
                        <dd className="font-semibold text-foreground">
                          {latestDirect.execution_origin}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Tested At</dt>
                        <dd className="text-right font-mono text-[10px] text-foreground">
                          {formatTestAge(latestDirect.tested_at)}
                        </dd>
                      </div>
                      {latestDirect.response_time_ms != null ? (
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">Response</dt>
                          <dd className="font-mono text-foreground">
                            {latestDirect.response_time_ms} ms
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  ) : latestIndirect ? (
                    <p className="rounded border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] text-blue-800">
                      Indirect observation only ({latestIndirect.execution_origin},{' '}
                      {formatTestAge(latestIndirect.tested_at)}). Does not mark this Connection as
                      Verified.
                    </p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      No applicable connectivity test recorded yet.
                    </p>
                  )}
                </div>
              );
            })()
          ) : null}

          {singleEdge.linkedConnection ? (
            <div
              data-testid="linked-connection-section"
              className="space-y-2.5 rounded-lg border border-border bg-background p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Infrastructure Connection
                </p>
                <Badge
                  variant={
                    singleEdge.linkedConnection.status === 'active' ? 'success' : 'secondary'
                  }
                >
                  {singleEdge.linkedConnection.status === 'active' ? 'Active' : 'Archived'}
                </Badge>
              </div>

              {singleEdge.linkedConnection.requires_attention ? (
                <p className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>An endpoint component is archived.</span>
                </p>
              ) : null}

              <div className="rounded-md bg-muted px-2.5 py-1.5 text-[11px] text-foreground">
                <span className="font-semibold">
                  {singleEdge.linkedConnection.source_component_name}
                </span>
                {' → '}
                <span className="font-semibold">
                  {singleEdge.linkedConnection.destination_component_name}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Protocols &amp; Ports ({singleEdge.linkedConnection.ports.length})
                  </p>
                  {(() => {
                    const summary = connectionTestingSummaries?.[singleEdge.linkedConnection.id];
                    if (!summary) return null;
                    const meta = CONNECTION_OVERALL_STATUS_META[summary.overall_status];
                    return (
                      <span
                        data-testid="edge-panel-testing-status"
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold',
                          meta.badgeClass,
                        )}
                      >
                        <Activity className="h-2.5 w-2.5" aria-hidden="true" />
                        {meta.label}
                      </span>
                    );
                  })()}
                </div>
                <ul className="mt-1 space-y-1">
                  {singleEdge.linkedConnection.ports.map((p) => {
                    const summary = connectionTestingSummaries?.[singleEdge.linkedConnection!.id];
                    const portSummary = summary?.ports.find(
                      (ps) => ps.connection_port_id === p.id,
                    );
                    const portMeta = portSummary ? PORT_STATUS_META[portSummary.status] : null;
                    const traceableRecord =
                      portSummary?.latest_applicable_test ??
                      portSummary?.latest_indirect_test ??
                      null;

                    return (
                      <li
                        key={p.id}
                        className="rounded border border-border bg-card px-2 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono font-semibold text-foreground">
                            {p.protocol.toUpperCase()}
                            {p.port != null ? ` : ${p.port}` : ''}
                          </span>
                          <div className="flex items-center gap-1">
                            {portMeta ? (
                              <span
                                className={cn(
                                  'rounded-full border px-1.5 py-0.2 text-[9px] font-semibold',
                                  portMeta.badgeClass,
                                )}
                              >
                                {portMeta.label}
                              </span>
                            ) : null}
                            {portSummary?.has_indirect_observations ? (
                              <span className="rounded-full border border-blue-200 bg-blue-50 px-1 py-0.2 text-[9px] text-blue-700">
                                Indirect
                              </span>
                            ) : null}
                          </div>
                        </div>
                        {p.description ? (
                          <p className="truncate text-[10px] text-muted-foreground">
                            {p.description}
                          </p>
                        ) : null}
                        {traceableRecord ? (
                          <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                            <span>
                              {traceableRecord.execution_origin} •{' '}
                              {formatTestAge(traceableRecord.tested_at)}
                            </span>
                            {onInspectTestRecord ? (
                              <button
                                type="button"
                                onClick={() => onInspectTestRecord(traceableRecord)}
                                className="inline-flex items-center gap-0.5 text-blue-600 hover:underline"
                              >
                                <Eye className="h-2.5 w-2.5" aria-hidden="true" />
                                Inspect
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {singleEdge.linkedConnection.purpose ? (
                <p className="text-xs text-muted-foreground">
                  Purpose:{' '}
                  <span className="text-foreground">{singleEdge.linkedConnection.purpose}</span>
                </p>
              ) : null}

              {onOpenNetworkTest ? (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenNetworkTest({
                        initialTab: 'local',
                        initialTestType: singleEdge.linkedConnection!.ports.some(
                          (p) => p.protocol === 'tcp',
                        )
                          ? 'tcp'
                          : 'icmp',
                        connectionId: singleEdge.linkedConnection!.id,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Local Test
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenNetworkTest({
                        initialTab: 'pam',
                        initialTestType: singleEdge.linkedConnection!.ports.some(
                          (p) => p.protocol === 'tcp',
                        )
                          ? 'tcp'
                          : 'icmp',
                        connectionId: singleEdge.linkedConnection!.id,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-medium text-violet-800 hover:bg-violet-100"
                  >
                    <ClipboardCheck className="h-3 w-3" aria-hidden="true" />
                    Record PAM
                  </button>
                </div>
              ) : null}

              <div className="flex gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenConnectionDetail(singleEdge.linkedConnection!.id)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  Open Detail
                </button>
                <button
                  type="button"
                  onClick={() => onUnlinkEdge(singleEdge.id)}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Unlink className="h-3 w-3" aria-hidden="true" />
                  Unlink
                </button>
              </div>
            </div>
          ) : (
            (() => {
              const srcNode = nodes.find((n) => n.id === singleEdge.sourceNodeId);
              const dstNode = nodes.find((n) => n.id === singleEdge.targetNodeId);
              const bothLinked = Boolean(srcNode?.componentId && dstNode?.componentId);
              return (
                <div className="space-y-2 rounded-lg border border-dashed border-border bg-background p-3">
                  <div className="text-[11px] text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {srcNode?.linkedComponent?.name ?? srcNode?.label ?? singleEdge.sourceNodeId}
                    </span>
                    {' → '}
                    <span className="font-semibold text-foreground">
                      {dstNode?.linkedComponent?.name ?? dstNode?.label ?? singleEdge.targetNodeId}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Visual edge (not linked to a documented Connection).
                  </p>
                  {bothLinked ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => onRequestLinkEdge(singleEdge.id, 'link-existing-edge')}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Link / Create Connection
                      </button>
                    </div>
                  ) : (
                    <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                      Both endpoints must be linked to Inventory components before documenting a
                      Connection (unlinked:{' '}
                      <strong>
                        {[
                          !srcNode?.componentId
                            ? srcNode?.label ?? singleEdge.sourceNodeId
                            : null,
                          !dstNode?.componentId
                            ? dstNode?.label ?? singleEdge.targetNodeId
                            : null,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </strong>
                      ).
                    </p>
                  )}
                </div>
              );
            })()
          )}

          <div>
            <label htmlFor="edge-label" className="block text-xs font-medium text-foreground">
              Edge Label
            </label>
            <input
              id="edge-label"
              type="text"
              value={singleEdge.label ?? ''}
              placeholder="Optional visual label"
              onFocus={beginInteraction}
              onBlur={commitInteraction}
              onChange={(e) =>
                updateEdge(
                  singleEdge.id,
                  { label: e.target.value || null },
                  { recordHistory: false },
                )
              }
              className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edge-type" className="block text-xs font-medium text-foreground">
              Path Style
            </label>
            <select
              id="edge-type"
              value={singleEdge.edgeType}
              onChange={(e) =>
                updateEdge(singleEdge.id, { edgeType: e.target.value as EdgeType })
              }
              className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              {EDGE_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="edge-stroke-style" className="block text-xs font-medium text-foreground">
              Line Style
            </label>
            <select
              id="edge-stroke-style"
              value={singleEdge.styleData.stroke_style ?? 'solid'}
              onChange={(e) =>
                updateEdge(singleEdge.id, {
                  styleData: { stroke_style: e.target.value as StrokeStyle },
                })
              }
              className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              {STROKE_STYLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

            <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="edge-color" className="block text-xs font-medium text-muted-foreground">
                Color
              </label>
              <input
                id="edge-color"
                type="color"
                value={singleEdge.styleData.stroke_color || '#475569'}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) =>
                  updateEdge(
                    singleEdge.id,
                    { styleData: { stroke_color: e.target.value } },
                    { recordHistory: false },
                  )
                }
                className="mt-1 h-7 w-full cursor-pointer rounded border border-border bg-background p-0.5"
              />
            </div>
            <div>
              <label htmlFor="edge-width" className="block text-xs font-medium text-muted-foreground">
                Width
              </label>
              <input
                id="edge-width"
                type="number"
                min={1}
                max={8}
                step={0.5}
                value={singleEdge.styleData.stroke_width ?? 2}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    updateEdge(
                      singleEdge.id,
                      { styleData: { stroke_width: val } },
                      { recordHistory: false },
                    );
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={singleEdge.animated}
              onChange={(e) => updateEdge(singleEdge.id, { animated: e.target.checked })}
            />
            Animated flow line
          </label>

          <div className="border-t border-border pt-3">
            <button
              type="button"
              onClick={requestDeleteSelection}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete Edge
            </button>
          </div>
        </div>
      ) : selectedAnnotation ? (
        /* Case 3: Annotation Selected */
        <div className="mt-3 space-y-3" data-testid="annotation-properties-panel">
          <div className="rounded-md bg-muted px-2.5 py-1.5 text-xs font-medium capitalize text-foreground">
            {selectedAnnotation.annotationType} Annotation
          </div>

          {selectedAnnotation.annotationType !== 'freehand' ? (
            <div>
              <label htmlFor="annotation-content" className="block text-xs font-medium text-foreground">
                {selectedAnnotation.annotationType === 'text' ? 'Text Content' : 'Label (optional)'}
              </label>
              <textarea
                id="annotation-content"
                rows={selectedAnnotation.annotationType === 'text' ? 3 : 2}
                value={selectedAnnotation.content}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) =>
                  updateAnnotation(
                    selectedAnnotation.id,
                    { content: e.target.value },
                    { recordHistory: false },
                  )
                }
                className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
          ) : null}

            <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="ann-x" className="block text-xs font-medium text-muted-foreground">
                X
              </label>
              <input
                id="ann-x"
                type="number"
                value={Math.round(selectedAnnotation.positionX)}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    updateAnnotation(
                      selectedAnnotation.id,
                      { positionX: val },
                      { recordHistory: false },
                    );
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ann-y" className="block text-xs font-medium text-muted-foreground">
                Y
              </label>
              <input
                id="ann-y"
                type="number"
                value={Math.round(selectedAnnotation.positionY)}
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    updateAnnotation(
                      selectedAnnotation.id,
                      { positionY: val },
                      { recordHistory: false },
                    );
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </div>
            {selectedAnnotation.annotationType !== 'freehand' ? (
              <>
                <div>
                  <label htmlFor="ann-w" className="block text-xs font-medium text-muted-foreground">
                    Width
                  </label>
                  <input
                    id="ann-w"
                    type="number"
                    min={16}
                    value={Math.round(selectedAnnotation.width)}
                    onFocus={beginInteraction}
                    onBlur={commitInteraction}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        updateAnnotation(
                          selectedAnnotation.id,
                          { width: val },
                          { recordHistory: false },
                        );
                      }
                    }}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ann-h" className="block text-xs font-medium text-muted-foreground">
                    Height
                  </label>
                  <input
                    id="ann-h"
                    type="number"
                    min={16}
                    value={Math.round(selectedAnnotation.height)}
                    onFocus={beginInteraction}
                    onBlur={commitInteraction}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        updateAnnotation(
                          selectedAnnotation.id,
                          { height: val },
                          { recordHistory: false },
                        );
                      }
                    }}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                  />
                </div>
              </>
            ) : null}
          </div>

            <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="ann-stroke" className="block text-xs font-medium text-muted-foreground">
                {selectedAnnotation.annotationType === 'text' ? 'Text Color' : 'Stroke Color'}
              </label>
              <input
                id="ann-stroke"
                type="color"
                value={
                  selectedAnnotation.annotationType === 'text'
                    ? selectedAnnotation.styleData.text_color || '#0f172a'
                    : selectedAnnotation.styleData.stroke_color || '#2563eb'
                }
                onFocus={beginInteraction}
                onBlur={commitInteraction}
                onChange={(e) =>
                  updateAnnotation(
                    selectedAnnotation.id,
                    {
                      styleData:
                        selectedAnnotation.annotationType === 'text'
                          ? { text_color: e.target.value }
                          : { stroke_color: e.target.value },
                    },
                    { recordHistory: false },
                  )
                }
                className="mt-1 h-7 w-full cursor-pointer rounded border border-border bg-background p-0.5"
              />
            </div>

            {selectedAnnotation.annotationType === 'rectangle' ||
            selectedAnnotation.annotationType === 'ellipse' ? (
              <div>
                <label htmlFor="ann-fill" className="block text-xs font-medium text-muted-foreground">
                  Fill Color
                </label>
                <input
                  id="ann-fill"
                  type="color"
                  value={
                    selectedAnnotation.styleData.fill_color &&
                    selectedAnnotation.styleData.fill_color !== 'transparent'
                      ? selectedAnnotation.styleData.fill_color
                      : '#dbeafe'
                  }
                  onFocus={beginInteraction}
                  onBlur={commitInteraction}
                  onChange={(e) =>
                    updateAnnotation(
                      selectedAnnotation.id,
                      { styleData: { fill_color: e.target.value } },
                      { recordHistory: false },
                    )
                  }
                  className="mt-1 h-7 w-full cursor-pointer rounded border border-border bg-background p-0.5"
                />
              </div>
            ) : selectedAnnotation.annotationType === 'text' ? (
              <div>
                <label htmlFor="ann-font-size" className="block text-xs font-medium text-muted-foreground">
                  Font Size
                </label>
                <input
                  id="ann-font-size"
                  type="number"
                  min={10}
                  max={72}
                  value={selectedAnnotation.styleData.font_size ?? 14}
                  onFocus={beginInteraction}
                  onBlur={commitInteraction}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      updateAnnotation(
                        selectedAnnotation.id,
                        { styleData: { font_size: val } },
                        { recordHistory: false },
                      );
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="ann-stroke-width" className="block text-xs font-medium text-muted-foreground">
                  Stroke Width
                </label>
                <input
                  id="ann-stroke-width"
                  type="number"
                  min={1}
                  max={12}
                  step={0.5}
                  value={selectedAnnotation.styleData.stroke_width ?? 2.5}
                  onFocus={beginInteraction}
                  onBlur={commitInteraction}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      updateAnnotation(
                        selectedAnnotation.id,
                        { styleData: { stroke_width: val } },
                        { recordHistory: false },
                      );
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                />
              </div>
            )}
          </div>

          <div className="flex gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={duplicateSelection}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Duplicate
            </button>
            <button
              type="button"
              onClick={requestDeleteSelection}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>
          </div>
        </div>
      ) : totalSelected > 1 ? (
        /* Case 4: Multiple Elements Selected */
        <div className="mt-3 space-y-3" data-testid="multi-selection-panel">
          <div className="rounded-md bg-muted px-3 py-2 text-xs text-foreground">
            <p className="font-semibold">{totalSelected} elements selected</p>
            <p className="mt-0.5 text-muted-foreground">
              {[
                selectedZoneIds.length > 0 ? `${selectedZoneIds.length} zone(s)` : null,
                selectedNodeIds.length > 0 ? `${selectedNodeIds.length} node(s)` : null,
                selectedAnnotationIds.length > 0
                  ? `${selectedAnnotationIds.length} annotation(s)`
                  : null,
                selectedEdgeIds.length > 0 ? `${selectedEdgeIds.length} edge(s)` : null,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
          </div>
          {totalGroupableSelected >= 2 || hasGroupedSelection ? (
            <div className="flex gap-2">
              {totalGroupableSelected >= 2 ? (
                <button
                  type="button"
                  onClick={groupSelectedNodes}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                  title="Group selected zones, nodes, and annotations so dragging any member moves the whole group (Ctrl+G)"
                >
                  <Group className="h-3.5 w-3.5" aria-hidden="true" />
                  Group
                </button>
              ) : null}
              {hasGroupedSelection ? (
                <button
                  type="button"
                  onClick={ungroupSelectedNodes}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                  title="Ungroup selected elements (Ctrl+Shift+G)"
                >
                  <Ungroup className="h-3.5 w-3.5" aria-hidden="true" />
                  Ungroup
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="flex gap-2">
            {selectedNodeIds.length > 0 || selectedAnnotationIds.length > 0 ? (
              <button
                type="button"
                onClick={duplicateSelection}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Duplicate
              </button>
            ) : null}
            {selectedNodeIds.length > 0 ||
            selectedEdgeIds.length > 0 ||
            selectedAnnotationIds.length > 0 ? (
              <button
                type="button"
                onClick={requestDeleteSelection}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete All
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        /* Case 5: No Selection */
        <div className="mt-3 space-y-4 text-xs text-muted-foreground" data-testid="empty-properties-panel">
          <p>Select a node, edge, or annotation on the canvas to inspect or edit its visual properties.</p>
          <div className="rounded-lg border border-border bg-background p-3">
            <p className="font-semibold text-foreground">Diagram Summary</p>
            <dl className="mt-2 space-y-1">
              <div className="flex justify-between">
                <dt>Visual Nodes</dt>
                <dd className="font-medium text-foreground">{nodes.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Directional Edges</dt>
                <dd className="font-medium text-foreground">{edges.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Annotations</dt>
                <dd className="font-medium text-foreground">{annotations.length}</dd>
              </div>
            </dl>
          </div>
          <div className="rounded-lg border border-border bg-background p-3">
            <p className="font-semibold text-foreground">Shortcuts</p>
            <ul className="mt-2 space-y-1 text-[11px]">
              <li><kbd className="rounded bg-muted px-1">Ctrl+S</kbd> Save diagram</li>
              <li><kbd className="rounded bg-muted px-1">Ctrl+Z</kbd> / <kbd className="rounded bg-muted px-1">Ctrl+Shift+Z</kbd> Undo / Redo</li>
              <li><kbd className="rounded bg-muted px-1">Ctrl+C</kbd> / <kbd className="rounded bg-muted px-1">Ctrl+V</kbd> Copy / Paste</li>
              <li><kbd className="rounded bg-muted px-1">Ctrl+D</kbd> Duplicate selection</li>
              <li><kbd className="rounded bg-muted px-1">Ctrl+G</kbd> / <kbd className="rounded bg-muted px-1">Ctrl+Shift+G</kbd> Group / Ungroup</li>
              <li><kbd className="rounded bg-muted px-1">Shift+Click / Drag</kbd> Multi-select</li>
              <li><kbd className="rounded bg-muted px-1">Del</kbd> Delete selection</li>
              <li><kbd className="rounded bg-muted px-1">Drag / Scroll</kbd> Pan canvas</li>
            </ul>
          </div>
        </div>
      )}
    </aside>
  );
}
