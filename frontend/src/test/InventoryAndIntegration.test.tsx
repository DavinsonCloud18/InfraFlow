import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryPage } from '@/modules/inventory/pages/InventoryPage';
import type { ComponentDetailDto, ComponentSummaryDto } from '@/modules/inventory/types';
import { TopologyWorkspace } from '@/modules/topology/components/TopologyWorkspace';
import type { DiagramDetailDto } from '@/schemas/diagram';
import { useTopologyStore } from '@/stores';

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

const ACTIVE_COMPONENT: ComponentDetailDto = {
  id: 'comp_app_1',
  name: 'APP-SERVER-01',
  component_type: 'application_server',
  custom_type_label: null,
  hostname: 'app01.prod.local',
  description: 'Core API server',
  purpose: 'Application runtime',
  environment: 'production',
  custom_environment_label: null,
  zone_id: null,
  zone_name: null,
  operating_system: 'Ubuntu 24.04 LTS',
  cpu_cores: 8,
  memory_gb: 32,
  storage_gb: 500,
  additional_specs: null,
  owner: 'Platform Team',
  status: 'active',
  ip_addresses: [
    {
      id: 'ip_1',
      component_id: 'comp_app_1',
      address: '10.10.1.10',
      address_type: 'ipv4',
      label: 'eth0',
      is_primary: true,
      created_at: '2026-12-22T10:00:00Z',
      updated_at: '2026-12-22T10:00:00Z',
    },
    {
      id: 'ip_2',
      component_id: 'comp_app_1',
      address: '10.10.1.11',
      address_type: 'ipv4',
      label: 'mgmt',
      is_primary: false,
      created_at: '2026-12-22T10:00:00Z',
      updated_at: '2026-12-22T10:00:00Z',
    },
  ],
  diagrams: [{ diagram_id: 'diag_1', diagram_name: 'Core Topology', node_id: 'node_linked_1' }],
  created_at: '2026-12-22T10:00:00Z',
  updated_at: '2026-12-22T10:00:00Z',
  archived_at: null,
};

const ACTIVE_SUMMARY: ComponentSummaryDto = {
  id: ACTIVE_COMPONENT.id,
  name: ACTIVE_COMPONENT.name,
  component_type: ACTIVE_COMPONENT.component_type,
  custom_type_label: null,
  hostname: ACTIVE_COMPONENT.hostname,
  environment: ACTIVE_COMPONENT.environment,
  custom_environment_label: null,
  zone_id: null,
  zone_name: null,
  owner: ACTIVE_COMPONENT.owner,
  status: 'active',
  primary_ip: '10.10.1.10',
  ip_count: 2,
  diagram_count: 1,
  created_at: ACTIVE_COMPONENT.created_at,
  updated_at: ACTIVE_COMPONENT.updated_at,
  archived_at: null,
};

describe('Phase 2 Infrastructure Inventory & Topology Integration', () => {
  beforeEach(() => {
    useTopologyStore.getState().clearDiagram();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders inventory list, validates create form, opens detail drawer, and archives component', async () => {
    let archived = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.includes('/components/comp_app_1/archive') && method === 'POST') {
        archived = true;
        return new Response(
          JSON.stringify({
            ...ACTIVE_COMPONENT,
            status: 'archived',
            archived_at: '2026-12-22T12:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/components/comp_app_1') && method === 'GET') {
        return new Response(
          JSON.stringify({
            ...ACTIVE_COMPONENT,
            status: archived ? 'archived' : 'active',
            archived_at: archived ? '2026-12-22T12:00:00Z' : null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/components') && method === 'GET') {
        const items = archived
          ? []
          : [ACTIVE_SUMMARY];
        return new Response(
          JSON.stringify({ items, total: items.length, page: 1, page_size: 20, total_pages: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }), {
        status: 404,
      });
    });

    const user = userEvent.setup();
    const onOpenDiagram = vi.fn();
    renderWithQuery(<InventoryPage onOpenDiagram={onOpenDiagram} />);

    // Verify component summary row displays primary IP + additional IP indicator
    await waitFor(() => {
      expect(screen.getByText('APP-SERVER-01')).toBeInTheDocument();
    });
    expect(screen.getByText('10.10.1.10')).toBeInTheDocument();
    expect(screen.getByText('+1')).toBeInTheDocument();

    // Open Add Component form and verify validation blocks empty submission
    await user.click(screen.getByRole('button', { name: 'Add Component' }));
    await user.click(screen.getByRole('button', { name: 'Create Component' }));
    await waitFor(() => {
      expect(screen.getByText('Component name is required')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Close component form' }));

    // Open detail drawer and archive component
    await user.click(screen.getByText('APP-SERVER-01'));
    await waitFor(() => {
      expect(screen.getByText('Ubuntu 24.04 LTS')).toBeInTheDocument();
    });
    expect(screen.getByText('Core Topology')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Archive' }));
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Restore to Active' })).toBeInTheDocument();
    });
  });

  it('adds an existing inventory component to topology, shows live properties, and unlinks cleanly', async () => {
    const baseDiagram: DiagramDetailDto = {
      id: 'diag_1',
      name: 'Core Topology',
      description: null,
      viewport: { x: 0, y: 0, zoom: 1 },
      zones: [],
      nodes: [],
      edges: [],
      annotations: [],
      created_at: '2026-12-22T10:00:00Z',
      updated_at: '2026-12-22T10:00:00Z',
    };

    const linkedNodeDto = {
      id: 'node_linked_1',
      diagram_id: 'diag_1',
      component_id: 'comp_app_1',
      diagram_zone_id: null,
      label: 'APP-SERVER-01',
      custom_label: null,
      visual_type: 'generic_server' as const,
      position_x: 200,
      position_y: 160,
      width: 200,
      height: 84,
      style_data: {},
      component: {
        id: ACTIVE_COMPONENT.id,
        name: ACTIVE_COMPONENT.name,
        component_type: ACTIVE_COMPONENT.component_type,
        custom_type_label: null,
        hostname: ACTIVE_COMPONENT.hostname,
        environment: ACTIVE_COMPONENT.environment,
        custom_environment_label: null,
        zone_id: null,
        zone_name: null,
        operating_system: ACTIVE_COMPONENT.operating_system,
        owner: ACTIVE_COMPONENT.owner,
        status: 'active' as const,
        primary_ip: '10.10.1.10',
        ip_addresses: ACTIVE_COMPONENT.ip_addresses,
      },
      created_at: '2026-12-22T10:00:00Z',
      updated_at: '2026-12-22T10:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.endsWith('/diagrams') && method === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'diag_1',
              name: 'Core Topology',
              description: null,
              node_count: 0,
              edge_count: 0,
              annotation_count: 0,
              created_at: baseDiagram.created_at,
              updated_at: baseDiagram.updated_at,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.endsWith('/diagrams/diag_1') && method === 'GET') {
        return new Response(JSON.stringify(baseDiagram), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/components') && method === 'GET') {
        return new Response(
          JSON.stringify({
            items: [ACTIVE_SUMMARY],
            total: 1,
            page: 1,
            page_size: 50,
            total_pages: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.endsWith('/diagrams/diag_1/nodes') && method === 'POST') {
        return new Response(JSON.stringify(linkedNodeDto), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith('/diagrams/diag_1/nodes/node_linked_1/component') && method === 'PATCH') {
        return new Response(
          JSON.stringify({
            ...linkedNodeDto,
            component_id: null,
            component: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }), {
        status: 404,
      });
    });

    const user = userEvent.setup();
    renderWithQuery(<TopologyWorkspace />);

    await waitFor(() => {
      expect(screen.getByText('Core Topology')).toBeInTheDocument();
    });

    // Click Add Component in LeftToolbar and select APP-SERVER-01
    await user.click(screen.getByRole('button', { name: 'Add Component' }));
    await waitFor(() => {
      expect(screen.getByText('APP-SERVER-01')).toBeInTheDocument();
    });
    await user.click(screen.getByText('APP-SERVER-01'));

    // Linked component details appear in RightPropertiesPanel separated from Visual Properties
    await waitFor(() => {
      expect(screen.getByTestId('linked-component-section')).toBeInTheDocument();
    });
    expect(screen.getByText('app01.prod.local')).toBeInTheDocument();
    expect(screen.getByText('Platform Team')).toBeInTheDocument();
    expect(screen.getByLabelText('Diagram Label Override (optional)')).toBeInTheDocument();

    // Unlink component -> node stays on canvas as generic visual node
    await user.click(screen.getByRole('button', { name: 'Unlink' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Link Infrastructure Component' })).toBeInTheDocument();
    });
    expect(useTopologyStore.getState().nodes).toHaveLength(1);
    expect(useTopologyStore.getState().nodes[0].componentId).toBeNull();
  });

  it('supports PreProduction environment and Smart Add batch creation in InventoryPage', async () => {
    const smartAddSpy = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.includes('/zones')) {
        return new Response(
          JSON.stringify({ items: [], total: 0, page: 1, page_size: 100, total_pages: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/components/smart-add') && method === 'POST') {
        smartAddSpy(JSON.parse(String(init?.body ?? '{}')));
        return new Response(JSON.stringify({ created_count: 3, items: [] }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/components') && method === 'GET') {
        return new Response(
          JSON.stringify({ items: [], total: 0, page: 1, page_size: 20, total_pages: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderWithQuery(<InventoryPage onOpenDiagram={vi.fn()} />);

    // Verify PreProduction is available in environment filter
    expect(screen.getByRole('option', { name: 'PreProduction' })).toBeInTheDocument();

    // Open Smart Add modal, generate preview from default IP list, and submit
    await user.click(screen.getByRole('button', { name: /Smart Add/i }));
    expect(
      await screen.findByRole('dialog', { name: 'Smart Add similar components' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Generate Preview/i }));
    expect(screen.getByDisplayValue('APP-PREPROD-01')).toBeInTheDocument();
    expect(screen.getByDisplayValue('10.20.1.13')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Create 3 Components/i }));
    await waitFor(() => expect(smartAddSpy).toHaveBeenCalledTimes(1));
    expect(smartAddSpy.mock.calls[0][0].environment).toBe('preproduction');
    expect(smartAddSpy.mock.calls[0][0].items).toHaveLength(3);
  });
});
