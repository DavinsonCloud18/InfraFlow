export type ComponentType =
  | 'physical_machine'
  | 'virtual_machine'
  | 'application_server'
  | 'web_server'
  | 'database_server'
  | 'load_balancer'
  | 'firewall'
  | 'router'
  | 'switch'
  | 'reverse_proxy'
  | 'cache_server'
  | 'monitoring_server'
  | 'external_service'
  | 'custom';

export type EnvironmentType =
  | 'production'
  | 'preproduction'
  | 'staging'
  | 'uat'
  | 'development'
  | 'testing'
  | 'dr'
  | 'other'
  | 'unspecified';

export type ComponentStatus = 'active' | 'archived';
export type ComponentStatusFilter = 'active' | 'archived' | 'all';
export type IPAddressType = 'ipv4' | 'ipv6';
export type ComponentSortBy = 'name' | 'component_type' | 'environment' | 'created_at' | 'updated_at';
export type SortOrder = 'asc' | 'desc';

export interface IPAddressDto {
  id: string;
  component_id: string;
  address: string;
  address_type: IPAddressType;
  label: string | null;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export interface LinkedDiagramRefDto {
  diagram_id: string;
  diagram_name: string;
  node_id: string;
}

export interface ComponentLinkSummaryDto {
  id: string;
  name: string;
  component_type: ComponentType;
  custom_type_label: string | null;
  hostname: string | null;
  environment: EnvironmentType;
  custom_environment_label: string | null;
  zone_id: string | null;
  zone_name: string | null;
  operating_system: string | null;
  owner: string | null;
  status: ComponentStatus;
  primary_ip: string | null;
  ip_addresses: IPAddressDto[];
  assigned_environments?: EnvironmentType[];
  hosted_on_name?: string | null;
  shared_infrastructure?: boolean;
}

export interface ComponentSummaryDto {
  id: string;
  name: string;
  component_type: ComponentType;
  custom_type_label: string | null;
  hostname: string | null;
  environment: EnvironmentType;
  custom_environment_label: string | null;
  zone_id: string | null;
  zone_name: string | null;
  owner: string | null;
  status: ComponentStatus;
  primary_ip: string | null;
  ip_count: number;
  diagram_count: number;
  assigned_environments?: EnvironmentType[];
  hosted_on_name?: string | null;
  shared_infrastructure?: boolean;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface ComponentDetailDto {
  id: string;
  name: string;
  component_type: ComponentType;
  custom_type_label: string | null;
  hostname: string | null;
  description: string | null;
  purpose: string | null;
  environment: EnvironmentType;
  custom_environment_label: string | null;
  zone_id: string | null;
  zone_name: string | null;
  operating_system: string | null;
  cpu_cores: number | null;
  memory_gb: number | null;
  storage_gb: number | null;
  additional_specs: string | null;
  owner: string | null;
  status: ComponentStatus;
  ip_addresses: IPAddressDto[];
  diagrams: LinkedDiagramRefDto[];
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface PaginatedComponentsDto {
  items: ComponentSummaryDto[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
