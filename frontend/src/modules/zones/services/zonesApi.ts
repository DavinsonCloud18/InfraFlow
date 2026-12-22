import { apiRequest } from '@/services/api/client';
import type { ComponentStatusFilter, EnvironmentType } from '@/modules/inventory/types';
import {
  paginatedZonesDtoSchema,
  zoneDetailDtoSchema,
} from '@/modules/zones/schemas/zone';
import type {
  PaginatedZonesDto,
  SortOrder,
  ZoneDetailDto,
  ZoneSortBy,
  ZoneType,
} from '@/modules/zones/types';

export interface ListZonesParams {
  search?: string;
  zone_type?: ZoneType | '';
  environment?: EnvironmentType | '';
  status?: ComponentStatusFilter;
  sort_by?: ZoneSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface SaveZonePayload {
  name: string;
  zone_type: ZoneType;
  environment: EnvironmentType;
  description?: string | null;
  color?: string | null;
}

export async function listZones(params: ListZonesParams = {}): Promise<PaginatedZonesDto> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.zone_type) qs.set('zone_type', params.zone_type);
  if (params.environment) qs.set('environment', params.environment);
  if (params.status) qs.set('status', params.status);
  if (params.sort_by) qs.set('sort_by', params.sort_by);
  if (params.sort_order) qs.set('sort_order', params.sort_order);
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));

  const query = qs.toString();
  const data = await apiRequest<unknown>(`/zones${query ? `?${query}` : ''}`);
  return paginatedZonesDtoSchema.parse(data);
}

export async function createZone(payload: SaveZonePayload): Promise<ZoneDetailDto> {
  const data = await apiRequest<unknown>('/zones', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return zoneDetailDtoSchema.parse(data);
}

export async function getZone(zoneId: string): Promise<ZoneDetailDto> {
  const data = await apiRequest<unknown>(`/zones/${encodeURIComponent(zoneId)}`);
  return zoneDetailDtoSchema.parse(data);
}

export async function updateZone(zoneId: string, payload: SaveZonePayload): Promise<ZoneDetailDto> {
  const data = await apiRequest<unknown>(`/zones/${encodeURIComponent(zoneId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return zoneDetailDtoSchema.parse(data);
}

export async function archiveZone(zoneId: string): Promise<ZoneDetailDto> {
  const data = await apiRequest<unknown>(`/zones/${encodeURIComponent(zoneId)}/archive`, {
    method: 'POST',
  });
  return zoneDetailDtoSchema.parse(data);
}

export async function restoreZone(zoneId: string): Promise<ZoneDetailDto> {
  const data = await apiRequest<unknown>(`/zones/${encodeURIComponent(zoneId)}/restore`, {
    method: 'POST',
  });
  return zoneDetailDtoSchema.parse(data);
}

export async function deleteArchivedZone(zoneId: string): Promise<void> {
  await apiRequest<void>(`/zones/${encodeURIComponent(zoneId)}`, {
    method: 'DELETE',
  });
}
