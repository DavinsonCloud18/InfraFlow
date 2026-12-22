import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExportDiagramSvg } from '@/modules/export/ExportDiagramSvg';
import {
  buildExportFilename,
  generateExportArtifact,
  serializeSvgElement,
} from '@/modules/export/exportGenerators';
import { EXPORT_PRESETS, createDefaultExportConfig } from '@/modules/export/presets';
import {
  assessExportDimensions,
  buildExportScene,
  calculatePdfLayoutPlan,
} from '@/modules/export/sceneBuilder';
import type { ConnectionTestingSummaryDto } from '@/modules/testing/types';
import { TopologyWorkspace } from '@/modules/topology/components/TopologyWorkspace';
import type {
  TopologyAnnotation,
  TopologyDiagramZone,
  TopologyEdge,
  TopologyNode,
} from '@/modules/topology/types';
import { DEFAULT_FILTERS_BY_MODE } from '@/modules/topology/utils/visualization';
import { useTopologyStore } from '@/stores';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

const sampleZones: TopologyDiagramZone[] = [
  {
    id: 'dz-app',
    zoneId: 'zone-app',
    positionX: 40,
    positionY: 40,
    width: 260,
    height: 200,
    visualSettings: {},
    linkedZone: {
      id: 'zone-app',
      name: 'App Zone',
      zone_type: 'application',
      environment: 'production',
      description: null,
      color: '#2563eb',
      status: 'active',
      component_count: 1,
    },
  },
  {
    id: 'dz-db',
    zoneId: 'zone-db',
    positionX: 400,
    positionY: 40,
    width: 260,
    height: 200,
    visualSettings: {},
    linkedZone: {
      id: 'zone-db',
      name: 'Database Zone',
      zone_type: 'database',
      environment: 'production',
      description: null,
      color: '#7c3aed',
      status: 'active',
      component_count: 1,
    },
  },
];

const sampleNodes: TopologyNode[] = [
  {
    id: 'n-app',
    componentId: 'comp-app',
    diagramZoneId: 'dz-app',
    label: 'APP-SERVER-01',
    customLabel: null,
    visualType: 'generic_server',
    positionX: 70,
    positionY: 90,
    width: 200,
    height: 84,
    styleData: {},
    linkedComponent: {
      id: 'comp-app',
      name: 'APP-SERVER-01',
      component_type: 'application_server',
      custom_type_label: null,
      hostname: 'app01.prod.internal',
      environment: 'production',
      custom_environment_label: null,
      operating_system: 'Ubuntu 24.04',
      owner: 'Core Platform Team',
      status: 'active',
      zone_id: 'zone-app',
      zone_name: 'App Zone',
      primary_ip: '10.10.1.10',
      ip_addresses: [
        {
          id: 'ip-app',
          component_id: 'comp-app',
          address: '10.10.1.10',
          address_type: 'ipv4',
          label: 'Primary',
          is_primary: true,
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
        },
      ],
    },
  },
  {
    id: 'n-db',
    componentId: 'comp-db',
    diagramZoneId: 'dz-db',
    label: 'DB-SERVER-01',
    customLabel: null,
    visualType: 'generic_server',
    positionX: 430,
    positionY: 90,
    width: 200,
    height: 84,
    styleData: {},
    linkedComponent: {
      id: 'comp-db',
      name: 'DB-SERVER-01',
      component_type: 'database_server',
      custom_type_label: null,
      hostname: 'db01.prod.internal',
      environment: 'production',
      custom_environment_label: null,
      operating_system: 'Ubuntu 24.04',
      owner: 'DBA Team',
      status: 'active',
      zone_id: 'zone-db',
      zone_name: 'Database Zone',
      primary_ip: '10.10.2.20',
      ip_addresses: [
        {
          id: 'ip-db',
          component_id: 'comp-db',
          address: '10.10.2.20',
          address_type: 'ipv4',
          label: 'Primary',
          is_primary: true,
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
        },
      ],
    },
  },
];

const sampleEdges: TopologyEdge[] = [
  {
    id: 'e-1',
    connectionId: 'conn-1',
    sourceNodeId: 'n-app',
    targetNodeId: 'n-db',
    label: null,
    edgeType: 'smoothstep',
    animated: false,
    styleData: {},
    linkedConnection: {
      id: 'conn-1',
      name: 'APP to DB',
      source_component_id: 'comp-app',
      source_component_name: 'APP-SERVER-01',
      destination_component_id: 'comp-db',
      destination_component_name: 'DB-SERVER-01',
      purpose: 'Primary database traffic',
      description: null,
      status: 'active',
      requires_attention: false,
      ports: [
        {
          id: 'port-5432',
          connection_id: 'conn-1',
          protocol: 'tcp',
          port: 5432,
          description: 'PostgreSQL',
          created_at: '2026-12-22T09:00:00Z',
          updated_at: '2026-12-22T09:00:00Z',
        },
      ],
    },
  },
];

const sampleAnnotations: TopologyAnnotation[] = [
  {
    id: 'ann-1',
    annotationType: 'text',
    positionX: 70,
    positionY: 260,
    width: 180,
    height: 30,
    content: 'Production Tier Note',
    styleData: {},
    zIndex: 1,
  },
];

const indirectTestingSummary: Record<string, ConnectionTestingSummaryDto> = {
  'conn-1': {
    connection_id: 'conn-1',
    overall_status: 'untested',
    has_indirect_observations: true,
    latest_applicable_test: null,
    latest_indirect_test: {
      id: 'test-ind-1',
      test_type: 'tcp',
      execution_method: 'local',
      execution_origin: 'InfraFlow Host',
      execution_component_id: null,
      execution_component_name: null,
      target_component_id: 'comp-db',
      target_component_name: 'DB-SERVER-01',
      connection_id: 'conn-1',
      connection_name: 'APP to DB',
      connection_source_name: 'APP-SERVER-01',
      connection_destination_name: 'DB-SERVER-01',
      connection_port_id: 'port-5432',
      applicability: 'indirect',
      source_ip_snapshot: null,
      destination_ip: '10.10.2.20',
      protocol: 'tcp',
      destination_port: 5432,
      result: 'success',
      response_time_ms: 4.5,
      packet_loss_percent: null,
      attempts: 1,
      error_code: null,
      error_message: null,
      notes: null,
      tested_at: '2026-12-22T10:00:00Z',
      created_at: '2026-12-22T10:00:01Z',
      updated_at: '2026-12-22T10:00:01Z',
    },
    ports: [
      {
        connection_port_id: 'port-5432',
        protocol: 'tcp',
        port: 5432,
        description: 'PostgreSQL',
        status: 'untested',
        latest_applicable_test: null,
        has_indirect_observations: true,
        latest_indirect_test: null,
      },
    ],
  },
};

describe('Phase 7 Export & Printing', () => {
  beforeEach(() => {
    useTopologyStore.getState().clearDiagram();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves scopes (entire, viewport, selected zones/components with external endpoints) and bounds accurately', () => {
    const baseConfig = createDefaultExportConfig({
      diagramName: 'Prod Topology',
      activeMode: 'infrastructure',
    });

    // 1. Entire diagram includes zones, nodes, edges, annotations, and padding
    const fullScene = buildExportScene({
      diagramName: 'Prod Topology',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      annotations: sampleAnnotations,
      viewport: { x: 0, y: 0, zoom: 1 },
      canvasSize: { width: 1200, height: 700 },
      activeFilters: DEFAULT_FILTERS_BY_MODE,
      config: baseConfig,
    });
    expect(fullScene.isEmpty).toBe(false);
    expect(fullScene.zones).toHaveLength(2);
    expect(fullScene.nodes).toHaveLength(2);
    expect(fullScene.edges).toHaveLength(1);
    expect(fullScene.annotations).toHaveLength(1);
    expect(fullScene.bounds.minX).toBeLessThanOrEqual(40 - baseConfig.paddingPx);

    // 2. Selected Zone (App Zone only) with external endpoint included -> DB-SERVER-01 marked (External)
    const zoneIncludeExt = buildExportScene({
      diagramName: 'Prod Topology',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      annotations: sampleAnnotations,
      viewport: { x: 0, y: 0, zoom: 1 },
      canvasSize: { width: 1200, height: 700 },
      activeFilters: DEFAULT_FILTERS_BY_MODE,
      config: {
        ...baseConfig,
        scope: 'selected_zones',
        selectedZoneIds: ['dz-app'],
        externalEndpointBehavior: 'include_as_external',
      },
    });
    expect(zoneIncludeExt.zones).toHaveLength(1);
    expect(zoneIncludeExt.edges).toHaveLength(1);
    const extNode = zoneIncludeExt.nodes.find((n) => n.isExternalPlaceholder);
    expect(extNode?.displayName).toBe('DB-SERVER-01 (External)');

    // 3. Selected Component (APP only) with external endpoints excluded -> edge excluded
    const compExcludeExt = buildExportScene({
      diagramName: 'Prod Topology',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      annotations: sampleAnnotations,
      viewport: { x: 0, y: 0, zoom: 1 },
      canvasSize: { width: 1200, height: 700 },
      activeFilters: DEFAULT_FILTERS_BY_MODE,
      config: {
        ...baseConfig,
        scope: 'selected_components',
        selectedNodeIds: ['n-app'],
        externalEndpointBehavior: 'exclude',
      },
    });
    expect(compExcludeExt.nodes).toHaveLength(1);
    expect(compExcludeExt.edges).toHaveLength(0);

    // 4. Empty selection returns explicit error reason
    const emptyScene = buildExportScene({
      diagramName: 'Prod Topology',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      annotations: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      canvasSize: { width: 1200, height: 700 },
      activeFilters: DEFAULT_FILTERS_BY_MODE,
      config: {
        ...baseConfig,
        scope: 'selected_components',
        selectedNodeIds: [],
      },
    });
    expect(emptyScene.isEmpty).toBe(true);
    expect(emptyScene.emptyReason).toMatch(/No components are selected/i);
  });

  it('strips masked IP addresses, hostnames, and owner fields from both SVG output and metadata', () => {
    const baseConfig = createDefaultExportConfig({
      diagramName: 'Prod Topology (10.10.1.10)',
      activeMode: 'infrastructure',
    });
    const externalPreset = EXPORT_PRESETS.find((p) => p.id === 'external_sharing')!;
    const maskedConfig = externalPreset.apply({
      ...baseConfig,
      metadata: {
        ...baseConfig.metadata,
        title: 'Prod Topology 10.10.1.10',
        description: 'Connects app01.prod.internal to 10.10.2.20',
        preparedBy: 'Core Platform Team',
      },
    });

    const scene = buildExportScene({
      diagramName: 'Prod Topology',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      annotations: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      canvasSize: { width: 1200, height: 700 },
      activeFilters: DEFAULT_FILTERS_BY_MODE,
      config: maskedConfig,
    });

    // Data layer must strip sensitive values completely
    expect(scene.nodes.every((n) => n.primaryIp === null && n.hostname === null)).toBe(true);
    expect(scene.sanitizedMetadata.preparedBy).toBeNull();
    expect(scene.sanitizedMetadata.title).not.toContain('10.10.1.10');
    expect(scene.sanitizedMetadata.description).not.toContain('app01.prod.internal');
    expect(scene.sanitizedMetadata.description).not.toContain('10.10.2.20');

    // Rendered SVG serialization must not contain any masked IP or hostname anywhere
    const { getByTestId } = render(
      <ExportDiagramSvg scene={scene} zoneFields={maskedConfig.zoneFields} />,
    );
    const svgMarkup = serializeSvgElement(getByTestId('export-diagram-svg') as unknown as SVGSVGElement);
    expect(svgMarkup).not.toContain('10.10.1.10');
    expect(svgMarkup).not.toContain('10.10.2.20');
    expect(svgMarkup).not.toContain('app01.prod.internal');
    expect(svgMarkup).not.toContain('db01.prod.internal');
    expect(svgMarkup).not.toContain('Core Platform Team');

    // Original node records remain completely untouched
    expect(sampleNodes[0].linkedComponent?.primary_ip).toBe('10.10.1.10');
    expect(sampleNodes[0].linkedComponent?.hostname).toBe('app01.prod.internal');
  });

  it('preserves authoritative Testing View semantics and dynamic legend in export scene', () => {
    const config = createDefaultExportConfig({
      diagramName: 'Testing Report',
      activeMode: 'testing',
    });

    const scene = buildExportScene({
      diagramName: 'Testing Report',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      annotations: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      canvasSize: { width: 1200, height: 700 },
      activeFilters: DEFAULT_FILTERS_BY_MODE,
      connectionTestingSummaries: indirectTestingSummary,
      config,
    });

    // Indirect-only test must stay Untested (grey dashed), NOT Verified (green)
    expect(scene.edges[0].strokeColor).toBe('#94a3b8');
    expect(scene.edges[0].hasIndirectMarker).toBe(true);
    expect(scene.edges[0].statusPill?.label).toBe('Untested');

    // Dynamic legend contains only statuses present in the exported diagram
    const legendIds = scene.legendItems.map((i) => i.id);
    expect(legendIds).toContain('untested');
    expect(legendIds).toContain('indirect');
    expect(legendIds).not.toContain('verified');
    expect(legendIds).not.toContain('failed');
  });

  it('calculates single-page readability warnings, multi-page PDF tiles with overlap, and large-canvas limits', () => {
    // 1. Single-page fit on A4 for a very large diagram triggers readability warning
    const singlePlan = calculatePdfLayoutPlan(2600, 1800, {
      paperSize: 'a4',
      orientation: 'landscape',
      layoutMode: 'fit_single_page',
      marginMm: 12,
      overlapMm: 12,
      customScalePercent: 100,
    });
    expect(singlePlan.tiles).toHaveLength(1);
    expect(singlePlan.effectiveScalePercent).toBeLessThan(55);
    expect(singlePlan.readabilityWarning).toMatch(/Multi-Page PDF/i);

    // 2. Multi-page tiled PDF splits large diagram into rows x cols with overlap
    const multiPlan = calculatePdfLayoutPlan(2400, 1600, {
      paperSize: 'a4',
      orientation: 'landscape',
      layoutMode: 'multi_page',
      marginMm: 12,
      overlapMm: 12,
      customScalePercent: 100,
    });
    expect(multiPlan.tiles.length).toBeGreaterThan(1);
    expect(multiPlan.tiles[0].totalCols).toBeGreaterThanOrEqual(2);
    expect(multiPlan.tiles[0].totalRows).toBeGreaterThanOrEqual(2);
    // Verify overlap exists between adjacent columns
    const col0 = multiPlan.tiles[0];
    const col1 = multiPlan.tiles[1];
    expect(col1.srcX).toBeLessThan(col0.srcX + col0.srcWidth);

    // 3. Large canvas safeguards warn and block exceeding safe browser limits
    expect(assessExportDimensions(2200, 1200, 2).warning).toMatch(/Large high-resolution export/i);
    expect(assessExportDimensions(3000, 2000, 4).error).toMatch(/exceeds safe browser canvas limits/i);
    expect(buildExportFilename('Core Prod Diagram', 'network_flow', 'jpeg')).toMatch(
      /^core-prod-diagram-network_flow-\d{4}-\d{2}-\d{2}\.jpg$/,
    );
  });

  it('generates PNG, JPEG, and multi-page PDF blobs cleanly via dedicated export pipeline', async () => {
    const config = createDefaultExportConfig({
      diagramName: 'Export Pipeline Test',
      activeMode: 'network_flow',
    });
    const scene = buildExportScene({
      diagramName: 'Export Pipeline Test',
      diagramZones: sampleZones,
      nodes: sampleNodes,
      edges: sampleEdges,
      annotations: sampleAnnotations,
      viewport: { x: 0, y: 0, zoom: 1 },
      canvasSize: { width: 1200, height: 700 },
      activeFilters: DEFAULT_FILTERS_BY_MODE,
      config,
    });

    const { getByTestId } = render(
      <ExportDiagramSvg scene={scene} zoneFields={config.zoneFields} />,
    );
    const svgEl = getByTestId('export-diagram-svg') as unknown as SVGSVGElement;

    // Mock browser Image onload and 2D canvas methods in JSDOM
    const origImage = globalThis.Image;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal('Image', MockImage);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-svg');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const mockCtx = {
      fillStyle: '#ffffff',
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb, type) => {
      cb(new Blob(['mock-image-bytes'], { type: type || 'image/png' }));
    });
    // Minimal valid 1x1 transparent PNG base64 for jsPDF.addImage
    const tinyPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(tinyPngDataUrl);

    try {
      const pngResult = await generateExportArtifact(svgEl, scene, { ...config, format: 'png' });
      expect(pngResult.format).toBe('png');
      expect(pngResult.filename.endsWith('.png')).toBe(true);
      expect(pngResult.blob.size).toBeGreaterThan(0);

      const jpgResult = await generateExportArtifact(svgEl, scene, { ...config, format: 'jpeg' });
      expect(jpgResult.format).toBe('jpeg');
      expect(jpgResult.filename.endsWith('.jpg')).toBe(true);

      const pdfResult = await generateExportArtifact(svgEl, scene, {
        ...config,
        format: 'pdf',
        pdf: {
          ...config.pdf,
          layoutMode: 'multi_page',
          paperSize: 'a4',
          orientation: 'portrait',
          customScalePercent: 150,
        },
      });
      expect(pdfResult.format).toBe('pdf');
      expect(pdfResult.filename.endsWith('.pdf')).toBe(true);
      expect(pdfResult.pageCount).toBeGreaterThanOrEqual(2);
      expect(pdfResult.blob.size).toBeGreaterThan(100);
    } finally {
      vi.stubGlobal('Image', origImage);
    }
  });

  it('opens ExportModal from TopologyWorkspace, applies presets, and never mutates workspace mode or dirty state', async () => {
    const diagramDto = {
      id: 'diag-p7',
      name: 'Phase 7 Export Diagram',
      description: 'Core topology',
      viewport: { x: 0, y: 0, zoom: 1 },
      zones: sampleZones.map((z) => ({
        id: z.id,
        diagram_id: 'diag-p7',
        zone_id: z.zoneId,
        position_x: z.positionX,
        position_y: z.positionY,
        width: z.width,
        height: z.height,
        visual_settings: z.visualSettings,
        zone: z.linkedZone,
        created_at: '2026-12-22T09:00:00Z',
        updated_at: '2026-12-22T09:00:00Z',
      })),
      nodes: sampleNodes.map((n) => ({
        id: n.id,
        diagram_id: 'diag-p7',
        component_id: n.componentId,
        diagram_zone_id: n.diagramZoneId,
        label: n.label,
        custom_label: n.customLabel,
        visual_type: n.visualType,
        position_x: n.positionX,
        position_y: n.positionY,
        width: n.width,
        height: n.height,
        style_data: n.styleData,
        component: n.linkedComponent,
        created_at: '2026-12-22T09:00:00Z',
        updated_at: '2026-12-22T09:00:00Z',
      })),
      edges: sampleEdges.map((e) => ({
        id: e.id,
        diagram_id: 'diag-p7',
        connection_id: e.connectionId,
        source_node_id: e.sourceNodeId,
        target_node_id: e.targetNodeId,
        label: e.label,
        edge_type: e.edgeType,
        animated: e.animated,
        style_data: e.styleData,
        connection: e.linkedConnection,
        created_at: '2026-12-22T09:00:00Z',
        updated_at: '2026-12-22T09:00:00Z',
      })),
      annotations: [],
      created_at: '2026-12-22T09:00:00Z',
      updated_at: '2026-12-22T09:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/connections/testing-summaries')) {
        return jsonResponse(indirectTestingSummary);
      }
      if (url.endsWith('/diagrams')) {
        return jsonResponse([
          {
            id: 'diag-p7',
            name: 'Phase 7 Export Diagram',
            description: 'Core topology',
            node_count: 2,
            edge_count: 1,
            annotation_count: 0,
            created_at: '2026-12-22T09:00:00Z',
            updated_at: '2026-12-22T09:00:00Z',
          },
        ]);
      }
      if (url.endsWith('/diagrams/diag-p7')) return jsonResponse(diagramDto);
      return jsonResponse({});
    });

    renderWithQuery(<TopologyWorkspace />);
    await screen.findByText('Phase 7 Export Diagram');

    expect(useTopologyStore.getState().visualizationMode).toBe('infrastructure');

    // Open Export Modal
    fireEvent.click(screen.getByRole('button', { name: 'Export diagram' }));
    expect(
      await screen.findByRole('dialog', { name: /Export and print diagram/i }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('export-diagram-svg')).toBeInTheDocument();

    // Apply Connectivity Test Report preset (switches export config to PDF + Testing View)
    fireEvent.click(screen.getByRole('button', { name: /Connectivity Test Report/i }));
    expect(screen.getByTestId('export-preview-summary')).toHaveTextContent(/Print Preview \(PDF\)/i);

    // Workspace active mode MUST remain 'infrastructure' and diagram must stay clean
    expect(useTopologyStore.getState().visualizationMode).toBe('infrastructure');
    expect(useTopologyStore.getState().isDirty).toBe(false);

    // Apply External Sharing preset -> hides IPs in preview SVG
    fireEvent.click(screen.getByRole('button', { name: /External Sharing/i }));
    expect(screen.getByTestId('export-preview-summary')).toHaveTextContent(
      /Privacy Masking Active/i,
    );
    const previewSvg = screen.getByTestId('export-diagram-svg') as unknown as SVGSVGElement;
    expect(serializeSvgElement(previewSvg)).not.toContain('10.10.1.10');
  });
});
