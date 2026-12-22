import type { ComponentType, EnvironmentType } from '@/modules/inventory/types';

export type DiscoveryMethod = 'icmp' | 'tcp';
export type DiscoverySessionStatus =
  | 'draft'
  | 'pending'
  | 'running'
  | 'completed'
  | 'completed_with_errors'
  | 'failed'
  | 'cancelled';
export type DiscoveryHostAvailability = 'responsive' | 'no_response' | 'error' | 'not_tested';
export type DiscoveryPortResultStatus = 'open' | 'closed' | 'filtered_no_response' | 'error';
export type DiscoveryMatchStatus = 'no_match' | 'exact_ip_match' | 'multiple_matches';
export type DiscoveryImportStatus = 'not_imported' | 'imported' | 'excluded';

export interface DiscoveryLimitsDto {
  max_targets_per_session: number;
  max_ports_per_target: number;
  max_concurrency: number;
  per_operation_timeout_seconds: number;
  max_session_duration_seconds: number;
  max_active_sessions: number;
  allow_public_ips: boolean;
  execution_origin: string;
}

export interface DiscoveryOverviewDto {
  total_sessions: number;
  running_sessions: number;
  completed_sessions: number;
  total_discovered_hosts: number;
  awaiting_review_hosts: number;
  imported_hosts: number;
  limits: DiscoveryLimitsDto;
}

export interface DiscoverySessionDto {
  id: string;
  name: string;
  description: string | null;
  target_scope: string;
  target_count: number;
  discovery_methods: DiscoveryMethod[];
  selected_ports: number[];
  execution_origin: string;
  authorization_confirmed: boolean;
  authorization_confirmed_at: string | null;
  status: DiscoverySessionStatus;
  completed_targets: number;
  error_count: number;
  discovered_host_count: number;
  awaiting_review_count: number;
  imported_count: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaginatedDiscoverySessionsDto {
  items: DiscoverySessionDto[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface DiscoveryScopeValidationDto {
  valid: boolean;
  target_count: number;
  resolved_targets_preview: string[];
  discovery_methods: DiscoveryMethod[];
  selected_ports: number[];
  estimated_max_operations: number;
  execution_origin: string;
  warnings: string[];
}

export interface DiscoveryPortResultDto {
  id: string;
  discovery_host_id: string;
  port: number;
  protocol: string;
  result: DiscoveryPortResultStatus;
  response_time_ms: number | null;
  error_code: string | null;
  tested_at: string;
}

export interface DiscoveryImportRecordDto {
  id: string;
  discovery_host_id: string;
  component_id: string;
  component_name: string | null;
  import_action: string;
  imported_at: string;
}

export interface DiscoveryInventoryMatchDto {
  id: string;
  name: string;
  component_type: ComponentType;
  environment: EnvironmentType;
  status: string;
}

export interface DiscoveryHostDto {
  id: string;
  session_id: string;
  ip_address: string;
  address_type: 'ipv4' | 'ipv6';
  hostname: string | null;
  host_availability: DiscoveryHostAvailability;
  inventory_match_id: string | null;
  match_status: DiscoveryMatchStatus;
  matched_components: DiscoveryInventoryMatchDto[];
  import_status: DiscoveryImportStatus;
  discovered_at: string;
  port_results: DiscoveryPortResultDto[];
  import_records: DiscoveryImportRecordDto[];
}

export interface PaginatedDiscoveryHostsDto {
  items: DiscoveryHostDto[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
