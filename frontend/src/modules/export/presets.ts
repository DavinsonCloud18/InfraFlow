import type {
  ExportConfig,
  ExportPresetId,
  PdfPaperSize,
} from '@/modules/export/types';
import type { VisualizationMode } from '@/modules/topology/types';

export const PAPER_SIZES_MM: Record<
  PdfPaperSize,
  { label: string; widthMm: number; heightMm: number }
> = {
  a4: { label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  a3: { label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 },
  a2: { label: 'A2 (420 × 594 mm)', widthMm: 420, heightMm: 594 },
  letter: { label: 'Letter (8.5 × 11 in)', widthMm: 215.9, heightMm: 279.4 },
  legal: { label: 'Legal (8.5 × 14 in)', widthMm: 215.9, heightMm: 355.6 },
};

export const MAX_SAFE_CANVAS_DIMENSION_PX = 8192;
export const WARN_CANVAS_DIMENSION_PX = 4096;
export const MAX_SAFE_CANVAS_MEGAPIXELS = 48;
export const WARN_CANVAS_MEGAPIXELS = 16;

export interface ExportPresetMeta {
  id: ExportPresetId;
  label: string;
  description: string;
  apply: (current: ExportConfig) => ExportConfig;
}

export function createDefaultExportConfig(params: {
  diagramName: string;
  diagramDescription?: string | null;
  activeMode: VisualizationMode;
  selectedZoneIds?: string[];
  selectedNodeIds?: string[];
}): ExportConfig {
  return {
    format: 'png',
    scope: 'entire_diagram',
    selectedZoneIds: params.selectedZoneIds ?? [],
    selectedNodeIds: params.selectedNodeIds ?? [],
    externalEndpointBehavior: 'include_as_external',
    mode: params.activeMode,
    respectActiveFilters: false,
    background: 'white',
    scale: 2,
    jpegQuality: 0.92,
    paddingPx: 40,
    includeLegend: true,
    metadata: {
      includeHeader: true,
      title: params.diagramName || 'Infrastructure Topology',
      projectName: '',
      environment: '',
      description: params.diagramDescription ?? '',
      includeExportDate: true,
      preparedBy: '',
    },
    componentFields: {
      showName: true,
      showHostname: false,
      showIpAddress: true,
      showComponentType: true,
      showEnvironment: true,
      showZone: false,
    },
    connectionFields: {
      showName: true,
      showEndpoints: false,
      showProtocol: true,
      showPort: true,
      showTestingStatus: params.activeMode === 'testing',
      showLatestTestMeta: params.activeMode === 'testing',
    },
    zoneFields: {
      showName: true,
      showZoneType: true,
      showEnvironment: true,
      showBoundaries: true,
    },
    privacy: {
      hideIpAddresses: false,
      hideHostnames: false,
      hideInternalIds: false,
      hideOwner: false,
    },
    pdf: {
      paperSize: 'a4',
      orientation: 'landscape',
      layoutMode: 'fit_single_page',
      marginMm: 12,
      overlapMm: 12,
      customScalePercent: 100,
    },
  };
}

export const EXPORT_PRESETS: ExportPresetMeta[] = [
  {
    id: 'infrastructure_documentation',
    label: 'Infrastructure Documentation',
    description: 'PDF • Infrastructure View • Zones, types, and legend enabled',
    apply: (current) => ({
      ...current,
      format: 'pdf',
      mode: 'infrastructure',
      background: 'white',
      includeLegend: true,
      metadata: { ...current.metadata, includeHeader: true, includeExportDate: true },
      componentFields: {
        ...current.componentFields,
        showName: true,
        showComponentType: true,
        showEnvironment: true,
      },
      zoneFields: {
        ...current.zoneFields,
        showName: true,
        showZoneType: true,
        showBoundaries: true,
      },
      connectionFields: {
        ...current.connectionFields,
        showTestingStatus: false,
        showLatestTestMeta: false,
      },
    }),
  },
  {
    id: 'network_communication_diagram',
    label: 'Network Communication Diagram',
    description: 'PNG • Network Flow View • Protocols, ports, and directional arrows',
    apply: (current) => ({
      ...current,
      format: 'png',
      mode: 'network_flow',
      background: 'white',
      includeLegend: true,
      componentFields: {
        ...current.componentFields,
        showName: true,
      },
      connectionFields: {
        ...current.connectionFields,
        showName: true,
        showProtocol: true,
        showPort: true,
        showTestingStatus: false,
        showLatestTestMeta: false,
      },
    }),
  },
  {
    id: 'connectivity_test_report',
    label: 'Connectivity Test Report',
    description: 'PDF • Testing View • Authoritative status, Tested At, and legend',
    apply: (current) => ({
      ...current,
      format: 'pdf',
      mode: 'testing',
      background: 'white',
      includeLegend: true,
      metadata: { ...current.metadata, includeHeader: true, includeExportDate: true },
      componentFields: {
        ...current.componentFields,
        showName: true,
      },
      connectionFields: {
        ...current.connectionFields,
        showProtocol: true,
        showPort: true,
        showTestingStatus: true,
        showLatestTestMeta: true,
      },
    }),
  },
  {
    id: 'external_sharing',
    label: 'External Sharing',
    description: 'PNG • Hides IPs, hostnames, internal IDs, and owner fields',
    apply: (current) => ({
      ...current,
      format: 'png',
      background: 'white',
      includeLegend: true,
      privacy: {
        hideIpAddresses: true,
        hideHostnames: true,
        hideInternalIds: true,
        hideOwner: true,
      },
      componentFields: {
        ...current.componentFields,
        showName: true,
        showIpAddress: false,
        showHostname: false,
      },
    }),
  },
];
