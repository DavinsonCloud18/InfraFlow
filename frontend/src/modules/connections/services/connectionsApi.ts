import { apiRequest } from '@/services/api/client';
import type { ComponentStatusFilter, EnvironmentType } from '@/modules/inventory/types';
import {
  connectionDetailDtoSchema,
  paginatedConnectionsDtoSchema,
} from '@/modules/connections/schemas/connection';
import type {
  ConnectionDetailDto,
  ConnectionProtocol,
  ConnectionSortBy,
  PaginatedConnectionsDto,
  SortOrder,
} from '@/modules/connections/types';

export interface ListConnectionsParams {
  search?: string;
  environment?: EnvironmentType | '';
  source_component_id?: string;
  destination_component_id?: string;
  protocol?: ConnectionProtocol | '';
  port?: number | null;
  status?: ComponentStatusFilter;
  sort_by?: ConnectionSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface SaveConnectionPayload {
  name?: string | null;
  source_component_id: string;
  destination_component_id: string;
  purpose?: string | null;
  description?: string | null;
  ports: {
    protocol: ConnectionProtocol;
    port: number | null;
    description?: string | null;
  }[];
}

export async function listConnections(
  params: ListConnectionsParams = {},
): Promise<PaginatedConnectionsDto> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.environment) qs.set('environment', params.environment);
  if (params.source_component_id) qs.set('source_component_id', params.source_component_id);
  if (params.destination_component_id) {
    qs.set('destination_component_id', params.destination_component_id);
  }
  if (params.protocol) qs.set('protocol', params.protocol);
  if (params.port != null) qs.set('port', String(params.port));
  if (params.status) qs.set('status', params.status);
  if (params.sort_by) qs.set('sort_by', params.sort_by);
  if (params.sort_order) qs.set('sort_order', params.sort_order);
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));

  const query = qs.toString();
  const data = await apiRequest<unknown>(`/connections${query ? `?${query}` : ''}`);
  return paginatedConnectionsDtoSchema.parse(data);
}

export async function createConnection(
  payload: SaveConnectionPayload,
): Promise<ConnectionDetailDto> {
  const data = await apiRequest<unknown>('/connections', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return connectionDetailDtoSchema.parse(data);
}

export async function getConnection(connectionId: string): Promise<ConnectionDetailDto> {
  const data = await apiRequest<unknown>(`/connections/${encodeURIComponent(connectionId)}`);
  return connectionDetailDtoSchema.parse(data);
}

export async function updateConnection(
  connectionId: string,
  payload: SaveConnectionPayload,
): Promise<ConnectionDetailDto> {
  const data = await apiRequest<unknown>(`/connections/${encodeURIComponent(connectionId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return connectionDetailDtoSchema.parse(data);
}

export async function archiveConnection(connectionId: string): Promise<ConnectionDetailDto> {
  const data = await apiRequest<unknown>(
    `/connections/${encodeURIComponent(connectionId)}/archive`,
    { method: 'POST' },
  );
  return connectionDetailDtoSchema.parse(data);
}

export async function restoreConnection(connectionId: string): Promise<ConnectionDetailDto> {
  const data = await apiRequest<unknown>(
    `/connections/${encodeURIComponent(connectionId)}/restore`,
    { method: 'POST' },
  );
  return connectionDetailDtoSchema.parse(data);
}

export async function deleteArchivedConnection(connectionId: string): Promise<void> {
  await apiRequest<void>(`/connections/${encodeURIComponent(connectionId)}`, {
    method: 'DELETE',
  });
}
