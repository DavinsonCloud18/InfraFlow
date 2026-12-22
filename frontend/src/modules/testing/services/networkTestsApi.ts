import { apiRequest } from '@/services/api/client';
import type {
  ComponentTestingHistoryDto,
  ConnectionTestingSummaryDto,
  ExecutionMethod,
  LocalNetworkTestPayload,
  NetworkTestDto,
  NetworkTestingOverviewDto,
  NetworkTestType,
  PaginatedNetworkTestsDto,
  PamNetworkTestPayload,
  TestApplicability,
  TestResultStatus,
} from '@/modules/testing/types';

export interface ListNetworkTestsParams {
  environment?: string;
  component_id?: string;
  connection_id?: string;
  test_type?: NetworkTestType | '';
  execution_method?: ExecutionMethod | '';
  result?: TestResultStatus | '';
  applicability?: TestApplicability | '';
  date_from?: string;
  date_to?: string;
  search?: string;
  sort_by?: 'tested_at' | 'created_at' | 'result' | 'test_type' | 'execution_method';
  sort_order?: 'asc' | 'desc';
  page?: number;
  page_size?: number;
}

export async function getNetworkTestingOverview(): Promise<NetworkTestingOverviewDto> {
  return apiRequest<NetworkTestingOverviewDto>('/network-tests/summary');
}

export async function executeLocalNetworkTest(
  payload: LocalNetworkTestPayload,
  options?: { signal?: AbortSignal },
): Promise<NetworkTestDto> {
  return apiRequest<NetworkTestDto>('/network-tests/local', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal: options?.signal,
  });
}

export async function cancelLocalNetworkTest(
  testId: string,
): Promise<{ test_id: string; cancelled: boolean }> {
  return apiRequest<{ test_id: string; cancelled: boolean }>(
    `/network-tests/${encodeURIComponent(testId)}/cancel`,
    { method: 'POST' },
  );
}

export async function recordPamNetworkTest(
  payload: PamNetworkTestPayload,
): Promise<NetworkTestDto> {
  return apiRequest<NetworkTestDto>('/network-tests/pam', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listNetworkTests(
  params: ListNetworkTestsParams = {},
): Promise<PaginatedNetworkTestsDto> {
  const query = new URLSearchParams();
  if (params.environment) query.set('environment', params.environment);
  if (params.component_id) query.set('component_id', params.component_id);
  if (params.connection_id) query.set('connection_id', params.connection_id);
  if (params.test_type) query.set('test_type', params.test_type);
  if (params.execution_method) query.set('execution_method', params.execution_method);
  if (params.result) query.set('result', params.result);
  if (params.applicability) query.set('applicability', params.applicability);
  if (params.date_from) query.set('date_from', params.date_from);
  if (params.date_to) query.set('date_to', params.date_to);
  if (params.search?.trim()) query.set('search', params.search.trim());
  if (params.sort_by) query.set('sort_by', params.sort_by);
  if (params.sort_order) query.set('sort_order', params.sort_order);
  if (params.page) query.set('page', String(params.page));
  if (params.page_size) query.set('page_size', String(params.page_size));

  const qs = query.toString();
  return apiRequest<PaginatedNetworkTestsDto>(`/network-tests${qs ? `?${qs}` : ''}`);
}

export async function getNetworkTest(testId: string): Promise<NetworkTestDto> {
  return apiRequest<NetworkTestDto>(`/network-tests/${encodeURIComponent(testId)}`);
}

export async function getComponentNetworkTests(
  componentId: string,
  params: { page?: number; page_size?: number } = {},
): Promise<ComponentTestingHistoryDto> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.page_size) query.set('page_size', String(params.page_size));
  const qs = query.toString();
  return apiRequest<ComponentTestingHistoryDto>(
    `/components/${encodeURIComponent(componentId)}/network-tests${qs ? `?${qs}` : ''}`,
  );
}

export async function getConnectionNetworkTests(
  connectionId: string,
  params: { page?: number; page_size?: number } = {},
): Promise<PaginatedNetworkTestsDto> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.page_size) query.set('page_size', String(params.page_size));
  const qs = query.toString();
  return apiRequest<PaginatedNetworkTestsDto>(
    `/connections/${encodeURIComponent(connectionId)}/network-tests${qs ? `?${qs}` : ''}`,
  );
}

export async function getConnectionTestingSummary(
  connectionId: string,
): Promise<ConnectionTestingSummaryDto> {
  return apiRequest<ConnectionTestingSummaryDto>(
    `/connections/${encodeURIComponent(connectionId)}/testing-summary`,
  );
}

export async function getConnectionsTestingSummaries(
  connectionIds: string[],
): Promise<Record<string, ConnectionTestingSummaryDto>> {
  const unique = Array.from(new Set(connectionIds.filter(Boolean)));
  if (unique.length === 0) return {};
  const query = new URLSearchParams({ ids: unique.join(',') });
  return apiRequest<Record<string, ConnectionTestingSummaryDto>>(
    `/connections/testing-summaries?${query.toString()}`,
  );
}
