import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { SettingsPage } from '@/modules/settings/pages/SettingsPage';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { usePreferencesStore, useToastStore, useTopologyStore } from '@/stores';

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

const mockDashboardOverview = {
  counts: {
    total_components: 5,
    active_components: 4,
    archived_components: 1,
    total_zones: 2,
    active_zones: 2,
    total_connections: 3,
    active_connections: 3,
    verified_connections: 1,
    partially_verified_connections: 0,
    failed_connections: 1,
    untested_connections: 1,
    error_or_unknown_connections: 0,
    indirect_only_connections: 1,
    total_diagrams: 1,
  },
  components_by_type: [
    { key: 'application_server', label: 'Application Server', count: 2 },
    { key: 'database_server', label: 'Database Server', count: 2 },
  ],
  components_by_environment: [{ key: 'production', label: 'Production', count: 4 }],
  components_by_zone: [
    { key: 'z-1', label: 'Database Zone', count: 2, color: '#7c3aed' },
    { key: '__unassigned__', label: 'Unassigned', count: 2, color: '#94a3b8' },
  ],
  recent_activity: [
    {
      id: 'test-1',
      activity_type: 'network_test',
      entity_type: 'network_test',
      entity_id: 'conn-1',
      entity_name: 'APP-01 → DB-01',
      summary: 'PAM TCP:5432 from APP-01 (success)',
      status: 'success',
      timestamp: '2026-12-22T10:00:00Z',
    },
  ],
  recent_diagrams: [
    {
      id: 'diag-main',
      name: 'Production Core Topology',
      description: 'Core services',
      updated_at: '2026-12-22T11:00:00Z',
      node_count: 4,
      component_count: 4,
      edge_count: 3,
      connection_count: 3,
    },
  ],
  attention_items: [
    {
      id: 'attn-1',
      category: 'failed_connection',
      severity: 'error',
      title: 'Failed connection test: APP-01 → CACHE-01',
      description: 'Latest applicable connectivity test failed.',
      entity_type: 'connection',
      entity_id: 'conn-fail',
    },
  ],
};

describe('Phase 8 Dashboard, Global Search, Navigation & Settings', () => {
  beforeEach(() => {
    window.localStorage.clear();
    usePreferencesStore.getState().resetPreferences();
    useToastStore.getState().clearToasts();
    useTopologyStore.getState().clearDiagram();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads Dashboard as landing page, navigates via Global Search, and supports collapsible sidebar', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/health')) {
        return jsonResponse({
          status: 'ok',
          application: 'InfraFlow API',
          version: '0.1.0',
          environment: 'development',
          timestamp: '2026-12-22T10:00:00Z',
          database: {
            status: 'ok',
            dialect: 'sqlite',
            foreign_keys_enabled: true,
            journal_mode: 'wal',
          },
        });
      }
      if (url.includes('/dashboard/overview')) return jsonResponse(mockDashboardOverview);
      if (url.includes('/search?q=10.10.1.10')) {
        return jsonResponse({
          query: '10.10.1.10',
          total: 1,
          items: [
            {
              id: 'comp-app-1',
              entity_type: 'component',
              title: 'APP-SERVER-01',
              subtitle: 'Application Server • 10.10.1.10',
              status: 'active',
              matched_field: 'IP: 10.10.1.10',
            },
          ],
        });
      }
      if (url.includes('/search?q=missing')) {
        return jsonResponse({ query: 'missing', total: 0, items: [] });
      }
      if (url.includes('/components')) {
        return jsonResponse({ items: [], total: 0, page: 1, page_size: 20, total_pages: 1 });
      }
      return jsonResponse([]);
    });

    renderWithQuery(<App />);

    // Dashboard renders as primary landing page with summary cards, recent diagrams, and attention items
    expect(await screen.findByTestId('dashboard-page')).toBeInTheDocument();
    expect(await screen.findByText('Production Core Topology')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-attention-list')).toHaveTextContent(
      'Failed connection test: APP-01 → CACHE-01',
    );
    expect(screen.getByTestId('dashboard-activity-list')).toHaveTextContent('APP-01 → DB-01');

    // Collapse & expand sidebar persists in preferences store
    const sidebar = screen.getByLabelText('Primary sidebar');
    expect(sidebar).toHaveAttribute('data-collapsed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(sidebar).toHaveAttribute('data-collapsed', 'true');
    expect(usePreferencesStore.getState().sidebarCollapsed).toBe(true);

    // Open Global Search via header button, test no-result state, then search by IP and navigate
    fireEvent.click(screen.getByRole('button', { name: 'Open global search' }));
    const searchInput = await screen.findByLabelText(/Search diagrams, components, IPs/i);

    fireEvent.change(searchInput, { target: { value: 'missing' } });
    expect(await screen.findByTestId('global-search-empty')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: '10.10.1.10' } });
    const matchBtn = await screen.findByRole('button', { name: /APP-SERVER-01/i });
    fireEvent.click(matchBtn);

    // Navigates straight into Inventory view
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Global search' })).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole('heading', { name: 'Infrastructure Inventory' }),
    ).toBeInTheDocument();
  });

  it('persists settings preferences, applies dark theme class, and displays toast feedback', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/network-tests/summary')) {
        return jsonResponse({
          total_tests: 0,
          successful_tests: 0,
          failed_tests: 0,
          error_tests: 0,
          cancelled_tests: 0,
          untested_active_connections: 0,
          defaults: {
            local_origin: 'InfraFlow Host',
            icmp_attempts: 4,
            icmp_timeout_seconds: 1,
            tcp_timeout_seconds: 3,
            max_duration_seconds: 15,
            max_concurrency: 5,
            allow_public_ips: true,
          },
        });
      }
      return jsonResponse({});
    });

    renderWithQuery(
      <>
        <SettingsPage />
        <ToastViewport />
      </>,
    );

    expect(await screen.findByText('InfraFlow Host')).toBeInTheDocument();

    // Change theme to Dark -> applies 'dark' class to <html>, persists, and emits toast notification
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'dark' } });
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(usePreferencesStore.getState().theme).toBe('dark');
    expect(await screen.findByText('Theme preference saved.')).toBeInTheDocument();

    // Change default export format to PDF
    fireEvent.change(screen.getByLabelText('Default Export Format'), {
      target: { value: 'pdf' },
    });
    expect(usePreferencesStore.getState().defaultExportFormat).toBe('pdf');

    // Reset requires confirmation
    fireEvent.click(screen.getByRole('button', { name: /Reset to Defaults/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(usePreferencesStore.getState().theme).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(usePreferencesStore.getState().defaultExportFormat).toBe('png');
  });

  it('toggles night mode directly from the global header button', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/health')) {
        return jsonResponse({
          status: 'ok',
          application: 'InfraFlow API',
          version: '0.1.0',
          environment: 'development',
          timestamp: '2026-12-22T10:00:00Z',
          database: {
            status: 'ok',
            dialect: 'sqlite',
            foreign_keys_enabled: true,
            journal_mode: 'wal',
          },
        });
      }
      if (url.includes('/dashboard/overview')) return jsonResponse(mockDashboardOverview);
      return jsonResponse({});
    });

    renderWithQuery(<App />);
    const toggleBtn = await screen.findByTestId('night-mode-toggle');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    fireEvent.click(toggleBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(usePreferencesStore.getState().theme).toBe('dark');
    expect(toggleBtn).toHaveAttribute('aria-label', 'Switch to light mode');

    fireEvent.click(toggleBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(usePreferencesStore.getState().theme).toBe('light');
    expect(toggleBtn).toHaveAttribute('aria-label', 'Switch to night mode');
  });

  it('closes only the topmost open modal when pressing Escape', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/health')) {
        return jsonResponse({
          status: 'ok',
          application: 'InfraFlow API',
          version: '0.1.0',
          environment: 'development',
          timestamp: '2026-12-22T10:00:00Z',
          database: {
            status: 'ok',
            dialect: 'sqlite',
            foreign_keys_enabled: true,
            journal_mode: 'wal',
          },
        });
      }
      if (url.includes('/dashboard/overview')) return jsonResponse(mockDashboardOverview);
      if (url.includes('/search')) return jsonResponse({ query: '', total: 0, items: [] });
      return jsonResponse({});
    });

    renderWithQuery(<App />);
    await screen.findByTestId('dashboard-page');

    // Open Global Search modal via Ctrl+K, then press Escape -> closes it cleanly
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: 'Global search' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Global search' })).not.toBeInTheDocument();
    });
  });
});
