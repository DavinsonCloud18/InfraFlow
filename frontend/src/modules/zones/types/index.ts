import type { ComponentStatus, ComponentSummaryDto, EnvironmentType } from '@/modules/inventory/types';

export type ZoneType =
  | 'internet'
  | 'dmz'
  | 'web'
  | 'application'
  | 'database'
  | 'internal'
  | 'monitoring'
  | 'external'
  | 'custom';

export type ZoneSortBy = 'name' | 'zone_type' | 'environment' | 'created_at' | 'updated_at';
export type SortOrder = 'asc' | 'desc';

export interface ZoneLinkSummaryDto {
  id: string;
  name: string;
  zone_type: ZoneType;
  environment: EnvironmentType;
  description: string | null;
  color: string | null;
  status: ComponentStatus;
  component_count: number;
}

export interface ZoneSummaryDto {
  id: string;
  name: string;
  zone_type: ZoneType;
  environment: EnvironmentType;
  description: string | null;
  color: string | null;
  status: ComponentStatus;
  component_count: number;
  diagram_count: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface ZoneDetailDto extends ZoneSummaryDto {
  components: ComponentSummaryDto[];
}

export interface PaginatedZonesDto {
  items: ZoneSummaryDto[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
