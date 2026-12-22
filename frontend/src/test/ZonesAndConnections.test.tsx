import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatConnectionPortsLabel } from '@/modules/connections/constants';
import { ConnectionsPage } from '@/modules/connections/pages/ConnectionsPage';
import { TopologyWorkspace } from '@/modules/topology/components/TopologyWorkspace';
import { ZonesPage } from '@/modules/zones/pages/ZonesPage';
import type { DiagramDetailDto } from '@/schemas/diagram';
import { useTopologyStore } from '@/stores';

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe('Phase 3 Zones, Connections & Topology Integration', () => {
  beforeEach(() => {
    useTopologyStore.getState().clearDiagram();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats compact protocol/port labels accurately for single, dual, and multi-port connections', () => {
    expect(formatConnectionPortsLabel([{ protocol: 'tcp', port: 5432 }])).toBe('TCP : 5432');
    expect(
      formatConnectionPortsLabel([
        { protocol: 'tcp', port: 5432 },
        { protocol: 'tcp', port: 6432 },
      ]),
    ).toBe('TCP : 5432, 6432');
    expect(
      formatConnectionPortsLabel([
        { protocol: 'tcp', port: 5432 },
        { protocol: 'tcp', port: 6432 },
        { protocol: 'tcp', port: 9100 },
      ]),
    ).toBe('TCP : 3 ports');
    expect(formatConnectionPortsLabel([{ protocol: 'icmp', port: null }])).toBe('ICMP');
  });

  it('renders ZonesPage and opens Zone detail drawer with assigned components', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/zones/zone_1')) {
        return new Response(
          JSON.stringify({
            id: 'zone_1',
            name: 'Database Zone',
            zone_type: 'database',
            environment: 'production',
            description: 'Isolated DB tier',
            color: '#7c3aed',
            status: 'active',
            component_count: 1,
            diagram_count: 1,
            created_at: '2026-12-22T10:00:00Z',
            updated_at: '2026-12-22T10:00:00Z',
            archived_at: null,
            components: [
              {
                id: 'comp_db_1',
                name: 'DB-PRIMARY-01',
                component_type: 'database_server',
                custom_type_label: null,
                hostname: 'db01.prod.local',
                environment: 'production',
                custom_environment_label: null,
                zone_id: 'zone_1',
                zone_name: 'Database Zone',
                owner: 'DBA',
                status: 'active',
                primary_ip: '10.10.2.20',
                ip_count: 1,
                diagram_count: 1,
                created_at: '2026-12-22T10:00:00Z',
                updated_at: '2026-12-22T10:00:00Z',
                archived_at: null,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'zone_1',
              name: 'Database Zone',
              zone_type: 'database',
              environment: 'production',
              description: 'Isolated DB tier',
              color: '#7c3aed',
              status: 'active',
              component_count: 1,
              diagram_count: 1,
              created_at: '2026-12-22T10:00:00Z',
              updated_at: '2026-12-22T10:00:00Z',
              archived_at: null,
            },
          ],
          total: 1,
          page: 1,
          page_size: 50,
          total_pages: 1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const user = userEvent.setup();
    renderWithQuery(<ZonesPage onOpenComponent={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Database Zone')).toBeInTheDocument();
    });

    await user.click(screen.getByText('Database Zone'));
    await waitFor(() => {
      expect(screen.getByText('DB-PRIMARY-01')).toBeInTheDocument();
    });
  });

  it('renders ConnectionsPage with directional endpoints, multi-port summary, and Attention badge', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'conn_1',
              name: 'App to Primary DB',
              source_component_id: 'comp_app_1',
              source_component_name: 'APP-01',
              source_component_status: 'active',
              destination_component_id: 'comp_db_1',
              destination_component_name: 'DB-01',
              destination_component_status: 'archived',
              environment: 'production',
              purpose: 'SQL queries',
              description: null,
              status: 'active',
              requires_attention: true,
              ports: [
                {
                  id: 'p1',
                  connection_id: 'conn_1',
                  protocol: 'tcp',
                  port: 5432,
                  description: 'PostgreSQL',
                  created_at: '2026-12-22T10:00:00Z',
                  updated_at: '2026-12-22T10:00:00Z',
                },
                {
                  id: 'p2',
                  connection_id: 'conn_1',
                  protocol: 'tcp',
                  port: 6432,
                  description: 'Pooler',
                  created_at: '2026-12-22T10:00:00Z',
                  updated_at: '2026-12-22T10:00:00Z',
                },
              ],
              diagram_count: 1,
              created_at: '2026-12-22T10:00:00Z',
              updated_at: '2026-12-22T10:00:00Z',
              archived_at: null,
            },
          ],
          total: 1,
          page: 1,
          page_size: 50,
          total_pages: 1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderWithQuery(<ConnectionsPage onOpenDiagram={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('App to Primary DB')).toBeInTheDocument();
    });
    expect(screen.getByText('TCP : 5432, 6432')).toBeInTheDocument();
    expect(screen.getByText('Attention')).toBeInTheDocument();
  });

  it('displays Zone properties and linked Connection ports in TopologyWorkspace properties panel', async () => {
    const diagramWithZoneAndConn: DiagramDetailDto = {
      id: 'diag_p3',
      name: 'Production Network',
      description: null,
      viewport: { x: 0, y: 0, zoom: 1 },
      zones: [
        {
          id: 'dzone_1',
          diagram_id: 'diag_p3',
          zone_id: 'zone_1',
          position_x: 40,
          position_y: 40,
          width: 480,
          height: 260,
          visual_settings: { opacity: 0.1 },
          zone: {
            id: 'zone_1',
            name: 'App Zone',
            zone_type: 'application',
            environment: 'production',
            description: null,
            color: '#4f46e5',
            status: 'active',
            component_count: 1,
          },
          created_at: '2026-12-22T10:00:00Z',
          updated_at: '2026-12-22T10:00:00Z',
        },
      ],
      nodes: [
        {
          id: 'node_1',
          diagram_id: 'diag_p3',
          component_id: 'comp_app_1',
          diagram_zone_id: 'dzone_1',
          label: 'APP-01',
          custom_label: null,
          visual_type: 'generic_server',
          position_x: 80,
          position_y: 100,
          width: 180,
          height: 74,
          style_data: {},
          component: null,
          created_at: '2026-12-22T10:00:00Z',
          updated_at: '2026-12-22T10:00:00Z',
        },
        {
          id: 'node_2',
          diagram_id: 'diag_p3',
          component_id: 'comp_db_1',
          diagram_zone_id: null,
          label: 'DB-01',
          custom_label: null,
          visual_type: 'generic_server',
          position_x: 340,
          position_y: 100,
          width: 180,
          height: 74,
          style_data: {},
          component: null,
          created_at: '2026-12-22T10:00:00Z',
          updated_at: '2026-12-22T10:00:00Z',
        },
      ],
      edges: [
        {
          id: 'edge_linked_1',
          diagram_id: 'diag_p3',
          connection_id: 'conn_1',
          source_node_id: 'node_1',
          target_node_id: 'node_2',
          label: 'App to DB',
          edge_type: 'smoothstep',
          animated: false,
          style_data: {},
          connection: {
            id: 'conn_1',
            name: 'App to DB',
            source_component_id: 'comp_app_1',
            source_component_name: 'APP-01',
            destination_component_id: 'comp_db_1',
            destination_component_name: 'DB-01',
            purpose: 'SQL data access',
            description: null,
            status: 'active',
            requires_attention: false,
            ports: [
              {
                id: 'p1',
                connection_id: 'conn_1',
                protocol: 'tcp',
                port: 5432,
                description: 'PostgreSQL',
                created_at: '2026-12-22T10:00:00Z',
                updated_at: '2026-12-22T10:00:00Z',
              },
              {
                id: 'p2',
                connection_id: 'conn_1',
                protocol: 'tcp',
                port: 6432,
                description: 'Pooler',
                created_at: '2026-12-22T10:00:00Z',
                updated_at: '2026-12-22T10:00:00Z',
              },
            ],
          },
          created_at: '2026-12-22T10:00:00Z',
          updated_at: '2026-12-22T10:00:00Z',
        },
      ],
      annotations: [],
      created_at: '2026-12-22T10:00:00Z',
      updated_at: '2026-12-22T10:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/diagrams')) {
        return new Response(
          JSON.stringify([
            {
              id: 'diag_p3',
              name: 'Production Network',
              description: null,
              node_count: 2,
              edge_count: 1,
              annotation_count: 0,
              created_at: '2026-12-22T10:00:00Z',
              updated_at: '2026-12-22T10:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(diagramWithZoneAndConn), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderWithQuery(<TopologyWorkspace />);

    await waitFor(() => {
      expect(screen.getByText('Production Network')).toBeInTheDocument();
    });

    // Verify Port Labels toggle button works
    const portsToggle = screen.getByRole('button', { name: 'Toggle port labels' });
    expect(portsToggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(portsToggle);
    expect(portsToggle).toHaveAttribute('aria-pressed', 'false');

    // Select DiagramZone and verify zone properties panel renders
    act(() => {
      useTopologyStore.getState().selectDiagramZone('dzone_1');
    });
    await waitFor(() => {
      expect(screen.getByTestId('zone-properties-panel')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Remove from Diagram' })).toBeInTheDocument();

    // Select linked Edge and verify multi-port connection details appear
    act(() => {
      useTopologyStore.getState().setSelection([], ['edge_linked_1']);
    });
    await waitFor(() => {
      expect(screen.getByTestId('linked-connection-section')).toBeInTheDocument();
    });
    expect(screen.getByText('TCP : 5432')).toBeInTheDocument();
    expect(screen.getByText('TCP : 6432')).toBeInTheDocument();
    expect(screen.getByText('PostgreSQL')).toBeInTheDocument();
  });
});
