import { apiRequest } from '@/services/api/client';
import type { ComponentStatus, ComponentType, EnvironmentType, IPAddressDto } from '@/modules/inventory/types';

export type HostingRelationshipType = 'physical' | 'virtual' | 'logical' | 'other';

export interface ComponentEnvironmentAssignmentDto {
  id: string;
  component_id: string;
  environment: EnvironmentType;
  custom_environment_label: string | null;
  zone_id: string | null;
  zone_name: string | null;
  owner: string | null;
  description: string | null;
  status: ComponentStatus;
  ip_addresses: IPAddressDto[];
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HostingComponentBriefDto {
  id: string;
  name: string;
  component_type: ComponentType;
  status: ComponentStatus;
}

export interface HostingRelationshipDto {
  id: string;
  host_component_id: string;
  host_component: HostingComponentBriefDto;
  hosted_component_id: string;
  hosted_component: HostingComponentBriefDto;
  relationship_type: HostingRelationshipType;
  description: string | null;
  status: ComponentStatus;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HostingHierarchyAncestorDto {
  relationship_id: string;
  component_id: string;
  name: string;
  component_type: ComponentType;
  relationship_type: HostingRelationshipType;
  depth: number;
}

export interface DirectHostedItemDto {
  relationship_id: string;
  component_id: string;
  name: string;
  component_type: ComponentType;
  relationship_type: HostingRelationshipType;
  status: ComponentStatus;
}

export interface ComponentHostingSummaryDto {
  component_id: string;
  hosted_on: HostingHierarchyAncestorDto | null;
  ancestors: HostingHierarchyAncestorDto[];
  direct_hosted_components: DirectHostedItemDto[];
  total_active_hosted_count: number;
  shared_infrastructure: boolean;
  shared_across_environments: boolean;
}

export const HOSTING_RELATIONSHIP_TYPE_LABELS: Record<HostingRelationshipType, string> = {
  physical: 'Physical',
  virtual: 'Virtual',
  logical: 'Logical',
  other: 'Other',
};

export async function listComponentAssignments(
  componentId: string,
): Promise<ComponentEnvironmentAssignmentDto[]> {
  return apiRequest<ComponentEnvironmentAssignmentDto[]>(
    `/components/${encodeURIComponent(componentId)}/assignments`,
  );
}

export async function createComponentAssignment(
  componentId: string,
  payload: {
    environment: EnvironmentType;
    custom_environment_label?: string | null;
    zone_id?: string | null;
    owner?: string | null;
    description?: string | null;
  },
): Promise<ComponentEnvironmentAssignmentDto> {
  return apiRequest<ComponentEnvironmentAssignmentDto>(
    `/components/${encodeURIComponent(componentId)}/assignments`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export async function archiveComponentAssignment(
  componentId: string,
  assignmentId: string,
): Promise<ComponentEnvironmentAssignmentDto> {
  return apiRequest<ComponentEnvironmentAssignmentDto>(
    `/components/${encodeURIComponent(componentId)}/assignments/${encodeURIComponent(assignmentId)}/archive`,
    { method: 'POST' },
  );
}

export async function restoreComponentAssignment(
  componentId: string,
  assignmentId: string,
): Promise<ComponentEnvironmentAssignmentDto> {
  return apiRequest<ComponentEnvironmentAssignmentDto>(
    `/components/${encodeURIComponent(componentId)}/assignments/${encodeURIComponent(assignmentId)}/restore`,
    { method: 'POST' },
  );
}

export async function createHostingRelationship(payload: {
  host_component_id: string;
  hosted_component_id: string;
  relationship_type: HostingRelationshipType;
  description?: string | null;
}): Promise<HostingRelationshipDto> {
  return apiRequest<HostingRelationshipDto>('/hosting/relationships', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function archiveHostingRelationship(
  relationshipId: string,
): Promise<HostingRelationshipDto> {
  return apiRequest<HostingRelationshipDto>(
    `/hosting/relationships/${encodeURIComponent(relationshipId)}/archive`,
    { method: 'POST' },
  );
}

export async function getComponentHostingHierarchy(
  componentId: string,
  environment?: EnvironmentType | null,
): Promise<ComponentHostingSummaryDto> {
  const qs = environment && environment !== 'unspecified'
    ? `?environment=${encodeURIComponent(environment)}`
    : '';
  return apiRequest<ComponentHostingSummaryDto>(
    `/hosting/components/${encodeURIComponent(componentId)}/hierarchy${qs}`,
  );
}
