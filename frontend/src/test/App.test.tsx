import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { ApiClientError, apiRequest } from '@/services/api/client';
import { usePreferencesStore, useTopologyStore } from '@/stores';

function renderWithQueryClient(ui: React.ReactElement) {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={testQueryClient}>{ui}</QueryClientProvider>,
  );
}

describe('Phase 0 Regression — App Shell & API Client', () => {
  beforeEach(() => {
    useTopologyStore.getState().clearDiagram();
    usePreferencesStore.getState().resetPreferences();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays Checking state while health request is in flight', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));

    renderWithQueryClient(<App />);

    expect(screen.getAllByText('InfraFlow').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('v0.1.0')).toBeInTheDocument();
    expect(screen.getByText('Checking')).toBeInTheDocument();
  });

  it('displays Connected state when backend health endpoint responds', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/health')) {
        return new Response(
          JSON.stringify({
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
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/dashboard/overview')) {
        return new Response(
          JSON.stringify({
            counts: {
              total_components: 0,
              active_components: 0,
              archived_components: 0,
              total_zones: 0,
              active_zones: 0,
              total_connections: 0,
              active_connections: 0,
              verified_connections: 0,
              partially_verified_connections: 0,
              failed_connections: 0,
              untested_connections: 0,
              error_or_unknown_connections: 0,
              indirect_only_connections: 0,
              total_diagrams: 0,
            },
            components_by_type: [],
            components_by_environment: [],
            components_by_zone: [],
            recent_activity: [],
            recent_diagrams: [],
            attention_items: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderWithQueryClient(<App />);

    await waitFor(() => {
      expect(screen.getByText('Connected')).toBeInTheDocument();
    });
    expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
  });

  it('displays Disconnected state and retains application version when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    renderWithQueryClient(<App />);

    await waitFor(() => {
      expect(screen.getByText('Disconnected')).toBeInTheDocument();
    });
    expect(screen.getByText('v0.1.0')).toBeInTheDocument();
  });

  it('parses standardized backend error envelopes into ApiClientError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed.',
            details: [{ field: 'port', message: 'Invalid port' }],
          },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(apiRequest('/invalid')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed.',
    } satisfies Partial<ApiClientError>);
  });
});
