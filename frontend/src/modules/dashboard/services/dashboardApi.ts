import { apiRequest } from '@/services/api/client';

export interface DashboardCountsDto {
  total_components: number;
  active_components: number;
  archived_components: number;
  total_zones: number;
  active_zones: number;
  total_connections: number;
  active_connections: number;
  verified_connections: number;
  partially_verified_connections: number;
  failed_connections: number;
  untested_connections: number;
  error_or_unknown_connections: number;
  indirect_only_connections: number;
  total_diagrams: number;
  total_discovery_sessions?: number;
  discovery_awaiting_review?: number;
}

export interface DistributionItemDto {
  key: string;
  label: string;
  count: number;
  color?: string | null;
}

export interface RecentActivityItemDto {
  id: string;
  activity_type: string;
  entity_type: 'component' | 'zone' | 'connection' | 'network_test' | 'diagram' | 'discovery_session';
  entity_id: string;
  entity_name: string;
  summary: string;
  status: string | null;
  timestamp: string;
}

export interface RecentDiagramItemDto {
  id: string;
  name: string;
  description: string | null;
  updated_at: string;
  node_count: number;
  component_count: number;
  edge_count: number;
  connection_count: number;
}

export interface AttentionItemDto {
  id: string;
  category: string;
  severity: 'warning' | 'info' | 'error';
  title: string;
  description: string;
  entity_type: 'component' | 'zone' | 'connection' | 'network_test' | 'diagram' | 'discovery_session';
  entity_id: string;
}

export interface DashboardOverviewDto {
  counts: DashboardCountsDto;
  components_by_type: DistributionItemDto[];
  components_by_environment: DistributionItemDto[];
  components_by_zone: DistributionItemDto[];
  recent_activity: RecentActivityItemDto[];
  recent_diagrams: RecentDiagramItemDto[];
  attention_items: AttentionItemDto[];
}

export interface GlobalSearchResultItemDto {
  id: string;
  entity_type: 'diagram' | 'component' | 'zone' | 'connection' | 'discovery_session';
  title: string;
  subtitle: string | null;
  status: string | null;
  matched_field: string | null;
}

export interface GlobalSearchResponseDto {
  query: string;
  total: number;
  items: GlobalSearchResultItemDto[];
}

export async function fetchDashboardOverview(): Promise<DashboardOverviewDto> {
  return apiRequest<DashboardOverviewDto>('/dashboard/overview');
}

export async function executeGlobalSearch(params: {
  q: string;
  include_archived?: boolean;
  limit?: number;
}): Promise<GlobalSearchResponseDto> {
  const query = new URLSearchParams();
  query.set('q', params.q);
  if (params.include_archived) query.set('include_archived', 'true');
  if (params.limit) query.set('limit', String(params.limit));
  return apiRequest<GlobalSearchResponseDto>(`/search?${query.toString()}`);
}
