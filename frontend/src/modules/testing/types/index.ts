export type NetworkTestType = 'icmp' | 'tcp';
export type ExecutionMethod = 'local' | 'pam';
export type TestResultStatus = 'success' | 'failed' | 'error' | 'cancelled';
export type PamResultStatus = 'success' | 'failed';
export type TestApplicability = 'direct' | 'indirect' | 'unknown';
export type PortTestStatus = 'untested' | 'verified' | 'failed' | 'error' | 'unknown';
export type ConnectionOverallTestStatus =
  | 'all_verified'
  | 'partially_verified'
  | 'failed'
  | 'untested'
  | 'error_or_unknown';
export type ServerIcmpStatus = 'icmp_responding' | 'no_icmp_response' | 'not_tested';

export interface NetworkTestDto {
  id: string;
  test_type: NetworkTestType;
  execution_method: ExecutionMethod;
  execution_origin: string;
  execution_component_id: string | null;
  execution_component_name: string | null;
  target_component_id: string | null;
  target_component_name: string | null;
  connection_id: string | null;
  connection_name: string | null;
  connection_source_name: string | null;
  connection_destination_name: string | null;
  connection_port_id: string | null;
  applicability: TestApplicability | null;
  source_ip_snapshot: string | null;
  destination_ip: string;
  protocol: NetworkTestType;
  destination_port: number | null;
  result: TestResultStatus;
  response_time_ms: number | null;
  packet_loss_percent: number | null;
  attempts: number | null;
  error_code: string | null;
  error_message: string | null;
  notes: string | null;
  tested_at: string;
  created_at: string;
  updated_at: string;
}

export interface PaginatedNetworkTestsDto {
  items: NetworkTestDto[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ConnectionPortTestingSummaryDto {
  connection_port_id: string;
  protocol: string;
  port: number | null;
  description: string | null;
  status: PortTestStatus;
  latest_applicable_test: NetworkTestDto | null;
  has_indirect_observations: boolean;
  latest_indirect_test: NetworkTestDto | null;
}

export interface ConnectionTestingSummaryDto {
  connection_id: string;
  overall_status: ConnectionOverallTestStatus;
  has_indirect_observations: boolean;
  latest_applicable_test: NetworkTestDto | null;
  latest_indirect_test: NetworkTestDto | null;
  ports: ConnectionPortTestingSummaryDto[];
}

export interface ComponentTestingHistoryDto {
  component_id: string;
  icmp_status: ServerIcmpStatus;
  latest_icmp_test: NetworkTestDto | null;
  latest_tcp_tests: NetworkTestDto[];
  items: NetworkTestDto[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface NetworkTestingDefaultsDto {
  local_origin: string;
  icmp_attempts: number;
  icmp_timeout_seconds: number;
  tcp_timeout_seconds: number;
  max_duration_seconds: number;
  max_concurrency: number;
  allow_public_ips: boolean;
}

export interface NetworkTestingOverviewDto {
  total_tests: number;
  successful_tests: number;
  failed_tests: number;
  error_tests: number;
  cancelled_tests: number;
  untested_active_connections: number;
  defaults: NetworkTestingDefaultsDto;
}

export interface LocalNetworkTestPayload {
  test_type: NetworkTestType;
  destination_ip: string;
  destination_port?: number | null;
  connection_id?: string | null;
  connection_port_id?: string | null;
  target_component_id?: string | null;
  execution_origin?: string | null;
  timeout_seconds?: number | null;
  attempts?: number | null;
  notes?: string | null;
  client_test_id?: string | null;
}

export interface PamNetworkTestPayload {
  test_type: NetworkTestType;
  execution_method: 'pam';
  execution_origin: string;
  execution_component_id?: string | null;
  target_component_id?: string | null;
  connection_id?: string | null;
  connection_port_id?: string | null;
  destination_ip: string;
  destination_port?: number | null;
  result: PamResultStatus;
  response_time_ms?: number | null;
  packet_loss_percent?: number | null;
  tested_at: string;
  notes?: string | null;
}
