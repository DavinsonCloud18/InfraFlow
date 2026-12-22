import { apiRequest } from '@/services/api/client';
import type { ComponentType, EnvironmentType } from '@/modules/inventory/types';
import type {
  DiscoveryHostDto,
  DiscoveryImportRecordDto,
  DiscoveryMethod,
  DiscoveryOverviewDto,
  DiscoveryScopeValidationDto,
  DiscoverySessionDto,
  PaginatedDiscoveryHostsDto,
  PaginatedDiscoverySessionsDto,
} from '@/modules/discovery/types';

export interface CreateDiscoverySessionPayload {
  name: string;
  description?: string | null;
  target_scope: string;
  discovery_methods: DiscoveryMethod[];
  selected_ports: number[];
}

export interface ImportDiscoveryHostPayload {
  action: 'create' | 'link';
  name?: string | null;
  component_type?: ComponentType;
  environment?: EnvironmentType;
  zone_id?: string | null;
  owner?: string | null;
  description?: string | null;
  existing_component_id?: string | null;
  add_ip_if_missing?: boolean;
}

export async function getDiscoveryOverview(): Promise<DiscoveryOverviewDto> {
  return apiRequest<DiscoveryOverviewDto>('/discovery/overview');
}

export async function listDiscoverySessions(params: {
  status?: string;
  page?: number;
  page_size?: number;
} = {}): Promise<PaginatedDiscoverySessionsDto> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));
  const suffix = qs.toString();
  return apiRequest<PaginatedDiscoverySessionsDto>(
    `/discovery/sessions${suffix ? `?${suffix}` : ''}`,
  );
}

export async function getDiscoverySession(sessionId: string): Promise<DiscoverySessionDto> {
  return apiRequest<DiscoverySessionDto>(
    `/discovery/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export async function createDiscoverySession(
  payload: CreateDiscoverySessionPayload,
): Promise<DiscoverySessionDto> {
  return apiRequest<DiscoverySessionDto>('/discovery/sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function validateDiscoverySession(
  sessionId: string,
): Promise<DiscoveryScopeValidationDto> {
  return apiRequest<DiscoveryScopeValidationDto>(
    `/discovery/sessions/${encodeURIComponent(sessionId)}/validate`,
    { method: 'POST' },
  );
}

export async function startDiscoverySession(
  sessionId: string,
  authorizationConfirmed: boolean,
): Promise<DiscoverySessionDto> {
  return apiRequest<DiscoverySessionDto>(
    `/discovery/sessions/${encodeURIComponent(sessionId)}/start`,
    {
      method: 'POST',
      body: JSON.stringify({ authorization_confirmed: authorizationConfirmed }),
    },
  );
}

export async function cancelDiscoverySession(sessionId: string): Promise<DiscoverySessionDto> {
  return apiRequest<DiscoverySessionDto>(
    `/discovery/sessions/${encodeURIComponent(sessionId)}/cancel`,
    { method: 'POST' },
  );
}

export async function listDiscoverySessionHosts(
  sessionId: string,
  params: {
    availability?: string;
    import_status?: string;
    match_status?: string;
    search?: string;
    sort_by?: string;
    sort_order?: 'asc' | 'desc';
    page?: number;
    page_size?: number;
  } = {},
): Promise<PaginatedDiscoveryHostsDto> {
  const qs = new URLSearchParams();
  if (params.availability) qs.set('availability', params.availability);
  if (params.import_status) qs.set('import_status', params.import_status);
  if (params.match_status) qs.set('match_status', params.match_status);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.sort_by) qs.set('sort_by', params.sort_by);
  if (params.sort_order) qs.set('sort_order', params.sort_order);
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));
  const suffix = qs.toString();
  return apiRequest<PaginatedDiscoveryHostsDto>(
    `/discovery/sessions/${encodeURIComponent(sessionId)}/hosts${suffix ? `?${suffix}` : ''}`,
  );
}

export async function importDiscoveryHost(
  hostId: string,
  payload: ImportDiscoveryHostPayload,
): Promise<DiscoveryImportRecordDto> {
  return apiRequest<DiscoveryImportRecordDto>(
    `/discovery/hosts/${encodeURIComponent(hostId)}/import`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function bulkImportDiscoveryHosts(
  items: (ImportDiscoveryHostPayload & { host_id: string })[],
): Promise<{ imported_count: number; records: DiscoveryImportRecordDto[] }> {
  return apiRequest('/discovery/hosts/bulk-import', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export async function excludeDiscoveryHost(hostId: string): Promise<DiscoveryHostDto> {
  return apiRequest<DiscoveryHostDto>(
    `/discovery/hosts/${encodeURIComponent(hostId)}/exclude`,
    { method: 'POST' },
  );
}
