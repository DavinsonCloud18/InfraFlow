import { z } from 'zod';
import {
  diagramDetailSchema,
  diagramEdgeSchema,
  diagramNodeSchema,
  diagramSummarySchema,
  diagramZoneSchema,
  type DiagramDetailDto,
  type DiagramEdgeDto,
  type DiagramNodeDto,
  type DiagramSummaryDto,
  type DiagramZoneDto,
} from '@/schemas/diagram';
import { apiRequest } from '@/services/api/client';
import type { SaveConnectionPayload } from '@/modules/connections/services/connectionsApi';
import type { CreateComponentPayload } from '@/modules/inventory/services/componentsApi';
import type { EnvironmentType } from '@/modules/inventory/types';
import type {
  EdgeType,
  TopologyAnnotation,
  TopologyDiagramZone,
  TopologyEdge,
  TopologyNode,
  ViewportState,
} from '@/modules/topology/types';

export interface CreateDiagramPayload {
  name: string;
  description?: string | null;
  environment: EnvironmentType;
}

export interface UpdateDiagramPayload {
  name?: string;
  description?: string | null;
}

export interface SaveDiagramContentPayload {
  viewport: ViewportState;
  zones?: TopologyDiagramZone[];
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  annotations: TopologyAnnotation[];
}

export interface AddComponentNodePayload {
  existing_component_id?: string;
  new_component?: CreateComponentPayload;
  position_x: number;
  position_y: number;
  width?: number;
  height?: number;
  custom_label?: string | null;
}

export interface AddConnectionToDiagramPayload {
  existing_connection_id?: string;
  new_connection?: SaveConnectionPayload;
  source_node_id?: string;
  target_node_id?: string;
  edge_type?: EdgeType;
}

export async function listDiagrams(): Promise<DiagramSummaryDto[]> {
  const data = await apiRequest<unknown>('/diagrams');
  return z.array(diagramSummarySchema).parse(data);
}

export async function createDiagram(payload: CreateDiagramPayload): Promise<DiagramDetailDto> {
  const data = await apiRequest<unknown>('/diagrams', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return diagramDetailSchema.parse(data);
}

export async function getDiagram(diagramId: string): Promise<DiagramDetailDto> {
  const data = await apiRequest<unknown>(`/diagrams/${encodeURIComponent(diagramId)}`);
  return diagramDetailSchema.parse(data);
}

export async function updateDiagram(
  diagramId: string,
  payload: UpdateDiagramPayload,
): Promise<DiagramDetailDto> {
  const data = await apiRequest<unknown>(`/diagrams/${encodeURIComponent(diagramId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return diagramDetailSchema.parse(data);
}

export async function changeDiagramEnvironment(
  diagramId: string,
  environment: EnvironmentType,
): Promise<DiagramDetailDto> {
  const data = await apiRequest<unknown>(
    `/diagrams/${encodeURIComponent(diagramId)}/environment`,
    {
      method: 'POST',
      body: JSON.stringify({ environment }),
    },
  );
  return diagramDetailSchema.parse(data);
}

export async function deleteDiagram(diagramId: string): Promise<void> {
  await apiRequest<void>(`/diagrams/${encodeURIComponent(diagramId)}`, {
    method: 'DELETE',
  });
}

export async function saveDiagramContent(
  diagramId: string,
  payload: SaveDiagramContentPayload,
): Promise<DiagramDetailDto> {
  const body = {
    viewport: payload.viewport,
    ...(payload.zones !== undefined
      ? {
          zones: payload.zones.map((z) => ({
            id: z.id,
            zone_id: z.zoneId,
            position_x: z.positionX,
            position_y: z.positionY,
            width: z.width,
            height: z.height,
            visual_settings: z.visualSettings,
          })),
        }
      : {}),
    nodes: payload.nodes.map((node) => ({
      id: node.id,
      component_id: node.componentId,
      diagram_zone_id: node.diagramZoneId,
      label: node.label,
      custom_label: node.customLabel,
      visual_type: node.visualType,
      position_x: node.positionX,
      position_y: node.positionY,
      width: node.width,
      height: node.height,
      style_data: node.styleData,
    })),
    edges: payload.edges.map((edge) => ({
      id: edge.id,
      connection_id: edge.connectionId,
      source_node_id: edge.sourceNodeId,
      target_node_id: edge.targetNodeId,
      label: edge.label,
      edge_type: edge.edgeType,
      animated: edge.animated,
      style_data: edge.styleData,
    })),
    annotations: payload.annotations.map((ann) => ({
      id: ann.id,
      annotation_type: ann.annotationType,
      position_x: ann.positionX,
      position_y: ann.positionY,
      width: ann.width,
      height: ann.height,
      content: ann.content,
      style_data: ann.styleData,
      z_index: ann.zIndex,
    })),
  };

  const data = await apiRequest<unknown>(`/diagrams/${encodeURIComponent(diagramId)}/content`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return diagramDetailSchema.parse(data);
}

export async function addZoneToDiagram(
  diagramId: string,
  payload: { zone_id: string; position_x?: number; position_y?: number; width?: number; height?: number },
): Promise<DiagramZoneDto> {
  const data = await apiRequest<unknown>(`/diagrams/${encodeURIComponent(diagramId)}/zones`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return diagramZoneSchema.parse(data);
}

export async function removeZoneFromDiagram(
  diagramId: string,
  diagramZoneId: string,
): Promise<void> {
  await apiRequest<void>(
    `/diagrams/${encodeURIComponent(diagramId)}/zones/${encodeURIComponent(diagramZoneId)}`,
    { method: 'DELETE' },
  );
}

export async function addComponentNodeToDiagram(
  diagramId: string,
  payload: AddComponentNodePayload,
): Promise<DiagramNodeDto> {
  const data = await apiRequest<unknown>(`/diagrams/${encodeURIComponent(diagramId)}/nodes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return diagramNodeSchema.parse(data);
}

export async function linkNodeComponent(
  diagramId: string,
  nodeId: string,
  componentId: string | null,
): Promise<DiagramNodeDto> {
  const data = await apiRequest<unknown>(
    `/diagrams/${encodeURIComponent(diagramId)}/nodes/${encodeURIComponent(nodeId)}/component`,
    {
      method: 'PATCH',
      body: JSON.stringify({ component_id: componentId }),
    },
  );
  return diagramNodeSchema.parse(data);
}

export async function setNodeDiagramZone(
  diagramId: string,
  nodeId: string,
  diagramZoneId: string | null,
): Promise<DiagramNodeDto> {
  const data = await apiRequest<unknown>(
    `/diagrams/${encodeURIComponent(diagramId)}/nodes/${encodeURIComponent(nodeId)}/zone`,
    {
      method: 'PATCH',
      body: JSON.stringify({ diagram_zone_id: diagramZoneId }),
    },
  );
  return diagramNodeSchema.parse(data);
}

export async function addConnectionToDiagram(
  diagramId: string,
  payload: AddConnectionToDiagramPayload,
): Promise<DiagramEdgeDto> {
  const data = await apiRequest<unknown>(
    `/diagrams/${encodeURIComponent(diagramId)}/connections`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return diagramEdgeSchema.parse(data);
}

export async function linkEdgeConnection(
  diagramId: string,
  edgeId: string,
  connectionId: string | null,
): Promise<DiagramEdgeDto> {
  const data = await apiRequest<unknown>(
    `/diagrams/${encodeURIComponent(diagramId)}/edges/${encodeURIComponent(edgeId)}/connection`,
    {
      method: 'PATCH',
      body: JSON.stringify({ connection_id: connectionId }),
    },
  );
  return diagramEdgeSchema.parse(data);
}
