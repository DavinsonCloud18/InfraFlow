import type { ConnectionLinkSummaryDto, ConnectionProtocol } from '@/modules/connections/types';
import type { ComponentLinkSummaryDto, ComponentType, EnvironmentType } from '@/modules/inventory/types';
import type { ExecutionMethod } from '@/modules/testing/types';
import type { ZoneLinkSummaryDto } from '@/modules/zones/types';

export type VisualizationMode = 'infrastructure' | 'network_flow' | 'testing';

export interface ComponentLabelDisplayConfig {
  showName: boolean;
  showHostname: boolean;
  showPrimaryIp: boolean;
  showType: boolean;
  showEnvironment: boolean;
}

export interface ConnectionLabelDisplayConfig {
  showName: boolean;
  showProtocol: boolean;
  showPort: boolean;
  showStatus: boolean;
}

export interface ZoneDisplayConfig {
  showName: boolean;
  showType: boolean;
  showEnvironment: boolean;
  showColor: boolean;
  showBoundaries: boolean;
}

export interface VisualizationDisplayConfig {
  componentLabels: ComponentLabelDisplayConfig;
  connectionLabels: ConnectionLabelDisplayConfig;
  zoneDisplay: ZoneDisplayConfig;
}

export interface InfrastructureModeFilters {
  componentType: ComponentType | '';
  environment: EnvironmentType | '';
  zoneId: string;
  status: 'all' | 'active' | 'archived';
}

export interface NetworkFlowModeFilters {
  protocol: ConnectionProtocol | '';
  port: string;
  sourceComponentId: string;
  destinationComponentId: string;
  sourceZoneId: string;
  destinationZoneId: string;
  environment: EnvironmentType | '';
  status: 'all' | 'active' | 'archived';
}

export type TestingStatusFilter =
  | 'all'
  | 'verified'
  | 'failed'
  | 'untested'
  | 'error_or_unknown'
  | 'indirect';

export interface TestingModeFilters {
  status: TestingStatusFilter;
  executionMethod: ExecutionMethod | '';
  dateFrom: string;
  dateTo: string;
}

export interface VisualizationFiltersByMode {
  infrastructure: InfrastructureModeFilters;
  network_flow: NetworkFlowModeFilters;
  testing: TestingModeFilters;
}

export interface VisualizationPresentationSnapshot {
  diagramId: string | null;
  mode: VisualizationMode;
  filters: VisualizationFiltersByMode;
  displayConfig: VisualizationDisplayConfig;
}

export type VisualNodeType =
  | 'generic_server'
  | 'generic_device'
  | 'generic_service'
  | 'generic_external_entity'
  | 'generic_custom_node';

export type EdgeType = 'default' | 'straight' | 'step' | 'smoothstep';
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type AnnotationType = 'text' | 'rectangle' | 'ellipse' | 'freehand';

export type ActiveTool =
  | 'select'
  | 'connect'
  | 'add-node'
  | 'text'
  | 'rectangle'
  | 'ellipse'
  | 'freehand';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}

export interface NodeStyleData {
  background_color?: string | null;
  border_color?: string | null;
  text_color?: string | null;
  border_style?: StrokeStyle | null;
  group_id?: string | null;
}

export interface EdgeStyleData {
  stroke_color?: string | null;
  stroke_width?: number | null;
  stroke_style?: StrokeStyle | null;
  curve_offset?: number | null;
  label_offset_x?: number | null;
  label_offset_y?: number | null;
}

export interface AnnotationStyleData {
  fill_color?: string | null;
  stroke_color?: string | null;
  text_color?: string | null;
  stroke_width?: number | null;
  font_size?: number | null;
  opacity?: number | null;
  group_id?: string | null;
}

export interface ZoneVisualSettings {
  border_style?: StrokeStyle | null;
  opacity?: number | null;
  collapsed?: boolean | null;
  group_id?: string | null;
}

export interface TopologyDiagramZone {
  id: string;
  zoneId: string;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  visualSettings: ZoneVisualSettings;
  linkedZone: ZoneLinkSummaryDto | null;
}

export interface TopologyNode {
  id: string;
  componentId: string | null;
  diagramZoneId: string | null;
  label: string;
  customLabel: string | null;
  visualType: VisualNodeType;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  styleData: NodeStyleData;
  linkedComponent: ComponentLinkSummaryDto | null;
}

export interface TopologyEdge {
  id: string;
  connectionId: string | null;
  sourceNodeId: string;
  targetNodeId: string;
  label: string | null;
  edgeType: EdgeType;
  animated: boolean;
  styleData: EdgeStyleData;
  linkedConnection: ConnectionLinkSummaryDto | null;
}

export interface TopologyAnnotation {
  id: string;
  annotationType: AnnotationType;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  content: string;
  styleData: AnnotationStyleData;
  zIndex: number;
}

export interface DiagramSnapshot {
  diagramZones: TopologyDiagramZone[];
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  annotations: TopologyAnnotation[];
}

export interface PendingDeleteConfirmation {
  nodeIds: string[];
  dependentEdgeCount: number;
}
