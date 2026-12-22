import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiscoveryPage } from '@/modules/discovery/pages/DiscoveryPage';
import { useToastStore } from '@/stores';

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

const mockOverview = {
  total_sessions: 1,
  running_sessions: 0,
  completed_sessions: 1,
  total_discovered_hosts: 2,
  awaiting_review_hosts: 2,
  imported_hosts: 0,
  limits: {
    max_targets_per_session: 64,
    max_ports_per_target: 15,
    max_concurrency: 5,
    per_operation_timeout_seconds: 1.5,
    max_session_duration_seconds: 120,
    max_active_sessions: 2,
    allow_public_ips: false,
    execution_origin: 'InfraFlow Host',
  },
};

const mockSession = {
  id: 'sess-1',
  name: 'Loopback Verification',
  description: 'Check local services',
  target_scope: '127.0.0.1, 127.0.0.2',
  target_count: 2,
  discovery_methods: ['icmp', 'tcp'],
  selected_ports: [80, 5432],
  execution_origin: 'InfraFlow Host',
  authorization_confirmed: true,
  authorization_confirmed_at: '2026-12-22T12:00:00Z',
  status: 'completed',
  completed_targets: 2,
  error_count: 0,
  discovered_host_count: 2,
  awaiting_review_count: 2,
  imported_count: 0,
  started_at: '2026-12-22T12:00:01Z',
  completed_at: '2026-12-22T12:00:03Z',
  created_at: '2026-12-22T12:00:00Z',
  updated_at: '2026-12-22T12:00:03Z',
};

const mockHosts = [
  {
    id: 'host-1',
    session_id: 'sess-1',
    ip_address: '127.0.0.1',
    address_type: 'ipv4',
    hostname: null,
    host_availability: 'responsive',
    inventory_match_id: 'comp-db-1',
    match_status: 'exact_ip_match',
    matched_components: [
      {
        id: 'comp-db-1',
        name: 'DB-PRIMARY-01',
        component_type: 'database_server',
        environment: 'production',
        status: 'active',
      },
    ],
    import_status: 'not_imported',
    discovered_at: '2026-12-22T12:00:02Z',
    port_results: [
      {
        id: 'pr-1',
        discovery_host_id: 'host-1',
        port: 5432,
        protocol: 'tcp',
        result: 'open',
        response_time_ms: 1.4,
        error_code: null,
        tested_at: '2026-12-22T12:00:02Z',
      },
      {
        id: 'pr-2',
        discovery_host_id: 'host-1',
        port: 80,
        protocol: 'tcp',
        result: 'closed',
        response_time_ms: 0.8,
        error_code: 'CONNECTION_REFUSED',
        tested_at: '2026-12-22T12:00:02Z',
      },
    ],
    import_records: [],
  },
  {
    id: 'host-2',
    session_id: 'sess-1',
    ip_address: '127.0.0.2',
    address_type: 'ipv4',
    hostname: null,
    host_availability: 'responsive',
    inventory_match_id: null,
    match_status: 'no_match',
    matched_components: [],
    import_status: 'not_imported',
    discovered_at: '2026-12-22T12:00:02Z',
    port_results: [],
    import_records: [],
  },
];

describe('Phase 5 Infrastructure Discovery UI', () => {
  beforeEach(() => {
    useToastStore.getState().clearToasts();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders discovery summary, session history, hosts table, port inspector, and exclude action', async () => {
    const excludeSpy = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.includes('/discovery/overview')) return jsonResponse(mockOverview);
      if (url.includes('/discovery/sessions/sess-1/hosts')) {
        return jsonResponse({
          items: mockHosts,
          total: 2,
          page: 1,
          page_size: 100,
          total_pages: 1,
        });
      }
      if (url.includes('/discovery/sessions/sess-1')) return jsonResponse(mockSession);
      if (url.includes('/discovery/sessions')) {
        return jsonResponse({
          items: [mockSession],
          total: 1,
          page: 1,
          page_size: 50,
          total_pages: 1,
        });
      }
      if (url.includes('/discovery/hosts/host-2/exclude') && method === 'POST') {
        excludeSpy();
        return jsonResponse({ ...mockHosts[1], import_status: 'excluded' });
      }
      return jsonResponse({});
    });

    renderWithQuery(<DiscoveryPage />);

    // Wait for session and hosts to render
    expect(await screen.findByText('Infrastructure Discovery')).toBeInTheDocument();
    expect(await screen.findByText('127.0.0.1')).toBeInTheDocument();
    expect(screen.getByText('DB-PRIMARY-01')).toBeInTheDocument();
    expect(screen.getAllByText('Exact IP Match').length).toBeGreaterThanOrEqual(2);

    // Inspect port observations for host-1
    const inspectButtons = screen.getAllByRole('button', { name: /Inspect/i });
    fireEvent.click(inspectButtons[0]);
    expect(await screen.findByTestId('discovery-host-detail')).toBeInTheDocument();
    expect(screen.getByText('TCP : 5432')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();

    // Exclude host-2
    fireEvent.click(screen.getByRole('button', { name: 'Exclude 127.0.0.2' }));
    await waitFor(() => expect(excludeSpy).toHaveBeenCalledTimes(1));
  });

  it('enforces 3-step wizard and explicit authorization checkbox before starting discovery', async () => {
    const startSpy = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.includes('/discovery/overview')) {
        return jsonResponse({ ...mockOverview, total_sessions: 0, total_discovered_hosts: 0 });
      }
      if (url.includes('/discovery/sessions') && method === 'GET') {
        return jsonResponse({ items: [], total: 0, page: 1, page_size: 50, total_pages: 1 });
      }
      if (url.endsWith('/discovery/sessions') && method === 'POST') {
        return jsonResponse({ ...mockSession, id: 'sess-new', status: 'draft' }, 201);
      }
      if (url.includes('/discovery/sessions/sess-new/validate') && method === 'POST') {
        return jsonResponse({
          valid: true,
          target_count: 1,
          resolved_targets_preview: ['127.0.0.1'],
          discovery_methods: ['icmp', 'tcp'],
          selected_ports: [80, 443, 5432],
          estimated_max_operations: 4,
          execution_origin: 'InfraFlow Host',
          warnings: [],
        });
      }
      if (url.includes('/discovery/sessions/sess-new/start') && method === 'POST') {
        startSpy(JSON.parse(String(init?.body ?? '{}')));
        return jsonResponse({ ...mockSession, id: 'sess-new', status: 'running' });
      }
      return jsonResponse({});
    });

    renderWithQuery(<DiscoveryPage />);
    expect(
      await screen.findByText('No discovery sessions have been executed.'),
    ).toBeInTheDocument();

    // Open New Discovery Session modal
    fireEvent.click(screen.getByRole('button', { name: /New Discovery Session/i }));
    const dialog = await screen.findByRole('dialog', { name: 'New discovery session' });
    expect(dialog).toBeInTheDocument();

    // Step 1: Enter name & scope
    fireEvent.change(within(dialog).getByLabelText(/Session Name/i), {
      target: { value: 'Authorized Loopback Check' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Next: Methods & Ports/i }));

    // Step 2: Validate Scope & Review
    fireEvent.click(
      await within(dialog).findByRole('button', { name: /Validate Scope & Review/i }),
    );

    // Step 3: Start button MUST be disabled until authorization checkbox is checked
    const startBtn = await within(dialog).findByRole('button', { name: /Start Discovery/i });
    expect(startBtn).toBeDisabled();

    fireEvent.click(
      within(dialog).getByLabelText(/I confirm that I am authorized to perform discovery/i),
    );
    expect(startBtn).not.toBeDisabled();

    fireEvent.click(startBtn);
    await waitFor(() =>
      expect(startSpy).toHaveBeenCalledWith({ authorization_confirmed: true }),
    );
  });
});
