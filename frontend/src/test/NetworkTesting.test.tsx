import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionDetailDrawer } from '@/modules/connections/components/ConnectionDetailDrawer';
import { ComponentDetailDrawer } from '@/modules/inventory/components/ComponentDetailDrawer';
import { NetworkTestModal } from '@/modules/testing/components/NetworkTestModal';
import { NetworkTestingPage } from '@/modules/testing/pages/NetworkTestingPage';
import { TopologyWorkspace } from '@/modules/topology/components/TopologyWorkspace';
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

const mockConnectionDetail = {
  id: 'conn-1',
  name: 'APP to DB',
  purpose: 'Database queries',
  description: null,
  environment: 'production',
  status: 'active',
  requires_attention: false,
  source_component: {
    id: 'comp-app',
    name: 'APP-SERVER-01',
    component_type: 'application_server',
    hostname: 'app01.internal',
    environment: 'production',
    status: 'active',
    primary_ip: '10.10.1.10',
    zone_id: null,
    zone_name: null,
    ip_addresses: [
      {
        id: 'ip-app',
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
  destination_component: {
    id: 'comp-db',
    name: 'DB-SERVER-01',
    component_type: 'database_server',
    hostname: 'db01.internal',
    environment: 'production',
    status: 'active',
    primary_ip: '10.10.2.20',
    zone_id: null,
    zone_name: null,
    ip_addresses: [
      {
        id: 'ip-db',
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
    {
      id: 'port-6432',
      connection_id: 'conn-1',
      protocol: 'tcp',
      port: 6432,
      description: 'PgBouncer',
      created_at: '2026-12-22T09:00:00Z',
      updated_at: '2026-12-22T09:00:00Z',
    },
  ],
  diagrams: [],
  created_at: '2026-12-22T09:00:00Z',
  updated_at: '2026-12-22T09:00:00Z',
  archived_at: null,
};

const mockDirectPamTest = {
  id: 'test-pam-1',
  test_type: 'tcp',
  execution_method: 'pam',
  execution_origin: 'APP-SERVER-01',
  execution_component_id: 'comp-app',
  execution_component_name: 'APP-SERVER-01',
  target_component_id: 'comp-db',
  target_component_name: 'DB-SERVER-01',
  connection_id: 'conn-1',
  connection_name: 'APP to DB',
  connection_source_name: 'APP-SERVER-01',
  connection_destination_name: 'DB-SERVER-01',
  connection_port_id: 'port-5432',
  applicability: 'direct',
  source_ip_snapshot: '10.10.1.10',
  destination_ip: '10.10.2.20',
  protocol: 'tcp',
  destination_port: 5432,
  result: 'success',
  response_time_ms: 4.2,
  packet_loss_percent: null,
  attempts: null,
  error_code: null,
  error_message: null,
  notes: 'Executed manually via PAM',
  tested_at: '2026-12-22T10:00:00Z',
  created_at: '2026-12-22T10:05:00Z',
  updated_at: '2026-12-22T10:05:00Z',
};

const mockIndirectLocalTest = {
  ...mockDirectPamTest,
  id: 'test-local-1',
  execution_method: 'local',
  execution_origin: 'InfraFlow Host',
  execution_component_id: null,
  execution_component_name: null,
  connection_port_id: 'port-6432',
  destination_port: 6432,
  applicability: 'indirect',
  source_ip_snapshot: null,
  notes: 'Local laptop check',
};

const mockTestingSummary = {
  connection_id: 'conn-1',
  overall_status: 'partially_verified',
  has_indirect_observations: true,
  latest_applicable_test: mockDirectPamTest,
  latest_indirect_test: mockIndirectLocalTest,
  ports: [
    {
      connection_port_id: 'port-5432',
      protocol: 'tcp',
      port: 5432,
      description: 'PostgreSQL',
      status: 'verified',
      latest_applicable_test: mockDirectPamTest,
      has_indirect_observations: false,
      latest_indirect_test: null,
    },
    {
      connection_port_id: 'port-6432',
      protocol: 'tcp',
      port: 6432,
      description: 'PgBouncer',
      status: 'untested',
      latest_applicable_test: null,
      has_indirect_observations: true,
      latest_indirect_test: mockIndirectLocalTest,
    },
  ],
};

const mockOverview = {
  total_tests: 2,
  successful_tests: 2,
  failed_tests: 0,
  error_tests: 0,
  cancelled_tests: 0,
  untested_active_connections: 1,
  defaults: {
    local_origin: 'InfraFlow Host',
    icmp_attempts: 4,
    icmp_timeout_seconds: 1,
    tcp_timeout_seconds: 3,
    max_duration_seconds: 15,
    max_concurrency: 5,
    allow_public_ips: true,
  },
};

describe('Phase 4 Network Connectivity Testing UI & Integration', () => {
  beforeEach(() => {
    useTopologyStore.getState().clearDiagram();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders NetworkTestingPage summary, method/applicability badges, and record details', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/network-tests/summary')) return jsonResponse(mockOverview);
      if (url.includes('/network-tests')) {
        return jsonResponse({
          items: [mockDirectPamTest, mockIndirectLocalTest],
          total: 2,
          page: 1,
          page_size: 20,
          total_pages: 1,
        });
      }
      if (url.includes('/components')) {
        return jsonResponse({ items: [], total: 0, page: 1, page_size: 100, total_pages: 1 });
      }
      if (url.includes('/connections')) {
        return jsonResponse({ items: [], total: 0, page: 1, page_size: 100, total_pages: 1 });
      }
      return jsonResponse({});
    });

    renderWithQuery(<NetworkTestingPage />);

    expect(await screen.findByText('Network Connectivity Testing')).toBeInTheDocument();
    expect(await screen.findByText('PAM (Manual)')).toBeInTheDocument();
    expect(screen.getAllByText('Local').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('InfraFlow Host')).toBeInTheDocument();
    expect(screen.getByText('APP-SERVER-01')).toBeInTheDocument();
    expect(screen.getByText('Direct')).toBeInTheDocument();
    expect(screen.getByText('Indirect')).toBeInTheDocument();

    // Open record detail modal
    const viewButtons = screen.getAllByRole('button', { name: /View/i });
    fireEvent.click(viewButtons[0]);
    const dialog = await screen.findByRole('dialog', { name: /Network test details/i });
    expect(within(dialog).getByText('10.10.1.10')).toBeInTheDocument();
    expect(within(dialog).getByText('10.10.2.20')).toBeInTheDocument();
  });

  it('shows explicit execution origin, indirect notice on Local test, and origin mismatch warning on PAM test', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/network-tests/summary')) return jsonResponse(mockOverview);
      if (url.includes('/connections/conn-1')) return jsonResponse(mockConnectionDetail);
      if (url.includes('/connections')) {
        return jsonResponse({
          items: [
            {
              id: 'conn-1',
              name: 'APP to DB',
              source_component_id: 'comp-app',
              source_component_name: 'APP-SERVER-01',
              source_component_status: 'active',
              destination_component_id: 'comp-db',
              destination_component_name: 'DB-SERVER-01',
              destination_component_status: 'active',
              environment: 'production',
              purpose: 'DB',
              description: null,
              status: 'active',
              requires_attention: false,
              ports: mockConnectionDetail.ports,
              diagram_count: 0,
              created_at: '2026-12-22T09:00:00Z',
              updated_at: '2026-12-22T09:00:00Z',
              archived_at: null,
            },
          ],
          total: 1,
          page: 1,
          page_size: 100,
          total_pages: 1,
        });
      }
      if (url.includes('/components')) {
        return jsonResponse({
          items: [
            {
              id: 'comp-app',
              name: 'APP-SERVER-01',
              component_type: 'application_server',
              custom_type_label: null,
              hostname: 'app01.internal',
              environment: 'production',
              custom_environment_label: null,
              status: 'active',
              owner: null,
              zone_id: null,
              zone_name: null,
              primary_ip: '10.10.1.10',
              ip_count: 1,
              diagram_count: 0,
              created_at: '2026-12-22T09:00:00Z',
              updated_at: '2026-12-22T09:00:00Z',
              archived_at: null,
            },
          ],
          total: 1,
          page: 1,
          page_size: 100,
          total_pages: 1,
        });
      }
      if (url.includes('/network-tests/local') && init?.method === 'POST') {
        return jsonResponse(mockIndirectLocalTest, 201);
      }
      if (url.includes('/network-tests/pam') && init?.method === 'POST') {
        return jsonResponse(mockDirectPamTest, 201);
      }
      return jsonResponse({});
    });

    renderWithQuery(
      <NetworkTestModal
        open={true}
        context={{
          initialTab: 'local',
          initialTestType: 'tcp',
          connectionId: 'conn-1',
          defaultDestinationIp: '10.10.2.20',
        }}
        onClose={() => {}}
      />,
    );

    // Local tab must show explicit InfraFlow Host origin & Indirect warning
    expect(await screen.findByText(/Indirect Observation Notice/i)).toBeInTheDocument();
    expect(screen.getByTestId('local-execution-context')).toHaveTextContent('InfraFlow Host');

    fireEvent.click(screen.getByRole('button', { name: /Run Local TCP Test/i }));
    expect(await screen.findByTestId('completed-test-result')).toHaveTextContent('Indirect');

    // Switch to PAM tab and verify origin mismatch warning when typing a different origin
    fireEvent.click(screen.getByRole('button', { name: /Record PAM Test/i }));
    const originInput = await screen.findByLabelText(/Execution Origin/i);
    fireEvent.change(originInput, { target: { value: 'JUMPBOX-99' } });
    expect(await screen.findByTestId('pam-origin-mismatch-warning')).toBeInTheDocument();

    // Restore matching source origin and save PAM record
    fireEvent.change(originInput, { target: { value: 'APP-SERVER-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Save PAM Record/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/network-tests/pam'),
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('displays per-port status in ConnectionDetailDrawer and ICMP status in ComponentDetailDrawer', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/connections/conn-1/testing-summary')) {
        return jsonResponse(mockTestingSummary);
      }
      if (url.includes('/connections/conn-1')) return jsonResponse(mockConnectionDetail);
      if (url.includes('/components/comp-db/network-tests')) {
        return jsonResponse({
          component_id: 'comp-db',
          icmp_status: 'no_icmp_response',
          latest_icmp_test: {
            ...mockIndirectLocalTest,
            id: 'icmp-1',
            test_type: 'icmp',
            protocol: 'icmp',
            destination_port: null,
            result: 'failed',
            applicability: null,
            error_code: 'NO_ICMP_RESPONSE',
            error_message: 'No ICMP Response received within the configured test window.',
          },
          latest_tcp_tests: [mockDirectPamTest],
          items: [mockDirectPamTest],
          total: 1,
          page: 1,
          page_size: 10,
          total_pages: 1,
        });
      }
      if (url.includes('/components/comp-db')) {
        return jsonResponse({
          ...mockConnectionDetail.destination_component,
          custom_type_label: null,
          custom_environment_label: null,
          purpose: 'Primary database',
          description: null,
          owner: 'DBA',
          operating_system: 'Ubuntu',
          cpu_cores: 8,
          memory_gb: 32,
          storage_gb: 500,
          additional_specs: null,
          diagrams: [],
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
          archived_at: null,
        });
      }
      return jsonResponse({});
    });

    const { unmount } = renderWithQuery(
      <ConnectionDetailDrawer
        connectionId="conn-1"
        onClose={() => {}}
        onEdit={() => {}}
        onOpenDiagram={() => {}}
      />,
    );

    const connSummary = await screen.findByTestId('connection-testing-summary');
    expect(connSummary).toHaveTextContent('Partially Verified');
    expect(connSummary).toHaveTextContent('Verified');
    expect(connSummary).toHaveTextContent('Untested');
    expect(connSummary).toHaveTextContent('Indirect');
    unmount();

    renderWithQuery(
      <ComponentDetailDrawer
        componentId="comp-db"
        onClose={() => {}}
        onEdit={() => {}}
        onOpenDiagram={() => {}}
      />,
    );

    const compSection = await screen.findByTestId('component-testing-section');
    expect(compSection).toHaveTextContent('No ICMP Response');
    expect(compSection).not.toHaveTextContent(/\bOnline\b/);
    expect(screen.getByRole('button', { name: /Run ICMP Test/i })).toBeInTheDocument();
  });

  it('toggles Testing View in TopologyWorkspace and exposes per-port test status on linked edge', async () => {
    const diagram = {
      id: 'diag-p4',
      name: 'Phase 4 Topology',
      description: null,
      viewport: { x: 0, y: 0, zoom: 1 },
      zones: [],
      nodes: [
        {
          id: 'n1',
          diagram_id: 'diag-p4',
          component_id: 'comp-app',
          diagram_zone_id: null,
          label: 'APP-SERVER-01',
          custom_label: null,
          visual_type: 'generic_server',
          position_x: 100,
          position_y: 100,
          width: 200,
          height: 84,
          style_data: {},
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
          component: {
            id: 'comp-app',
            name: 'APP-SERVER-01',
            component_type: 'application_server',
            custom_type_label: null,
            hostname: 'app01.internal',
            environment: 'production',
            custom_environment_label: null,
            operating_system: 'Ubuntu',
            status: 'active',
            owner: null,
            zone_id: null,
            zone_name: null,
            primary_ip: '10.10.1.10',
            ip_addresses: [],
          },
        },
        {
          id: 'n2',
          diagram_id: 'diag-p4',
          component_id: 'comp-db',
          diagram_zone_id: null,
          label: 'DB-SERVER-01',
          custom_label: null,
          visual_type: 'generic_server',
          position_x: 420,
          position_y: 100,
          width: 200,
          height: 84,
          style_data: {},
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
          component: {
            id: 'comp-db',
            name: 'DB-SERVER-01',
            component_type: 'database_server',
            custom_type_label: null,
            hostname: 'db01.internal',
            environment: 'production',
            custom_environment_label: null,
            operating_system: 'Ubuntu',
            status: 'active',
            owner: null,
            zone_id: null,
            zone_name: null,
            primary_ip: '10.10.2.20',
            ip_addresses: [],
          },
        },
      ],
      edges: [
        {
          id: 'e1',
          diagram_id: 'diag-p4',
          connection_id: 'conn-1',
          source_node_id: 'n1',
          target_node_id: 'n2',
          label: null,
          edge_type: 'smoothstep',
          animated: false,
          style_data: {},
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
          connection: {
            id: 'conn-1',
            name: 'APP to DB',
            source_component_id: 'comp-app',
            source_component_name: 'APP-SERVER-01',
            destination_component_id: 'comp-db',
            destination_component_name: 'DB-SERVER-01',
            purpose: 'Database queries',
            description: null,
            status: 'active',
            requires_attention: false,
            ports: mockConnectionDetail.ports,
          },
        },
      ],
      annotations: [],
      created_at: '2026-12-22T09:00:00Z',
      updated_at: '2026-12-22T09:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/connections/testing-summaries')) {
        return jsonResponse({ 'conn-1': mockTestingSummary });
      }
      if (url.endsWith('/diagrams')) {
        return jsonResponse([
          {
            id: 'diag-p4',
            name: 'Phase 4 Topology',
            description: null,
            node_count: 2,
            edge_count: 1,
            annotation_count: 0,
            created_at: '2026-12-22T09:00:00Z',
            updated_at: '2026-12-22T09:00:00Z',
          },
        ]);
      }
      if (url.endsWith('/diagrams/diag-p4')) return jsonResponse(diagram);
      return jsonResponse({});
    });

    renderWithQuery(<TopologyWorkspace />);
    await screen.findByText('Phase 4 Topology');

    // Toggle Testing View on
    const toggleBtn = screen.getByRole('button', { name: /Toggle Testing View/i });
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByTestId('testing-view-legend')).toBeInTheDocument();

    // Select linked edge to inspect derived per-port statuses and actions
    act(() => {
      useTopologyStore.getState().setSelection([], ['e1']);
    });

    expect(await screen.findByTestId('edge-panel-testing-status')).toHaveTextContent(
      'Partially Verified',
    );
    expect(screen.getByRole('button', { name: /Local Test/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Record PAM/i })).toBeInTheDocument();
  });
});
