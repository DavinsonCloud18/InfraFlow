import { apiRequest } from '@/services/api/client';
import {
  componentDetailDtoSchema,
  ipAddressDtoSchema,
  paginatedComponentsDtoSchema,
} from '@/modules/inventory/schemas/component';
import type {
  ComponentDetailDto,
  ComponentSortBy,
  ComponentStatusFilter,
  ComponentType,
  EnvironmentType,
  IPAddressDto,
  PaginatedComponentsDto,
  SortOrder,
} from '@/modules/inventory/types';

export interface ListComponentsParams {
  search?: string;
  type?: ComponentType | '';
  environment?: EnvironmentType | '';
  status?: ComponentStatusFilter;
  sort_by?: ComponentSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface CreateComponentPayload {
  name: string;
  component_type: ComponentType;
  custom_type_label?: string | null;
  hostname?: string | null;
  description?: string | null;
  purpose?: string | null;
  environment: EnvironmentType;
  custom_environment_label?: string | null;
  zone_id?: string | null;
  operating_system?: string | null;
  cpu_cores?: number | null;
  memory_gb?: number | null;
  storage_gb?: number | null;
  additional_specs?: string | null;
  owner?: string | null;
  ip_addresses?: {
    address: string;
    label?: string | null;
    is_primary: boolean;
  }[];
}

export type UpdateComponentPayload = Omit<CreateComponentPayload, 'ip_addresses'>;

export async function listComponents(
  params: ListComponentsParams = {},
): Promise<PaginatedComponentsDto> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.type) qs.set('type', params.type);
  if (params.environment) qs.set('environment', params.environment);
  if (params.status) qs.set('status', params.status);
  if (params.sort_by) qs.set('sort_by', params.sort_by);
  if (params.sort_order) qs.set('sort_order', params.sort_order);
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));

  const queryString = qs.toString();
  const data = await apiRequest<unknown>(`/components${queryString ? `?${queryString}` : ''}`);
  return paginatedComponentsDtoSchema.parse(data);
}

export async function createComponent(
  payload: CreateComponentPayload,
): Promise<ComponentDetailDto> {
  const data = await apiRequest<unknown>('/components', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return componentDetailDtoSchema.parse(data);
}

export async function getComponent(componentId: string): Promise<ComponentDetailDto> {
  const data = await apiRequest<unknown>(`/components/${encodeURIComponent(componentId)}`);
  return componentDetailDtoSchema.parse(data);
}

export async function updateComponent(
  componentId: string,
  payload: Partial<UpdateComponentPayload>,
): Promise<ComponentDetailDto> {
  const data = await apiRequest<unknown>(`/components/${encodeURIComponent(componentId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return componentDetailDtoSchema.parse(data);
}

export async function archiveComponent(componentId: string): Promise<ComponentDetailDto> {
  const data = await apiRequest<unknown>(
    `/components/${encodeURIComponent(componentId)}/archive`,
    { method: 'POST' },
  );
  return componentDetailDtoSchema.parse(data);
}

export async function restoreComponent(componentId: string): Promise<ComponentDetailDto> {
  const data = await apiRequest<unknown>(
    `/components/${encodeURIComponent(componentId)}/restore`,
    { method: 'POST' },
  );
  return componentDetailDtoSchema.parse(data);
}

export async function deleteArchivedComponent(componentId: string): Promise<void> {
  await apiRequest<void>(`/components/${encodeURIComponent(componentId)}`, {
    method: 'DELETE',
  });
}

export async function addComponentIp(
  componentId: string,
  payload: { address: string; label?: string | null; is_primary?: boolean },
): Promise<IPAddressDto> {
  const data = await apiRequest<unknown>(
    `/components/${encodeURIComponent(componentId)}/ip-addresses`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return ipAddressDtoSchema.parse(data);
}

export async function updateComponentIp(
  componentId: string,
  ipId: string,
  payload: { address?: string; label?: string | null; is_primary?: boolean },
): Promise<IPAddressDto> {
  const data = await apiRequest<unknown>(
    `/components/${encodeURIComponent(componentId)}/ip-addresses/${encodeURIComponent(ipId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return ipAddressDtoSchema.parse(data);
}

export async function deleteComponentIp(componentId: string, ipId: string): Promise<void> {
  await apiRequest<void>(
    `/components/${encodeURIComponent(componentId)}/ip-addresses/${encodeURIComponent(ipId)}`,
    { method: 'DELETE' },
  );
}

export interface SmartAddItemPayload {
  name: string;
  hostname?: string | null;
  ip_address?: string | null;
  ip_label?: string | null;
}

export interface SmartAddComponentsPayload {
  component_type: ComponentType;
  custom_type_label?: string | null;
  environment: EnvironmentType;
  custom_environment_label?: string | null;
  zone_id?: string | null;
  purpose?: string | null;
  description?: string | null;
  operating_system?: string | null;
  cpu_cores?: number | null;
  memory_gb?: number | null;
  storage_gb?: number | null;
  additional_specs?: string | null;
  owner?: string | null;
  items: SmartAddItemPayload[];
}

export async function smartAddComponents(
  payload: SmartAddComponentsPayload,
): Promise<{ created_count: number; items: unknown[] }> {
  return apiRequest<{ created_count: number; items: unknown[] }>('/components/smart-add', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface IpConflictItemDto {
  address: string;
  component_id: string;
  component_name: string;
  component_type: ComponentType;
}

export async function checkComponentIpConflicts(payload: {
  environment: EnvironmentType;
  addresses: string[];
  exclude_component_id?: string | null;
}): Promise<{ conflicts: IpConflictItemDto[] }> {
  return apiRequest<{ conflicts: IpConflictItemDto[] }>('/components/check-ip-conflicts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
