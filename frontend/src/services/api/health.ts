import { healthResponseSchema, type HealthResponse } from '@/schemas/health';
import { apiRequest } from '@/services/api/client';

export async function fetchHealth(): Promise<HealthResponse> {
  const data = await apiRequest<unknown>('/health');
  return healthResponseSchema.parse(data);
}
