import type {
  ComponentStatus,
  ComponentType,
  EnvironmentType,
  IPAddressDto,
} from '@/modules/inventory/types';

export type ConnectionProtocol = 'tcp' | 'udp' | 'icmp' | 'other';
export type ConnectionSortBy = 'name' | 'created_at' | 'updated_at';
export type SortOrder = 'asc' | 'desc';

export interface ConnectionPortDto {
  id: string;
  connection_id: string;
  protocol: ConnectionProtocol;
  port: number | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConnectionEndpointSummaryDto {
  id: string;
  name: string;
  component_type: ComponentType;
  hostname: string | null;
  environment: EnvironmentType;
  status: ComponentStatus;
  primary_ip: string | null;
  zone_id: string | null;
  zone_name: string | null;
  ip_addresses: IPAddressDto[];
}

export interface ConnectionLinkSummaryDto {
  id: string;
  name: string | null;
  source_component_id: string;
  source_component_name: string;
  destination_component_id: string;
  destination_component_name: string;
  purpose: string | null;
  description: string | null;
  status: ComponentStatus;
  requires_attention: boolean;
  ports: ConnectionPortDto[];
}

export interface ConnectionSummaryDto {
  id: string;
  name: string | null;
  source_component_id: string;
  source_component_name: string;
  source_component_status: ComponentStatus;
  destination_component_id: string;
  destination_component_name: string;
  destination_component_status: ComponentStatus;
  environment: EnvironmentType;
  purpose: string | null;
  description: string | null;
  status: ComponentStatus;
  requires_attention: boolean;
  ports: ConnectionPortDto[];
  diagram_count: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface ConnectionLinkedDiagramRefDto {
  diagram_id: string;
  diagram_name: string;
  edge_id: string;
}

export interface ConnectionDetailDto {
  id: string;
  name: string | null;
  purpose: string | null;
  description: string | null;
  environment: EnvironmentType;
  status: ComponentStatus;
  requires_attention: boolean;
  source_component: ConnectionEndpointSummaryDto;
  destination_component: ConnectionEndpointSummaryDto;
  ports: ConnectionPortDto[];
  diagrams: ConnectionLinkedDiagramRefDto[];
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface PaginatedConnectionsDto {
  items: ConnectionSummaryDto[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
