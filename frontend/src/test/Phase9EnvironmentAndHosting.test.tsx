import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentEnvironmentAndHostingPanel } from '@/modules/hosting/components/ComponentEnvironmentAndHostingPanel';
import { DiagramListModal } from '@/modules/topology/components/DiagramListModal';

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('Phase 9: Environment Isolation & Hosting Hierarchy UI', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('renders environment assignments, hosting breadcrumb, shared machine badge, and direct hosted children', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/components/comp-app-1/assignments')) {
        return new Response(
          JSON.stringify([
            {
              id: 'asgn-prod',
              component_id: 'comp-app-1',
              environment: 'production',
              custom_environment_label: null,
              zone_id: 'zone-1',
              zone_name: 'Prod App Tier',
              status: 'active',
              notes: null,
              ip_addresses: [
                {
                  id: 'ip-1',
                  component_id: 'comp-app-1',
                  assignment_id: 'asgn-prod',
                  address: '10.10.1.50',
                  ip_version: 4,
                  is_primary: true,
                  label: 'eth0',
                  subnet_cidr: '10.10.1.0/24',
                  notes: null,
                  created_at: '2026-12-23T00:00:00Z',
                  updated_at: '2026-12-23T00:00:00Z',
                },
              ],
              created_at: '2026-12-23T00:00:00Z',
              updated_at: '2026-12-23T00:00:00Z',
            },
            {
              id: 'asgn-stg',
              component_id: 'comp-app-1',
              environment: 'staging',
              custom_environment_label: null,
              zone_id: null,
              zone_name: null,
              status: 'archived',
              notes: null,
              ip_addresses: [],
              created_at: '2026-12-23T00:00:00Z',
              updated_at: '2026-12-23T00:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/hosting/components/comp-app-1/hierarchy')) {
        return new Response(
          JSON.stringify({
            component_id: 'comp-app-1',
            hosted_on: {
              relationship_id: 'rel-1',
              component_id: 'vm-app-01',
              name: 'vm-app-01',
              component_type: 'virtual_machine',
              relationship_type: 'virtual',
              is_primary: true,
              status: 'active',
              assigned_environments: ['production'],
            },
            ancestors: [
              {
                relationship_id: 'rel-1',
                component_id: 'vm-app-01',
                name: 'vm-app-01',
                component_type: 'virtual_machine',
                relationship_type: 'virtual',
                is_primary: true,
                status: 'active',
                assigned_environments: ['production'],
              },
              {
                relationship_id: 'rel-2',
                component_id: 'esxi-host-01',
                name: 'esxi-host-01',
                component_type: 'physical_machine',
                relationship_type: 'physical',
                is_primary: true,
                status: 'active',
                assigned_environments: ['production', 'staging'],
              },
            ],
            direct_hosted_components: [
              {
                relationship_id: 'rel-3',
                component_id: 'svc-worker-1',
                name: 'billing-worker',
                component_type: 'service',
                relationship_type: 'logical',
                is_primary: true,
                status: 'active',
                assigned_environments: ['production'],
              },
            ],
            shared_infrastructure: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const onNavigate = vi.fn();
    renderWithQuery(
      <ComponentEnvironmentAndHostingPanel
        componentId="comp-app-1"
        componentStatus="active"
        onNavigateComponent={onNavigate}
      />,
    );

    expect(await screen.findByText('Environment Assignments (2)')).toBeInTheDocument();
    expect(screen.getByText('Production')).toBeInTheDocument();
    expect(screen.getByText(/Prod App Tier/)).toBeInTheDocument();
    expect(screen.getByText('Staging')).toBeInTheDocument();

    // Hosting hierarchy breadcrumb & shared badge
    expect(await screen.findByText('esxi-host-01')).toBeInTheDocument();
    expect(screen.getByText('vm-app-01')).toBeInTheDocument();
    expect(screen.getByText('Shared Machine')).toBeInTheDocument();
    expect(screen.getByText('billing-worker')).toBeInTheDocument();

    fireEvent.click(screen.getByText('esxi-host-01'));
    expect(onNavigate).toHaveBeenCalledWith('esxi-host-01');
  });

  it('submits a new environment assignment and host machine relationship', async () => {
    const postCalls: { url: string; body: unknown }[] = [];

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'POST') {
        postCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response(JSON.stringify({ id: 'created-1' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/components/comp-2/assignments')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/hosting/components/comp-2/hierarchy')) {
        return new Response(
          JSON.stringify({
            component_id: 'comp-2',
            hosted_on: null,
            ancestors: [],
            direct_hosted_components: [],
            shared_infrastructure: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/zones')) {
        return new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 100 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/components?')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'host-pm-1',
                name: 'baremetal-01',
                component_type: 'physical_machine',
                custom_type_label: null,
                hostname: 'baremetal-01.local',
                environment: 'production',
                custom_environment_label: null,
                assigned_environments: ['production'],
                status: 'active',
                primary_ip: '10.0.0.10',
                ip_count: 1,
                zone_id: null,
                zone_name: null,
                diagram_count: 0,
                hosted_on_name: null,
                shared_infrastructure: false,
                owner: 'Infra',
                created_at: '2026-12-23T00:00:00Z',
                updated_at: '2026-12-23T00:00:00Z',
                archived_at: null,
              },
            ],
            total: 1,
            page: 1,
            page_size: 100,
            total_pages: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    renderWithQuery(
      <ComponentEnvironmentAndHostingPanel componentId="comp-2" componentStatus="active" />,
    );

    // Assign new environment
    fireEvent.click(await screen.findByRole('button', { name: /Assign Environment/i }));
    fireEvent.change(screen.getByLabelText('Environment'), { target: { value: 'preproduction' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Assignment/i }));

    await waitFor(() => {
      expect(postCalls.some((c) => c.url.includes('/components/comp-2/assignments'))).toBe(true);
    });
    expect(postCalls[0].body).toEqual({ environment: 'preproduction', zone_id: null });

    // Set host machine
    fireEvent.click(screen.getByRole('button', { name: /Set Host Machine/i }));
    await screen.findByText(/baremetal-01/i);
    fireEvent.change(screen.getByLabelText('Host Component'), { target: { value: 'host-pm-1' } });
    fireEvent.change(screen.getByLabelText('Hosting Type'), { target: { value: 'physical' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Host/i }));

    await waitFor(() => {
      expect(postCalls.some((c) => c.url.includes('/hosting/relationships'))).toBe(true);
    });
    const hostCall = postCalls.find((c) => c.url.includes('/hosting/relationships'));
    expect(hostCall?.body).toEqual({
      host_component_id: 'host-pm-1',
      hosted_component_id: 'comp-2',
      relationship_type: 'physical',
    });
  });

  it('requires environment selection when creating a new diagram in DiagramListModal', async () => {
    const onCreateDiagram = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <DiagramListModal
        isOpen={true}
        diagrams={[
          {
            id: 'd-1',
            name: 'Legacy Mixed Topology',
            description: null,
            environment: 'production',
            environment_review_required: true,
            node_count: 4,
            edge_count: 3,
            annotation_count: 0,
            created_at: '2026-12-23T00:00:00Z',
            updated_at: '2026-12-23T00:00:00Z',
          },
        ]}
        activeDiagramId="d-1"
        isDirty={false}
        isBusy={false}
        onClose={onClose}
        onSelectDiagram={vi.fn()}
        onCreateDiagram={onCreateDiagram}
        onRenameDiagram={vi.fn()}
        onDeleteDiagram={vi.fn()}
      />,
    );

    expect(screen.getByText(/Production • 4 nodes • 3 edges • Review needed/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('New diagram name'), {
      target: { value: 'Staging Microservices' },
    });
    fireEvent.change(screen.getByLabelText('New diagram environment'), {
      target: { value: 'staging' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Diagram/i }));

    await waitFor(() => {
      expect(onCreateDiagram).toHaveBeenCalledWith('Staging Microservices', null, 'staging');
    });
  });
});
