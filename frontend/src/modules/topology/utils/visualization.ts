import type { ConnectionLinkSummaryDto } from '@/modules/connections/types';
import type { ConnectionTestingSummaryDto } from '@/modules/testing/types';
import type {
  ConnectionLabelDisplayConfig,
  InfrastructureModeFilters,
  NetworkFlowModeFilters,
  TestingModeFilters,
  TopologyDiagramZone,
  TopologyEdge,
  TopologyNode,
  VisualizationDisplayConfig,
  VisualizationFiltersByMode,
  VisualizationMode,
} from '@/modules/topology/types';

export const DEFAULT_DISPLAY_CONFIG: VisualizationDisplayConfig = {
  componentLabels: {
    showName: true,
    showHostname: false,
    showPrimaryIp: true,
    showType: true,
    showEnvironment: true,
  },
  connectionLabels: {
    showName: true,
    showProtocol: true,
    showPort: true,
    showStatus: false,
  },
  zoneDisplay: {
    showName: true,
    showType: true,
    showEnvironment: true,
    showColor: true,
    showBoundaries: true,
  },
};

export const DEFAULT_INFRASTRUCTURE_FILTERS: InfrastructureModeFilters = {
  componentType: '',
  environment: '',
  zoneId: '',
  status: 'all',
};

export const DEFAULT_NETWORK_FLOW_FILTERS: NetworkFlowModeFilters = {
  protocol: '',
  port: '',
  sourceComponentId: '',
  destinationComponentId: '',
  sourceZoneId: '',
  destinationZoneId: '',
  environment: '',
  status: 'all',
};

export const DEFAULT_TESTING_FILTERS: TestingModeFilters = {
  status: 'all',
  executionMethod: '',
  dateFrom: '',
  dateTo: '',
};

export const DEFAULT_FILTERS_BY_MODE: VisualizationFiltersByMode = {
  infrastructure: { ...DEFAULT_INFRASTRUCTURE_FILTERS },
  network_flow: { ...DEFAULT_NETWORK_FLOW_FILTERS },
  testing: { ...DEFAULT_TESTING_FILTERS },
};

export function countActiveFilters(
  mode: VisualizationMode,
  filters: VisualizationFiltersByMode,
): number {
  if (mode === 'infrastructure') {
    const f = filters.infrastructure;
    return [
      f.componentType !== '',
      f.environment !== '',
      f.zoneId !== '',
      f.status !== 'all',
    ].filter(Boolean).length;
  }
  if (mode === 'network_flow') {
    const f = filters.network_flow;
    return [
      f.protocol !== '',
      f.port.trim() !== '',
      f.sourceComponentId !== '',
      f.destinationComponentId !== '',
      f.sourceZoneId !== '',
      f.destinationZoneId !== '',
      f.environment !== '',
      f.status !== 'all',
    ].filter(Boolean).length;
  }
  const f = filters.testing;
  return [
    f.status !== 'all',
    f.executionMethod !== '',
    f.dateFrom !== '',
    f.dateTo !== '',
  ].filter(Boolean).length;
}

/**
 * Formats a compact, non-overlapping label for a linked Connection respecting displayConfig.
 * Example outputs: "TCP : 5432", "TCP : 443, 8443", "TCP · 4 ports".
 */
export function formatModeConnectionLabel(
  linked: ConnectionLinkSummaryDto,
  fallbackEdgeLabel: string | null,
  config: ConnectionLabelDisplayConfig,
  showPortLabels: boolean,
): string {
  const parts: string[] = [];

  if (showPortLabels && (config.showProtocol || config.showPort) && linked.ports.length > 0) {
    const byProto = new Map<string, number[]>();
    for (const p of linked.ports) {
      const proto = p.protocol.toUpperCase();
      const list = byProto.get(proto) ?? [];
      if (p.port != null) list.push(p.port);
      byProto.set(proto, list);
    }

    const protoSummaries: string[] = [];
    for (const [proto, portList] of byProto.entries()) {
      const sorted = [...portList].sort((a, b) => a - b);
      if (config.showProtocol && config.showPort) {
        if (sorted.length === 0) {
          protoSummaries.push(proto);
        } else if (sorted.length <= 2) {
          protoSummaries.push(`${proto} : ${sorted.join(', ')}`);
        } else {
          protoSummaries.push(`${proto} · ${sorted.length} ports`);
        }
      } else if (config.showProtocol) {
        protoSummaries.push(proto);
      } else if (config.showPort && sorted.length > 0) {
        protoSummaries.push(
          sorted.length <= 2 ? sorted.join(', ') : `${sorted.length} ports`,
        );
      }
    }
    if (protoSummaries.length > 0) {
      parts.push(protoSummaries.join(' / '));
    }
  }

  if (config.showName) {
    const nameText = linked.name || fallbackEdgeLabel;
    if (nameText) parts.push(nameText);
  }

  if (config.showStatus) {
    parts.push(linked.status === 'active' ? 'Active' : 'Archived');
  }

  return parts.join(' • ');
}

export interface VisualizationVisibilityResult {
  visibleZoneIds: Set<string>;
  visibleNodeIds: Set<string>;
  visibleEdgeIds: Set<string>;
  searchMatchZoneIds: Set<string>;
  searchMatchNodeIds: Set<string>;
  searchMatchEdgeIds: Set<string>;
  activeFilterCount: number;
}

export function computeVisualizationVisibility(params: {
  mode: VisualizationMode;
  filters: VisualizationFiltersByMode;
  searchQuery: string;
  diagramZones: TopologyDiagramZone[];
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  connectionTestingSummaries?: Record<string, ConnectionTestingSummaryDto>;
}): VisualizationVisibilityResult {
  const {
    mode,
    filters,
    searchQuery,
    diagramZones,
    nodes,
    edges,
    connectionTestingSummaries,
  } = params;

  const activeFilterCount = countActiveFilters(mode, filters);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const zoneByDiagramZoneId = new Map(diagramZones.map((z) => [z.id, z]));

  const visibleZoneIds = new Set<string>();
  const visibleNodeIds = new Set<string>();
  const visibleEdgeIds = new Set<string>();

  if (mode === 'infrastructure') {
    const f = filters.infrastructure;
    for (const dz of diagramZones) {
      const z = dz.linkedZone;
      if (f.zoneId && dz.zoneId !== f.zoneId) continue;
      if (f.environment && z && z.environment !== f.environment) continue;
      if (f.status !== 'all' && z && z.status !== f.status) continue;
      visibleZoneIds.add(dz.id);
    }

    for (const node of nodes) {
      const c = node.linkedComponent;
      if (activeFilterCount > 0 && !c) {
        // Generic unlinked nodes are hidden when infrastructure-specific filters are active
        continue;
      }
      if (c) {
        if (f.componentType && c.component_type !== f.componentType) continue;
        if (f.environment && c.environment !== f.environment) continue;
        if (f.zoneId) {
          const matchesInventoryZone = c.zone_id === f.zoneId;
          const visualContainerZoneId = node.diagramZoneId
            ? zoneByDiagramZoneId.get(node.diagramZoneId)?.zoneId
            : null;
          if (!matchesInventoryZone && visualContainerZoneId !== f.zoneId) continue;
        }
        if (f.status !== 'all' && c.status !== f.status) continue;
      }
      visibleNodeIds.add(node.id);
    }

    for (const edge of edges) {
      if (visibleNodeIds.has(edge.sourceNodeId) && visibleNodeIds.has(edge.targetNodeId)) {
        if (f.status !== 'all' && edge.linkedConnection && edge.linkedConnection.status !== f.status) {
          continue;
        }
        visibleEdgeIds.add(edge.id);
      }
    }
  } else if (mode === 'network_flow') {
    const f = filters.network_flow;
    const portQuery = f.port.trim();
    const parsedPort = portQuery ? Number(portQuery) : null;

    for (const dz of diagramZones) {
      visibleZoneIds.add(dz.id);
    }

    const endpointsInVisibleEdges = new Set<string>();

    for (const edge of edges) {
      const conn = edge.linkedConnection;
      const srcNode = nodeById.get(edge.sourceNodeId);
      const dstNode = nodeById.get(edge.targetNodeId);
      const srcComp = srcNode?.linkedComponent ?? null;
      const dstComp = dstNode?.linkedComponent ?? null;

      if (activeFilterCount > 0 && !conn) {
        continue;
      }

      if (conn) {
        if (f.protocol && !conn.ports.some((p) => p.protocol === f.protocol)) continue;
        if (
          portQuery &&
          !conn.ports.some((p) =>
            Number.isInteger(parsedPort)
              ? p.port === parsedPort
              : p.port != null && String(p.port).includes(portQuery),
          )
        ) {
          continue;
        }
        if (f.sourceComponentId && conn.source_component_id !== f.sourceComponentId) continue;
        if (f.destinationComponentId && conn.destination_component_id !== f.destinationComponentId) {
          continue;
        }
        if (f.sourceZoneId && srcComp?.zone_id !== f.sourceZoneId) continue;
        if (f.destinationZoneId && dstComp?.zone_id !== f.destinationZoneId) continue;
        if (f.environment) {
          const matchesEnv =
            srcComp?.environment === f.environment || dstComp?.environment === f.environment;
          if (!matchesEnv) continue;
        }
        if (f.status !== 'all' && conn.status !== f.status) continue;
      }

      visibleEdgeIds.add(edge.id);
      endpointsInVisibleEdges.add(edge.sourceNodeId);
      endpointsInVisibleEdges.add(edge.targetNodeId);
    }

    // Keep all nodes visible when no flow filter is active; when filtering flows, show participating endpoints
    for (const node of nodes) {
      if (activeFilterCount === 0 || endpointsInVisibleEdges.has(node.id)) {
        visibleNodeIds.add(node.id);
      }
    }
  } else {
    // Testing View
    const f = filters.testing;
    const fromMs = f.dateFrom ? new Date(f.dateFrom).getTime() : null;
    const toMs = f.dateTo ? new Date(`${f.dateTo}T23:59:59.999Z`).getTime() : null;

    for (const dz of diagramZones) {
      visibleZoneIds.add(dz.id);
    }

    const endpointsInVisibleEdges = new Set<string>();

    for (const edge of edges) {
      const conn = edge.linkedConnection;
      if (activeFilterCount > 0 && !conn) {
        continue;
      }

      if (conn && activeFilterCount > 0) {
        const summary = connectionTestingSummaries?.[conn.id] ?? null;
        const overall = summary?.overall_status ?? 'untested';
        const hasIndirect = Boolean(summary?.has_indirect_observations);

        if (f.status !== 'all') {
          if (f.status === 'verified') {
            if (overall !== 'all_verified' && overall !== 'partially_verified') continue;
          } else if (f.status === 'indirect') {
            if (!hasIndirect) continue;
          } else if (overall !== f.status) {
            continue;
          }
        }

        const latestRecord =
          summary?.latest_applicable_test ?? summary?.latest_indirect_test ?? null;

        if (f.executionMethod) {
          const matchingMethod =
            latestRecord?.execution_method === f.executionMethod ||
            Boolean(
              summary?.ports.some(
                (p) =>
                  p.latest_applicable_test?.execution_method === f.executionMethod ||
                  p.latest_indirect_test?.execution_method === f.executionMethod,
              ),
            );
          if (!matchingMethod) continue;
        }

        if (fromMs !== null || toMs !== null) {
          if (!latestRecord) continue;
          const testedMs = new Date(latestRecord.tested_at).getTime();
          if (fromMs !== null && testedMs < fromMs) continue;
          if (toMs !== null && testedMs > toMs) continue;
        }
      }

      visibleEdgeIds.add(edge.id);
      endpointsInVisibleEdges.add(edge.sourceNodeId);
      endpointsInVisibleEdges.add(edge.targetNodeId);
    }

    for (const node of nodes) {
      if (activeFilterCount === 0 || endpointsInVisibleEdges.has(node.id)) {
        visibleNodeIds.add(node.id);
      }
    }
  }

  // Enhanced Search across Component name, Hostname, IP addresses, Zone name, and Connection name/ports
  const q = searchQuery.trim().toLowerCase();
  const searchMatchZoneIds = new Set<string>();
  const searchMatchNodeIds = new Set<string>();
  const searchMatchEdgeIds = new Set<string>();

  if (q.length > 0) {
    for (const dz of diagramZones) {
      if (!visibleZoneIds.has(dz.id)) continue;
      const hay = [dz.linkedZone?.name, dz.linkedZone?.zone_type, dz.linkedZone?.environment]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) searchMatchZoneIds.add(dz.id);
    }

    for (const node of nodes) {
      if (!visibleNodeIds.has(node.id)) continue;
      const c = node.linkedComponent;
      const ipText = c ? c.ip_addresses.map((ip) => ip.address).join(' ') : '';
      const hay = [
        node.label,
        node.customLabel,
        c?.name,
        c?.hostname,
        c?.primary_ip,
        ipText,
        c?.zone_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) searchMatchNodeIds.add(node.id);
    }

    for (const edge of edges) {
      if (!visibleEdgeIds.has(edge.id)) continue;
      const conn = edge.linkedConnection;
      const portsText = conn
        ? conn.ports.map((p) => `${p.protocol} ${p.port ?? ''}`).join(' ')
        : '';
      const hay = [
        edge.label,
        conn?.name,
        conn?.source_component_name,
        conn?.destination_component_name,
        conn?.purpose,
        portsText,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) searchMatchEdgeIds.add(edge.id);
    }
  }

  return {
    visibleZoneIds,
    visibleNodeIds,
    visibleEdgeIds,
    searchMatchZoneIds,
    searchMatchNodeIds,
    searchMatchEdgeIds,
    activeFilterCount,
  };
}
