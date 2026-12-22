import type { ConnectionLinkSummaryDto } from '@/modules/connections/types';
import type { ComponentType } from '@/modules/inventory/types';
import type { ConnectionTestingSummaryDto } from '@/modules/testing/types';
import type {
  AnnotationStyleData,
  AnnotationType,
  EdgeStyleData,
  EdgeType,
  NodeStyleData,
  VisualNodeType,
  VisualizationMode,
  ZoneVisualSettings,
} from '@/modules/topology/types';
import type { ZoneType } from '@/modules/zones/types';

export type ExportFormat = 'png' | 'jpeg' | 'pdf';
export type ExportScope =
  | 'entire_diagram'
  | 'current_viewport'
  | 'selected_zones'
  | 'selected_components';
export type ExternalEndpointBehavior = 'exclude' | 'include_as_external';
export type ExportBackground = 'white' | 'light_slate' | 'transparent';
export type PdfPaperSize = 'a4' | 'a3' | 'a2' | 'letter' | 'legal';
export type PdfOrientation = 'landscape' | 'portrait';
export type PdfLayoutMode = 'fit_single_page' | 'multi_page';

export type ExportPresetId =
  | 'infrastructure_documentation'
  | 'network_communication_diagram'
  | 'connectivity_test_report'
  | 'external_sharing';

export interface ExportMetadataConfig {
  includeHeader: boolean;
  title: string;
  projectName: string;
  environment: string;
  description: string;
  includeExportDate: boolean;
  preparedBy: string;
}

export interface ExportComponentFieldsConfig {
  showName: boolean;
  showHostname: boolean;
  showIpAddress: boolean;
  showComponentType: boolean;
  showEnvironment: boolean;
  showZone: boolean;
}

export interface ExportConnectionFieldsConfig {
  showName: boolean;
  showEndpoints: boolean;
  showProtocol: boolean;
  showPort: boolean;
  showTestingStatus: boolean;
  showLatestTestMeta: boolean;
}

export interface ExportZoneFieldsConfig {
  showName: boolean;
  showZoneType: boolean;
  showEnvironment: boolean;
  showBoundaries: boolean;
}

export interface ExportPrivacyConfig {
  hideIpAddresses: boolean;
  hideHostnames: boolean;
  hideInternalIds: boolean;
  hideOwner: boolean;
}

export interface ExportPdfConfig {
  paperSize: PdfPaperSize;
  orientation: PdfOrientation;
  layoutMode: PdfLayoutMode;
  marginMm: number;
  overlapMm: number;
  customScalePercent: number;
}

export interface ExportConfig {
  format: ExportFormat;
  scope: ExportScope;
  selectedZoneIds: string[];
  selectedNodeIds: string[];
  externalEndpointBehavior: ExternalEndpointBehavior;
  mode: VisualizationMode;
  respectActiveFilters: boolean;
  background: ExportBackground;
  scale: 1 | 2 | 3 | 4;
  jpegQuality: number;
  paddingPx: number;
  includeLegend: boolean;
  metadata: ExportMetadataConfig;
  componentFields: ExportComponentFieldsConfig;
  connectionFields: ExportConnectionFieldsConfig;
  zoneFields: ExportZoneFieldsConfig;
  privacy: ExportPrivacyConfig;
  pdf: ExportPdfConfig;
}

export interface ExportBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface PreparedExportZone {
  id: string;
  name: string;
  zoneType: ZoneType;
  zoneTypeLabel: string;
  environmentLabel: string | null;
  color: string;
  isArchived: boolean;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  visualSettings: ZoneVisualSettings;
}

export interface PreparedExportNode {
  id: string;
  displayName: string;
  subtitle: string | null;
  hostname: string | null;
  primaryIp: string | null;
  environmentLabel: string | null;
  zoneName: string | null;
  componentType: ComponentType | null;
  visualType: VisualNodeType;
  accentColor: string;
  isArchived: boolean;
  isExternalPlaceholder: boolean;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  styleData: NodeStyleData;
}

export interface PreparedExportEdgePortDot {
  id: string;
  label: string;
  color: string;
}

export interface PreparedExportEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  edgeType: EdgeType;
  styleData: EdgeStyleData;
  strokeColor: string;
  strokeWidth: number;
  strokeDasharray: string | null;
  label: string;
  statusPill: { label: string; bg: string; border: string; text: string } | null;
  hasIndirectMarker: boolean;
  latestTestCaption: string | null;
  portDots: PreparedExportEdgePortDot[];
  parallelIndex: number;
  parallelTotal: number;
  isArchived: boolean;
  linkedConnection: ConnectionLinkSummaryDto | null;
  testingSummary: ConnectionTestingSummaryDto | null;
}

export interface PreparedExportAnnotation {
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

export interface ExportLegendItem {
  id: string;
  label: string;
  kind: 'line_solid' | 'line_dashed' | 'badge' | 'swatch';
  color: string;
  secondaryColor?: string;
}

export interface PreparedExportScene {
  diagramName: string;
  mode: VisualizationMode;
  backgroundHex: string | null;
  bounds: ExportBounds;
  headerHeight: number;
  legendHeight: number;
  totalWidth: number;
  totalHeight: number;
  exportDateIso: string;
  sanitizedMetadata: {
    includeHeader: boolean;
    title: string;
    projectName: string | null;
    environment: string | null;
    description: string | null;
    exportDateText: string | null;
    preparedBy: string | null;
  };
  zones: PreparedExportZone[];
  nodes: PreparedExportNode[];
  edges: PreparedExportEdge[];
  annotations: PreparedExportAnnotation[];
  legendItems: ExportLegendItem[];
  warnings: string[];
  isEmpty: boolean;
  emptyReason: string | null;
}

export interface PdfPageTile {
  pageIndex: number;
  row: number;
  col: number;
  totalRows: number;
  totalCols: number;
  srcX: number;
  srcY: number;
  srcWidth: number;
  srcHeight: number;
  drawWidthMm: number;
  drawHeightMm: number;
}

export interface PdfLayoutPlan {
  paperWidthMm: number;
  paperHeightMm: number;
  marginMm: number;
  printableWidthMm: number;
  printableHeightMm: number;
  effectiveScalePercent: number;
  tiles: PdfPageTile[];
  readabilityWarning: string | null;
}

export interface ExportDimensionAssessment {
  pixelWidth: number;
  pixelHeight: number;
  megapixels: number;
  warning: string | null;
  error: string | null;
}
