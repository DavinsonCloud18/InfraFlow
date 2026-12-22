import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionLinkSummaryDto } from '@/modules/connections/types';
import type { ConnectionTestingSummaryDto } from '@/modules/testing/types';
import { TopologyWorkspace } from '@/modules/topology/components/TopologyWorkspace';
import type { TopologyDiagramZone, TopologyEdge, TopologyNode } from '@/modules/topology/types';
import {
  DEFAULT_DISPLAY_CONFIG,
  DEFAULT_FILTERS_BY_MODE,
  computeVisualizationVisibility,
  formatModeConnectionLabel,
} from '@/modules/topology/utils/visualization';
import { useTopologyStore } from '@/stores';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

const samplePorts = (count: number) =>
  Array.from({ length: count }, (_, idx) => ({
    id: `p-${idx}`,
    connection_id: 'conn-1',
    protocol: 'tcp' as const,
    port: [443, 8443, 9000, 9443][idx] ?? 5000 + idx,
    description: null,
    created_at: '2026-12-22T09:00:00Z',
    updated_at: '2026-12-22T09:00:00Z',
  }));

const sampleConnectionLink: ConnectionLinkSummaryDto = {
  id: 'conn-1',
  name: 'APP to DB',
  source_component_id: 'comp-app',
  source_component_name: 'APP-01',
  destination_component_id: 'comp-db',
  destination_component_name: 'DB-01',
  purpose: 'Database queries',
  description: null,
  status: 'active',
  requires_attention: false,
  ports: [
    {
      id: 'port-5432',
      connection_id: 'conn-1',
      protocol: 'tcp',
      port: 5432,
      description: 'PostgreSQL',
      created_at: '2026-12-22T09:00:00Z',
      updated_at: '2026-12-22T09:00:00Z',
    },
  ],
};

const sampleZones: TopologyDiagramZone[] = [
  {
    id: 'dz-app',
    zoneId: 'zone-app',
    positionX: 40,
    positionY: 40,
    width: 260,
    height: 200,
    visualSettings: {},
    linkedZone: {
      id: 'zone-app',
      name: 'App Zone',
      zone_type: 'application',
      environment: 'production',
      description: null,
      color: '#2563eb',
      status: 'active',
      component_count: 1,
    },
  },
  {
    id: 'dz-db',
    zoneId: 'zone-db',
    positionX: 380,
    positionY: 40,
    width: 260,
    height: 200,
    visualSettings: {},
    linkedZone: {
      id: 'zone-db',
      name: 'Database Zone',
      zone_type: 'database',
      environment: 'production',
      description: null,
      color: '#7c3aed',
      status: 'active',
      component_count: 1,
    },
  },
];

const sampleNodes: TopologyNode[] = [
  {
    id: 'n-app',
    componentId: 'comp-app',
    diagramZoneId: 'dz-app',
    label: 'APP-01',
    customLabel: null,
    visualType: 'generic_server',
    positionX: 80,
    positionY: 90,
    width: 190,
    height: 80,
    styleData: {},
    linkedComponent: {
      id: 'comp-app',
      name: 'APP-01',
      component_type: 'application_server',
      custom_type_label: null,
      hostname: 'app01.prod.internal',
      environment: 'production',
      custom_environment_label: null,
      operating_system: 'Ubuntu',
      owner: 'Platform',
      status: 'active',
      zone_id: 'zone-app',
      zone_name: 'App Zone',
      primary_ip: '10.10.1.10',
      ip_addresses: [
        {
          id: 'ip-1',
          component_id: 'comp-app',
          address: '10.10.1.10',
          address_type: 'ipv4',
          label: 'Primary',
          is_primary: true,
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
        },
      ],
    },
  },
  {
    id: 'n-db',
    componentId: 'comp-db',
    diagramZoneId: 'dz-db',
    label: 'DB-01',
    customLabel: null,
    visualType: 'generic_server',
    positionX: 410,
    positionY: 90,
    width: 190,
    height: 80,
    styleData: {},
    linkedComponent: {
      id: 'comp-db',
      name: 'DB-01',
      component_type: 'database_server',
      custom_type_label: null,
      hostname: 'db01.prod.internal',
      environment: 'production',
      custom_environment_label: null,
      operating_system: 'Ubuntu',
      owner: 'DBA',
      status: 'active',
      zone_id: 'zone-db',
      zone_name: 'Database Zone',
      primary_ip: '10.10.2.20',
      ip_addresses: [
        {
          id: 'ip-2',
          component_id: 'comp-db',
          address: '10.10.2.20',
          address_type: 'ipv4',
          label: 'Primary',
          is_primary: true,
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
        },
      ],
    },
  },
];

const sampleEdges: TopologyEdge[] = [
  {
    id: 'e-1',
    connectionId: 'conn-1',
    sourceNodeId: 'n-app',
    targetNodeId: 'n-db',
    label: null,
    edgeType: 'smoothstep',
    animated: false,
    styleData: {},
    linkedConnection: sampleConnectionLink,
  },
];

const indirectOnlySummary: Record<string, ConnectionTestingSummaryDto> = {
  'conn-1': {
    connection_id: 'conn-1',
    overall_status: 'untested',
    has_indirect_observations: true,
    latest_applicable_test: null,
    latest_indirect_test: {
      id: 't-local',
      test_type: 'tcp',
      execution_method: 'local',
      execution_origin: 'InfraFlow Host',
      execution_component_id: null,
      execution_component_name: null,
      target_component_id: 'comp-db',
      target_component_name: 'DB-01',
      connection_id: 'conn-1',
      connection_name: 'APP to DB',
      connection_source_name: 'APP-01',
      connection_destination_name: 'DB-01',
      connection_port_id: 'port-5432',
      applicability: 'indirect',
      source_ip_snapshot: null,
      destination_ip: '10.10.2.20',
      protocol: 'tcp',
      destination_port: 5432,
      result: 'success',
      response_time_ms: 3.2,
      packet_loss_percent: null,
      attempts: 1,
      error_code: null,
      error_message: null,
      notes: null,
      tested_at: '2026-12-22T10:00:00Z',
      created_at: '2026-12-22T10:00:01Z',
      updated_at: '2026-12-22T10:00:01Z',
    },
    ports: [
      {
        connection_port_id: 'port-5432',
        protocol: 'tcp',
        port: 5432,
        description: 'PostgreSQL',
        status: 'untested',
        latest_applicable_test: null,
        has_indirect_observations: true,
        latest_indirect_test: null,
      },
    ],
  },
};

describe('Phase 6 Visualization Modes', () => {
  beforeEach(() => {
    useTopologyStore.getState().clearDiagram();
    useTopologyStore.getState().setVisualizationMode('infrastructure');
    useTopologyStore.getState().resetDisplayConfig();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats compact single, dual, and multi-port labels respecting display configuration', () => {
    const dual = { ...sampleConnectionLink, ports: samplePorts(2), name: null };
    expect(
      formatModeConnectionLabel(dual, null, DEFAULT_DISPLAY_CONFIG.connectionLabels, true),
    ).toBe('TCP : 443, 8443');

    const quad = { ...sampleConnectionLink, ports: samplePorts(4), name: 'API Gateway' };
    expect(
      formatModeConnectionLabel(quad, null, DEFAULT_DISPLAY_CONFIG.connectionLabels, true),
    ).toBe('TCP · 4 ports • API Gateway');

    expect(
      formatModeConnectionLabel(
        quad,
        null,
        { showName: false, showProtocol: true, showPort: true, showStatus: true },
        true,
      ),
    ).toBe('TCP · 4 ports • Active');
  });

  it('filters elements per mode and never counts Indirect observations as Verified', () => {
    // Infrastructure filter: database_server only -> hides APP-01 and edge
    const infraRes = computeVisualizationVisibility({
      mode: 'infrastructure',
      filters: {
        ...DEFAULT_FILTERS_BY_MODE,
        infrastructure: {
          ...DEFAULT_FILTERS_BY_MODE.infrastructure,
          componentType: 'database_server',
        },
      },
      searchQuery: '',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
    });
    expect(infraRes.visibleNodeIds.has('n-db')).toBe(true);
    expect(infraRes.visibleNodeIds.has('n-app')).toBe(false);
    expect(infraRes.visibleEdgeIds.size).toBe(0);

    // Network Flow filter: port 5432 matches, port 3306 hides edge
    const flowMatch = computeVisualizationVisibility({
      mode: 'network_flow',
      filters: {
        ...DEFAULT_FILTERS_BY_MODE,
        network_flow: { ...DEFAULT_FILTERS_BY_MODE.network_flow, port: '5432' },
      },
      searchQuery: '',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
    });
    expect(flowMatch.visibleEdgeIds.has('e-1')).toBe(true);

    const flowMiss = computeVisualizationVisibility({
      mode: 'network_flow',
      filters: {
        ...DEFAULT_FILTERS_BY_MODE,
        network_flow: { ...DEFAULT_FILTERS_BY_MODE.network_flow, port: '3306' },
      },
      searchQuery: '',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
    });
    expect(flowMiss.visibleEdgeIds.size).toBe(0);

    // Testing filter: indirect-only connection MUST NOT match 'verified', MUST match 'indirect'
    const verifiedFilter = computeVisualizationVisibility({
      mode: 'testing',
      filters: {
        ...DEFAULT_FILTERS_BY_MODE,
        testing: { ...DEFAULT_FILTERS_BY_MODE.testing, status: 'verified' },
      },
      searchQuery: '',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      connectionTestingSummaries: indirectOnlySummary,
    });
    expect(verifiedFilter.visibleEdgeIds.size).toBe(0);

    const indirectFilter = computeVisualizationVisibility({
      mode: 'testing',
      filters: {
        ...DEFAULT_FILTERS_BY_MODE,
        testing: { ...DEFAULT_FILTERS_BY_MODE.testing, status: 'indirect' },
      },
      searchQuery: '',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      connectionTestingSummaries: indirectOnlySummary,
    });
    expect(indirectFilter.visibleEdgeIds.has('e-1')).toBe(true);

    // Search across hostname, IP, zone name, and connection name
    const ipSearch = computeVisualizationVisibility({
      mode: 'infrastructure',
      filters: DEFAULT_FILTERS_BY_MODE,
      searchQuery: '10.10.2.20',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
    });
    expect(ipSearch.searchMatchNodeIds.has('n-db')).toBe(true);

    const zoneSearch = computeVisualizationVisibility({
      mode: 'infrastructure',
      filters: DEFAULT_FILTERS_BY_MODE,
      searchQuery: 'Database Zone',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
    });
    expect(zoneSearch.searchMatchZoneIds.has('dz-db')).toBe(true);
  });

  it('switches modes without altering layout/dirty state, adapts properties panel, and preserves independent filters', async () => {
    const diagramDto = {
      id: 'diag-p6',
      name: 'Phase 6 Multi-Mode Diagram',
      description: null,
      viewport: { x: 0, y: 0, zoom: 1 },
      zones: sampleZones.map((z) => ({
        id: z.id,
        diagram_id: 'diag-p6',
        zone_id: z.zoneId,
        position_x: z.positionX,
        position_y: z.positionY,
        width: z.width,
        height: z.height,
        visual_settings: z.visualSettings,
        zone: z.linkedZone,
        created_at: '2026-12-22T09:00:00Z',
        updated_at: '2026-12-22T09:00:00Z',
      })),
      nodes: sampleNodes.map((n) => ({
        id: n.id,
        diagram_id: 'diag-p6',
        component_id: n.componentId,
        diagram_zone_id: n.diagramZoneId,
        label: n.label,
        custom_label: n.customLabel,
        visual_type: n.visualType,
        position_x: n.positionX,
        position_y: n.positionY,
        width: n.width,
        height: n.height,
        style_data: n.styleData,
        component: n.linkedComponent,
        created_at: '2026-12-22T09:00:00Z',
        updated_at: '2026-12-22T09:00:00Z',
      })),
      edges: sampleEdges.map((e) => ({
        id: e.id,
        diagram_id: 'diag-p6',
        connection_id: e.connectionId,
        source_node_id: e.sourceNodeId,
        target_node_id: e.targetNodeId,
        label: e.label,
        edge_type: e.edgeType,
        animated: e.animated,
        style_data: e.styleData,
        connection: e.linkedConnection,
        created_at: '2026-12-22T09:00:00Z',
        updated_at: '2026-12-22T09:00:00Z',
      })),
      annotations: [],
      created_at: '2026-12-22T09:00:00Z',
      updated_at: '2026-12-22T09:00:00Z',
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/connections/testing-summaries')) {
        return jsonResponse(indirectOnlySummary);
      }
      if (url.endsWith('/diagrams')) {
        return jsonResponse([
          {
            id: 'diag-p6',
            name: 'Phase 6 Multi-Mode Diagram',
            description: null,
            node_count: 2,
            edge_count: 1,
            annotation_count: 0,
            created_at: '2026-12-22T09:00:00Z',
            updated_at: '2026-12-22T09:00:00Z',
          },
        ]);
      }
      if (url.endsWith('/diagrams/diag-p6')) return jsonResponse(diagramDto);
      return jsonResponse({});
    });

    renderWithQuery(<TopologyWorkspace />);
    await screen.findByText('Phase 6 Multi-Mode Diagram');

    const initialPositions = useTopologyStore
      .getState()
      .nodes.map((n) => ({ id: n.id, x: n.positionX, y: n.positionY }));

    // 1. Select APP-01 and switch to Network Flow View -> shows Documented Communication Paths
    act(() => {
      useTopologyStore.getState().setSelection(['n-app'], []);
    });
    fireEvent.click(screen.getByRole('button', { name: /Network Flow View/i }));
    expect(await screen.findByTestId('network-flow-mode-banner')).toBeInTheDocument();
    expect(screen.getByTestId('properties-active-mode')).toHaveTextContent('Network Flow');
    expect(screen.getByTestId('node-flow-paths-section')).toHaveTextContent('Outbound (1)');

    // 2. Open Filter Bar in Network Flow View and apply port filter; switch to Testing View -> filter stays isolated
    fireEvent.click(screen.getByRole('button', { name: /Toggle filters/i }));
    const portFilterInput = screen.getByLabelText(/Filter flow by port/i);
    fireEvent.change(portFilterInput, { target: { value: '5432' } });
    expect(useTopologyStore.getState().visualizationFilters.network_flow.port).toBe('5432');

    // 3. Switch to Testing View and select edge -> shows Testing Observation priority card with Indirect notice
    act(() => {
      useTopologyStore.getState().setSelection([], ['e-1']);
    });
    fireEvent.click(screen.getByRole('button', { name: /Toggle Testing View/i }));
    expect(await screen.findByTestId('testing-view-legend')).toBeInTheDocument();
    expect(await screen.findByTestId('edge-testing-priority-card')).toHaveTextContent(
      /Indirect observation only/i,
    );

    // 4. Filter Testing View to Verified -> hides indirect-only edge and clears selection with notice
    fireEvent.change(screen.getByLabelText(/Filter testing view by status/i), {
      target: { value: 'verified' },
    });
    expect(await screen.findByTestId('selection-cleared-notice')).toBeInTheDocument();
    expect(useTopologyStore.getState().selectedEdgeIds).toHaveLength(0);

    // 5. Open Display Config popover and toggle hostname display -> presentation only, diagram remains clean
    fireEvent.click(screen.getByRole('button', { name: /Display options/i }));
    fireEvent.click(screen.getByLabelText('Hostname'));
    const snapshot = useTopologyStore.getState().getVisualizationPresentationSnapshot();
    expect(snapshot.displayConfig.componentLabels.showHostname).toBe(true);
    expect(snapshot.mode).toBe('testing');

    // Verify layout positions are untouched, diagram is not dirty, and no test execution API was called
    const finalPositions = useTopologyStore
      .getState()
      .nodes.map((n) => ({ id: n.id, x: n.positionX, y: n.positionY }));
    expect(finalPositions).toEqual(initialPositions);
    expect(useTopologyStore.getState().isDirty).toBe(false);
    expect(
      fetchSpy.mock.calls.some(([u]) => String(u).includes('/network-tests/local')),
    ).toBe(false);
  });
});
