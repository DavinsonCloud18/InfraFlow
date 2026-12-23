import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFormModal } from '@/modules/inventory/components/ComponentFormModal';
import type { ComponentDetailDto } from '@/modules/inventory/types';

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return {
    queryClient,
    ...render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>),
  };
}

const sampleComponent: ComponentDetailDto = {
  id: 'comp-1',
  name: 'APP-01',
  component_type: 'application_server',
  custom_type_label: null,
  hostname: 'app-01.prod.internal',
  description: 'Primary API server',
  purpose: 'REST API',
  environment: 'production',
  custom_environment_label: null,
  zone_id: null,
  zone_name: null,
  operating_system: 'Ubuntu 24.04 LTS',
  cpu_cores: 8,
  memory_gb: 32,
  storage_gb: 500,
  additional_specs: 'NVMe RAID1',
  owner: 'Platform Team',
  status: 'active',
  ip_addresses: [
    {
      id: 'ip-101',
      component_id: 'comp-1',
      address: '10.10.1.15',
      address_type: 'ipv4',
      is_primary: true,
      label: 'eth0',
      created_at: '2026-12-23T00:00:00Z',
      updated_at: '2026-12-23T00:00:00Z',
    },
  ],
  diagrams: [],
  created_at: '2026-12-23T00:00:00Z',
  updated_at: '2026-12-23T00:00:00Z',
  archived_at: null,
};

describe('ComponentFormModal: Duplicate, Edit IP, and Empty IP Reset', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 100 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('does not accumulate stale empty IP rows when closing and reopening Duplicate modal', async () => {
    const onClose = vi.fn();
    const noIpTemplate: ComponentDetailDto = { ...sampleComponent, ip_addresses: [] };

    const { rerender, queryClient } = renderWithQuery(
      <ComponentFormModal
        isOpen={true}
        mode="create"
        initialData={noIpTemplate}
        title="Duplicate Infrastructure Component"
        onClose={onClose}
        onSubmitCreate={vi.fn()}
      />,
    );

    // 1. Click Add IP Address and leave it empty
    fireEvent.click(screen.getByRole('button', { name: /Add IP Address/i }));
    expect(screen.getAllByPlaceholderText(/IPv4 or IPv6/i)).toHaveLength(1);

    // 2. Close modal
    rerender(
      <QueryClientProvider client={queryClient}>
        <ComponentFormModal
          isOpen={false}
          mode="create"
          initialData={null}
          title="Duplicate Infrastructure Component"
          onClose={onClose}
          onSubmitCreate={vi.fn()}
        />
      </QueryClientProvider>,
    );

    // 3. Reopen Duplicate modal and click Add IP Address again -> should have ONLY 1 empty row, not 2
    rerender(
      <QueryClientProvider client={queryClient}>
        <ComponentFormModal
          isOpen={true}
          mode="create"
          initialData={{ ...noIpTemplate }}
          title="Duplicate Infrastructure Component"
          onClose={onClose}
          onSubmitCreate={vi.fn()}
        />
      </QueryClientProvider>,
    );

    expect(screen.queryAllByPlaceholderText(/IPv4 or IPv6/i)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /Add IP Address/i }));
    expect(screen.getAllByPlaceholderText(/IPv4 or IPv6/i)).toHaveLength(1);
  });

  it('allows editing existing IP addresses and adding new IPs in Edit mode', async () => {
    const onSubmitEdit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    renderWithQuery(
      <ComponentFormModal
        isOpen={true}
        mode="edit"
        initialData={sampleComponent}
        onClose={onClose}
        onSubmitEdit={onSubmitEdit}
      />,
    );

    // Existing IP is populated in edit mode
    const ipInput = screen.getByLabelText('IP address 1') as HTMLInputElement;
    expect(ipInput.value).toBe('10.10.1.15');

    // Edit existing IP address and add a second IP
    fireEvent.change(ipInput, { target: { value: '10.10.1.99' } });
    fireEvent.click(screen.getByRole('button', { name: /Add IP Address/i }));
    fireEvent.change(screen.getByLabelText('IP address 2'), {
      target: { value: '10.10.2.99' },
    });
    fireEvent.change(screen.getByLabelText('IP label 2'), {
      target: { value: 'mgmt' },
    });

    // Submit and confirm edit save
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    const confirmBtn = await screen.findByRole('button', { name: /Confirm Save/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(onSubmitEdit).toHaveBeenCalledTimes(1);
    });

    const [_payload, ipAddresses] = onSubmitEdit.mock.calls[0];
    expect(ipAddresses).toEqual([
      { ip_id: 'ip-101', address: '10.10.1.99', label: 'eth0', is_primary: true },
      { ip_id: undefined, address: '10.10.2.99', label: 'mgmt', is_primary: false },
    ]);
  });

  it('shows a soft warning when an IP is already used in the same environment but still allows saving', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/components/check-ip-conflicts')) {
        return new Response(
          JSON.stringify({
            conflicts: [
              {
                address: '10.10.1.15',
                component_id: 'comp-1',
                component_name: 'APP-01',
                component_type: 'application_server',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 100 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const onSubmitCreate = vi.fn().mockResolvedValue(undefined);
    renderWithQuery(
      <ComponentFormModal
        isOpen={true}
        mode="create"
        initialData={{ ...sampleComponent, name: 'APP-02' }}
        title="Duplicate Infrastructure Component"
        submitLabel="Create Duplicate"
        onClose={vi.fn()}
        onSubmitCreate={onSubmitCreate}
      />,
    );

    const warning = await screen.findByTestId('ip-conflict-warning-0');
    expect(warning).toHaveTextContent(/Already used by APP-01 in Production/i);

    // Still allows saving (soft warning, not hard block)
    fireEvent.click(screen.getByRole('button', { name: /Create Duplicate/i }));
    await waitFor(() => {
      expect(onSubmitCreate).toHaveBeenCalledTimes(1);
    });
  });

  it('requires discard confirmation when closing Edit modal with unsaved changes', async () => {
    const onClose = vi.fn();

    renderWithQuery(
      <ComponentFormModal
        isOpen={true}
        mode="edit"
        initialData={sampleComponent}
        onClose={onClose}
        onSubmitEdit={vi.fn()}
      />,
    );

    // Edit component name -> clicking Cancel prompts for discard confirmation
    const nameInput = screen.getByLabelText(/Component Name/i);
    fireEvent.change(nameInput, { target: { value: 'APP-01-RENAMED' } });
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));

    expect(await screen.findByText(/You have unsaved changes\. Discard them\?/i)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Keep Editing dismisses the prompt
    fireEvent.click(screen.getByRole('button', { name: /Keep Editing/i }));
    expect(screen.queryByText(/You have unsaved changes\. Discard them\?/i)).not.toBeInTheDocument();

    // Clicking Close (X) prompts again, and Discard Changes closes the modal
    fireEvent.click(screen.getByRole('button', { name: /Close component form/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Discard Changes/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
