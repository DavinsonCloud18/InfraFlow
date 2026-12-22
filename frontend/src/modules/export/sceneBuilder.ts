import {
  COMPONENT_TYPES,
  getComponentTypeDisplay,
  getEnvironmentDisplay,
} from '@/modules/inventory/constants';
import {
  CONNECTION_OVERALL_STATUS_META,
  EXECUTION_METHOD_META,
  PORT_STATUS_META,
  formatTestAge,
} from '@/modules/testing/constants';
import type { ConnectionTestingSummaryDto } from '@/modules/testing/types';
import { VISUAL_NODE_TYPES } from '@/modules/topology/constants';
import type {
  TopologyAnnotation,
  TopologyDiagramZone,
  TopologyEdge,
  TopologyNode,
  ViewportState,
  VisualizationFiltersByMode,
} from '@/modules/topology/types';
import {
  computeVisualizationVisibility,
  formatModeConnectionLabel,
} from '@/modules/topology/utils/visualization';
import { getZoneDefaultColor, getZoneTypeLabel } from '@/modules/zones/constants';
import {
  MAX_SAFE_CANVAS_DIMENSION_PX,
  MAX_SAFE_CANVAS_MEGAPIXELS,
  PAPER_SIZES_MM,
  WARN_CANVAS_DIMENSION_PX,
  WARN_CANVAS_MEGAPIXELS,
} from '@/modules/export/presets';
import type {
  ExportBounds,
  ExportConfig,
  ExportDimensionAssessment,
  ExportLegendItem,
  PdfLayoutPlan,
  PdfPageTile,
  PreparedExportAnnotation,
  PreparedExportEdge,
  PreparedExportNode,
  PreparedExportScene,
  PreparedExportZone,
} from '@/modules/export/types';

const PX_PER_MM_96DPI = 96 / 25.4;

export interface BuildExportSceneInput {
  diagramName: string;
  diagramZones: TopologyDiagramZone[];
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  annotations: TopologyAnnotation[];
  viewport: ViewportState;
  canvasSize: { width: number; height: number };
  activeFilters: VisualizationFiltersByMode;
  connectionTestingSummaries?: Record<string, ConnectionTestingSummaryDto>;
  config: ExportConfig;
  now?: Date;
}

/**
 * Scrubs any configured sensitive patterns (IPs, hostnames, owners) from arbitrary metadata text.
 */
function scrubMetadataText(
  text: string | null | undefined,
  hiddenValues: Set<string>,
): string | null {
  if (!text) return null;
  let result = text.trim();
  if (!result) return null;
  for (const secret of hiddenValues) {
    if (!secret) continue;
    result = result.split(secret).join('[REDACTED]');
  }
  return result;
}

function nodeCenterInsideRect(
  node: TopologyNode,
  rect: { x: number; y: number; width: number; height: number },
): boolean {
  const cx = node.positionX + node.width / 2;
  const cy = node.positionY + node.height / 2;
  return (
    cx >= rect.x &&
    cx <= rect.x + rect.width &&
    cy >= rect.y &&
    cy <= rect.y + rect.height
  );
}

function rectIntersects(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

function parseFreehandPoints(content: string): { x: number; y: number }[] {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is { x: number; y: number } =>
        Boolean(p) &&
        typeof (p as { x?: unknown }).x === 'number' &&
        typeof (p as { y?: unknown }).y === 'number',
    );
  } catch {
    return [];
  }
}

export function assessExportDimensions(
  totalWidth: number,
  totalHeight: number,
  scale: number,
): ExportDimensionAssessment {
  const pixelWidth = Math.max(1, Math.round(totalWidth * scale));
  const pixelHeight = Math.max(1, Math.round(totalHeight * scale));
  const megapixels = Math.round(((pixelWidth * pixelHeight) / 1_000_000) * 100) / 100;

  if (
    pixelWidth > MAX_SAFE_CANVAS_DIMENSION_PX ||
    pixelHeight > MAX_SAFE_CANVAS_DIMENSION_PX ||
    megapixels > MAX_SAFE_CANVAS_MEGAPIXELS
  ) {
    return {
      pixelWidth,
      pixelHeight,
      megapixels,
      warning: null,
      error: `Requested output (${pixelWidth} × ${pixelHeight}px, ${megapixels} MP) exceeds safe browser canvas limits (${MAX_SAFE_CANVAS_DIMENSION_PX}px max side or ${MAX_SAFE_CANVAS_MEGAPIXELS} MP). Reduce scale, narrow export scope, or use Multi-Page PDF.`,
    };
  }

  if (
    pixelWidth > WARN_CANVAS_DIMENSION_PX ||
    pixelHeight > WARN_CANVAS_DIMENSION_PX ||
    megapixels > WARN_CANVAS_MEGAPIXELS
  ) {
    return {
      pixelWidth,
      pixelHeight,
      megapixels,
      warning: `Large high-resolution export (${pixelWidth} × ${pixelHeight}px, ${megapixels} MP). Rendering may take a few seconds.`,
      error: null,
    };
  }

  return { pixelWidth, pixelHeight, megapixels, warning: null, error: null };
}

export function calculatePdfLayoutPlan(
  sceneWidth: number,
  sceneHeight: number,
  config: ExportConfig['pdf'],
): PdfLayoutPlan {
  const paper = PAPER_SIZES_MM[config.paperSize];
  const paperWidthMm =
    config.orientation === 'landscape'
      ? Math.max(paper.widthMm, paper.heightMm)
      : Math.min(paper.widthMm, paper.heightMm);
  const paperHeightMm =
    config.orientation === 'landscape'
      ? Math.min(paper.widthMm, paper.heightMm)
      : Math.max(paper.widthMm, paper.heightMm);

  const marginMm = Math.max(5, Math.min(30, config.marginMm));
  const footerAllowanceMm = config.layoutMode === 'multi_page' ? 8 : 4;
  const printableWidthMm = Math.max(40, paperWidthMm - marginMm * 2);
  const printableHeightMm = Math.max(40, paperHeightMm - marginMm * 2 - footerAllowanceMm);

  const naturalWidthMm = Math.max(1, sceneWidth / PX_PER_MM_96DPI);
  const naturalHeightMm = Math.max(1, sceneHeight / PX_PER_MM_96DPI);

  if (config.layoutMode === 'fit_single_page') {
    const scaleX = printableWidthMm / naturalWidthMm;
    const scaleY = printableHeightMm / naturalHeightMm;
    const fitScale = Math.min(1, scaleX, scaleY);
    const drawWidthMm = naturalWidthMm * fitScale;
    const drawHeightMm = naturalHeightMm * fitScale;
    const effectiveScalePercent = Math.round(fitScale * 100);

    const readabilityWarning =
      effectiveScalePercent < 55
        ? `Diagram is scaled down to ${effectiveScalePercent}% to fit on a single ${paper.label.split(' ')[0]} page. Labels may be small — consider a larger paper size (A3/A2) or Multi-Page PDF.`
        : null;

    return {
      paperWidthMm,
      paperHeightMm,
      marginMm,
      printableWidthMm,
      printableHeightMm,
      effectiveScalePercent,
      tiles: [
        {
          pageIndex: 0,
          row: 0,
          col: 0,
          totalRows: 1,
          totalCols: 1,
          srcX: 0,
          srcY: 0,
          srcWidth: sceneWidth,
          srcHeight: sceneHeight,
          drawWidthMm,
          drawHeightMm,
        },
      ],
      readabilityWarning,
    };
  }

  // Multi-page tiled layout with overlap/continuation margins (Phase 7 Section 9.3)
  const scaleFactor = Math.max(0.25, Math.min(2.0, config.customScalePercent / 100));
  const tileWorldWidthPx = (printableWidthMm / scaleFactor) * PX_PER_MM_96DPI;
  const tileWorldHeightPx = (printableHeightMm / scaleFactor) * PX_PER_MM_96DPI;
  const overlapWorldPx = Math.min(
    (Math.max(0, config.overlapMm) / scaleFactor) * PX_PER_MM_96DPI,
    tileWorldWidthPx * 0.25,
    tileWorldHeightPx * 0.25,
  );

  const stepX = Math.max(100, tileWorldWidthPx - overlapWorldPx);
  const stepY = Math.max(100, tileWorldHeightPx - overlapWorldPx);

  const totalCols =
    sceneWidth <= tileWorldWidthPx
      ? 1
      : 1 + Math.ceil((sceneWidth - tileWorldWidthPx) / stepX);
  const totalRows =
    sceneHeight <= tileWorldHeightPx
      ? 1
      : 1 + Math.ceil((sceneHeight - tileWorldHeightPx) / stepY);

  const tiles: PdfPageTile[] = [];
  let pageIndex = 0;

  for (let row = 0; row < totalRows; row += 1) {
    for (let col = 0; col < totalCols; col += 1) {
      const srcX = Math.min(col * stepX, Math.max(0, sceneWidth - 1));
      const srcY = Math.min(row * stepY, Math.max(0, sceneHeight - 1));
      const srcWidth = Math.min(tileWorldWidthPx, sceneWidth - srcX);
      const srcHeight = Math.min(tileWorldHeightPx, sceneHeight - srcY);

      const drawWidthMm = (srcWidth / PX_PER_MM_96DPI) * scaleFactor;
      const drawHeightMm = (srcHeight / PX_PER_MM_96DPI) * scaleFactor;

      tiles.push({
        pageIndex,
        row,
        col,
        totalRows,
        totalCols,
        srcX,
        srcY,
        srcWidth,
        srcHeight,
        drawWidthMm,
        drawHeightMm,
      });
      pageIndex += 1;
    }
  }

  return {
    paperWidthMm,
    paperHeightMm,
    marginMm,
    printableWidthMm,
    printableHeightMm,
    effectiveScalePercent: Math.round(scaleFactor * 100),
    tiles,
    readabilityWarning: null,
  };
}

export function buildExportScene(input: BuildExportSceneInput): PreparedExportScene {
  const {
    diagramName,
    diagramZones,
    nodes,
    edges,
    annotations,
    viewport,
    canvasSize,
    activeFilters,
    connectionTestingSummaries,
    config,
    now = new Date(),
  } = input;

  const warnings: string[] = [];
  const exportDateIso = now.toISOString();
  const exportDateText = now.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });

  // Collect sensitive string values so metadata scrubbing removes them if privacy masking is enabled
  const sensitiveValues = new Set<string>();
  for (const n of nodes) {
    const c = n.linkedComponent;
    if (!c) continue;
    if (config.privacy.hideIpAddresses) {
      if (c.primary_ip) sensitiveValues.add(c.primary_ip);
      for (const ip of c.ip_addresses) sensitiveValues.add(ip.address);
    }
    if (config.privacy.hideHostnames && c.hostname) {
      sensitiveValues.add(c.hostname);
    }
    if (config.privacy.hideOwner && c.owner) {
      sensitiveValues.add(c.owner);
    }
    if (config.privacy.hideInternalIds) {
      sensitiveValues.add(c.id);
    }
  }

  // Step 1: Apply optional active visualization filters without touching workspace state
  let candidateZones = diagramZones;
  let candidateNodes = nodes;
  let candidateEdges = edges;

  if (config.respectActiveFilters) {
    const vis = computeVisualizationVisibility({
      mode: config.mode,
      filters: activeFilters,
      searchQuery: '',
      diagramZones,
      nodes,
      edges,
      connectionTestingSummaries,
    });
    candidateZones = diagramZones.filter((z) => vis.visibleZoneIds.has(z.id));
    candidateNodes = nodes.filter((n) => vis.visibleNodeIds.has(n.id));
    candidateEdges = edges.filter((e) => vis.visibleEdgeIds.has(e.id));
  }

  // Step 2: Resolve Export Scope (Entire / Viewport / Selected Zones / Selected Components)
  let scopedZones: TopologyDiagramZone[] = [];
  let scopedNodes: TopologyNode[] = [];
  let scopedEdges: TopologyEdge[] = [];
  let scopedAnnotations: TopologyAnnotation[] = [];
  const externalPlaceholderNodes: TopologyNode[] = [];

  const viewportWorldRect = {
    x: -viewport.x / (viewport.zoom || 1),
    y: -viewport.y / (viewport.zoom || 1),
    width: Math.max(320, canvasSize.width) / (viewport.zoom || 1),
    height: Math.max(240, canvasSize.height) / (viewport.zoom || 1),
  };

  if (config.scope === 'entire_diagram') {
    scopedZones = candidateZones;
    scopedNodes = candidateNodes;
    scopedEdges = candidateEdges;
    scopedAnnotations = annotations;
  } else if (config.scope === 'current_viewport') {
    scopedZones = candidateZones.filter((z) =>
      rectIntersects(
        { x: z.positionX, y: z.positionY, width: z.width, height: z.height },
        viewportWorldRect,
      ),
    );
    scopedNodes = candidateNodes.filter((n) =>
      rectIntersects(
        { x: n.positionX, y: n.positionY, width: n.width, height: n.height },
        viewportWorldRect,
      ),
    );
    const nodeIds = new Set(scopedNodes.map((n) => n.id));
    scopedEdges = candidateEdges.filter(
      (e) => nodeIds.has(e.sourceNodeId) || nodeIds.has(e.targetNodeId),
    );
    // Include both endpoints for edges crossing the viewport so directional arrows remain intact
    for (const e of scopedEdges) {
      for (const nid of [e.sourceNodeId, e.targetNodeId]) {
        if (!nodeIds.has(nid)) {
          const endpoint = candidateNodes.find((n) => n.id === nid);
          if (endpoint) {
            scopedNodes.push(endpoint);
            nodeIds.add(nid);
          }
        }
      }
    }
    scopedAnnotations = annotations.filter((a) =>
      rectIntersects(
        { x: a.positionX, y: a.positionY, width: Math.max(a.width, 40), height: Math.max(a.height, 24) },
        viewportWorldRect,
      ),
    );
  } else if (config.scope === 'selected_zones') {
    const selectedZoneSet = new Set(config.selectedZoneIds);
    scopedZones = candidateZones.filter((z) => selectedZoneSet.has(z.id));
    const selectedDomainZoneIds = new Set(scopedZones.map((z) => z.zoneId));

    scopedNodes = candidateNodes.filter((n) => {
      if (n.diagramZoneId && selectedZoneSet.has(n.diagramZoneId)) return true;
      if (n.linkedComponent?.zone_id && selectedDomainZoneIds.has(n.linkedComponent.zone_id)) {
        return true;
      }
      return scopedZones.some((z) =>
        nodeCenterInsideRect(n, {
          x: z.positionX,
          y: z.positionY,
          width: z.width,
          height: z.height,
        }),
      );
    });

    scopedAnnotations = annotations.filter((a) =>
      scopedZones.some((z) =>
        rectIntersects(
          { x: a.positionX, y: a.positionY, width: Math.max(a.width, 40), height: Math.max(a.height, 24) },
          { x: z.positionX, y: z.positionY, width: z.width, height: z.height },
        ),
      ),
    );

    const includedNodeIds = new Set(scopedNodes.map((n) => n.id));
    const placeholderIds = new Set<string>();

    for (const edge of candidateEdges) {
      const srcIn = includedNodeIds.has(edge.sourceNodeId);
      const dstIn = includedNodeIds.has(edge.targetNodeId);
      if (srcIn && dstIn) {
        scopedEdges.push(edge);
      } else if (
        (srcIn || dstIn) &&
        config.externalEndpointBehavior === 'include_as_external'
      ) {
        scopedEdges.push(edge);
        const externalId = srcIn ? edge.targetNodeId : edge.sourceNodeId;
        if (!placeholderIds.has(externalId)) {
          const extNode = candidateNodes.find((n) => n.id === externalId);
          if (extNode) {
            externalPlaceholderNodes.push(extNode);
            placeholderIds.add(externalId);
          }
        }
      }
    }
  } else {
    // selected_components
    const selectedNodeSet = new Set(config.selectedNodeIds);
    scopedNodes = candidateNodes.filter((n) => selectedNodeSet.has(n.id));
    const includedNodeIds = new Set(scopedNodes.map((n) => n.id));
    const placeholderIds = new Set<string>();

    for (const edge of candidateEdges) {
      const srcIn = includedNodeIds.has(edge.sourceNodeId);
      const dstIn = includedNodeIds.has(edge.targetNodeId);
      if (srcIn && dstIn) {
        scopedEdges.push(edge);
      } else if (
        (srcIn || dstIn) &&
        config.externalEndpointBehavior === 'include_as_external'
      ) {
        scopedEdges.push(edge);
        const externalId = srcIn ? edge.targetNodeId : edge.sourceNodeId;
        if (!placeholderIds.has(externalId)) {
          const extNode = candidateNodes.find((n) => n.id === externalId);
          if (extNode) {
            externalPlaceholderNodes.push(extNode);
            placeholderIds.add(externalId);
          }
        }
      }
    }
  }

  // Empty check (Phase 7 Section 14)
  if (
    scopedZones.length === 0 &&
    scopedNodes.length === 0 &&
    scopedAnnotations.length === 0
  ) {
    const emptyReason =
      config.scope === 'selected_zones'
        ? 'No zones are selected for export. Select at least one zone or switch export scope.'
        : config.scope === 'selected_components'
          ? 'No components are selected for export. Select at least one component or switch export scope.'
          : 'The current diagram scope contains no visible elements to export.';

    return {
      diagramName,
      mode: config.mode,
      backgroundHex:
        config.format === 'jpeg'
          ? '#ffffff'
          : config.background === 'transparent'
            ? null
            : config.background === 'light_slate'
              ? '#f8fafc'
              : '#ffffff',
      bounds: { minX: 0, minY: 0, maxX: 600, maxY: 300, width: 600, height: 300 },
      headerHeight: 0,
      legendHeight: 0,
      totalWidth: 600,
      totalHeight: 300,
      exportDateIso,
      sanitizedMetadata: {
        includeHeader: false,
        title: diagramName,
        projectName: null,
        environment: null,
        description: null,
        exportDateText: null,
        preparedBy: null,
      },
      zones: [],
      nodes: [],
      edges: [],
      annotations: [],
      legendItems: [],
      warnings,
      isEmpty: true,
      emptyReason,
    };
  }

  // Step 3: Build masked, mode-aware export entities (Data-layer privacy masking BEFORE render!)
  const preparedZones: PreparedExportZone[] = scopedZones.map((dz) => {
    const z = dz.linkedZone;
    const zoneType = z?.zone_type ?? 'custom';
    return {
      id: config.privacy.hideInternalIds ? `zone-${dz.id.slice(0, 6)}` : dz.id,
      name: z?.name ?? 'Zone',
      zoneType,
      zoneTypeLabel: getZoneTypeLabel(zoneType),
      environmentLabel:
        z && z.environment !== 'unspecified' ? getEnvironmentDisplay(z.environment) : null,
      color: z?.color ?? getZoneDefaultColor(zoneType),
      isArchived: z?.status === 'archived',
      positionX: dz.positionX,
      positionY: dz.positionY,
      width: dz.width,
      height: dz.height,
      visualSettings: dz.visualSettings,
    };
  });

  const toPreparedNode = (
    node: TopologyNode,
    isExternalPlaceholder: boolean,
  ): PreparedExportNode => {
    const linked = node.linkedComponent;
    const visualMeta = VISUAL_NODE_TYPES[node.visualType] ?? VISUAL_NODE_TYPES.generic_custom_node;
    const linkedAccent = linked
      ? COMPONENT_TYPES[linked.component_type]?.accentColor ?? visualMeta.accentColor
      : visualMeta.accentColor;

    const rawName = linked ? node.customLabel || linked.name : node.label;
    const displayName = isExternalPlaceholder ? `${rawName} (External)` : rawName;

    // Strictly strip sensitive fields at the data layer when masked!
    const primaryIp =
      !config.privacy.hideIpAddresses && config.componentFields.showIpAddress
        ? linked?.primary_ip ?? null
        : null;
    const hostname =
      !config.privacy.hideHostnames && config.componentFields.showHostname
        ? linked?.hostname ?? null
        : null;

    const subtitle = config.componentFields.showComponentType
      ? linked
        ? getComponentTypeDisplay(linked.component_type, linked.custom_type_label)
        : visualMeta.label
      : null;

    const environmentLabel =
      config.componentFields.showEnvironment &&
      linked &&
      linked.environment !== 'unspecified'
        ? getEnvironmentDisplay(linked.environment, linked.custom_environment_label)
        : null;

    const zoneName = config.componentFields.showZone ? linked?.zone_name ?? null : null;

    return {
      id: node.id,
      displayName: config.componentFields.showName ? displayName : '',
      subtitle,
      hostname,
      primaryIp,
      environmentLabel,
      zoneName,
      componentType: linked?.component_type ?? null,
      visualType: node.visualType,
      accentColor: isExternalPlaceholder ? '#64748b' : linkedAccent,
      isArchived: linked?.status === 'archived',
      isExternalPlaceholder,
      positionX: node.positionX,
      positionY: node.positionY,
      width: node.width,
      height: node.height,
      styleData: node.styleData,
    };
  };

  const preparedNodes: PreparedExportNode[] = [
    ...scopedNodes.map((n) => toPreparedNode(n, false)),
    ...externalPlaceholderNodes.map((n) => toPreparedNode(n, true)),
  ];

  // Step 4: Build Prepared Edges with exact shared mode & Phase 4 testing semantics
  const pairBuckets = new Map<string, string[]>();
  for (const edge of scopedEdges) {
    const pairKey = [edge.sourceNodeId, edge.targetNodeId].sort().join('::');
    const bucket = pairBuckets.get(pairKey) ?? [];
    bucket.push(edge.id);
    pairBuckets.set(pairKey, bucket);
  }

  const testingStatusesUsed = new Set<string>();
  let indirectUsed = false;

  const preparedEdges: PreparedExportEdge[] = scopedEdges.map((edge) => {
    const pairKey = [edge.sourceNodeId, edge.targetNodeId].sort().join('::');
    const bucket = pairBuckets.get(pairKey) ?? [edge.id];
    const parallelIndex = bucket.indexOf(edge.id);

    const linked = edge.linkedConnection;
    const isArchived = linked?.status === 'archived';
    const testingSummary =
      edge.connectionId && connectionTestingSummaries
        ? connectionTestingSummaries[edge.connectionId] ?? null
        : null;

    const isTestingMode = config.mode === 'testing';
    const isFlowMode = config.mode === 'network_flow';

    const testingMeta =
      isTestingMode && linked && !isArchived
        ? CONNECTION_OVERALL_STATUS_META[testingSummary?.overall_status ?? 'untested']
        : null;

    if (testingMeta) {
      testingStatusesUsed.add(testingSummary?.overall_status ?? 'untested');
    }
    if (isTestingMode && testingSummary?.has_indirect_observations) {
      indirectUsed = true;
    }

    const strokeColor = testingMeta
      ? testingMeta.edgeColor
      : isArchived
        ? '#94a3b8'
        : isFlowMode && linked
          ? '#1d4ed8'
          : edge.styleData.stroke_color || '#475569';

    const strokeWidth =
      (edge.styleData.stroke_width ?? 2) + (isFlowMode ? 0.75 : testingMeta ? 0.5 : 0);

    const strokeDasharray = testingMeta
      ? testingMeta.edgeDashed
        ? '6 4'
        : null
      : isArchived && (!edge.styleData.stroke_style || edge.styleData.stroke_style === 'solid')
        ? '5 4'
        : edge.styleData.stroke_style === 'dashed'
          ? '6 4'
          : edge.styleData.stroke_style === 'dotted'
            ? '2 4'
            : null;

    let label = '';
    if (linked) {
      const baseLabel = formatModeConnectionLabel(
        linked,
        edge.label,
        {
          showName: config.connectionFields.showName,
          showProtocol: config.connectionFields.showProtocol,
          showPort: config.connectionFields.showPort,
          showStatus: false,
        },
        config.connectionFields.showProtocol || config.connectionFields.showPort,
      );
      const endpointPrefix = config.connectionFields.showEndpoints
        ? `${linked.source_component_name} → ${linked.destination_component_name}`
        : '';
      label = [endpointPrefix, baseLabel].filter(Boolean).join(' · ');
      if (isArchived) {
        label = label ? `${label} (Archived)` : 'Archived';
      }
    } else {
      label = edge.label ?? '';
    }

    const statusPill =
      (isTestingMode || config.connectionFields.showTestingStatus) && linked && !isArchived
        ? (() => {
            const st = testingSummary?.overall_status ?? 'untested';
            const meta = CONNECTION_OVERALL_STATUS_META[st];
            const palette: Record<string, { bg: string; border: string; text: string }> = {
              all_verified: { bg: '#ecfdf5', border: '#a7f3d0', text: '#047857' },
              partially_verified: { bg: '#f0fdfa', border: '#99f6e4', text: '#0f766e' },
              failed: { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c' },
              error_or_unknown: { bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
              untested: { bg: '#f1f5f9', border: '#cbd5e1', text: '#475569' },
            };
            const colors = palette[st] ?? palette.untested;
            return { label: meta.shortLabel, ...colors };
          })()
        : null;

    let latestTestCaption: string | null = null;
    if (config.connectionFields.showLatestTestMeta && testingSummary) {
      const rec = testingSummary.latest_applicable_test ?? testingSummary.latest_indirect_test;
      if (rec) {
        latestTestCaption = `${EXECUTION_METHOD_META[rec.execution_method].label} · ${rec.execution_origin} · ${formatTestAge(rec.tested_at)}`;
      }
    }

    const portDots =
      isTestingMode && testingSummary
        ? testingSummary.ports.slice(0, 5).map((p) => ({
            id: p.connection_port_id,
            label: `${p.protocol.toUpperCase()}${p.port != null ? `:${p.port}` : ''}`,
            color: PORT_STATUS_META[p.status].dotColor,
          }))
        : [];

    return {
      id: edge.id,
      sourceNodeId: edge.sourceNodeId,
      targetNodeId: edge.targetNodeId,
      edgeType: edge.edgeType,
      styleData: edge.styleData,
      strokeColor,
      strokeWidth,
      strokeDasharray,
      label,
      statusPill,
      hasIndirectMarker: Boolean(isTestingMode && testingSummary?.has_indirect_observations),
      latestTestCaption,
      portDots,
      parallelIndex,
      parallelTotal: bucket.length,
      isArchived,
      linkedConnection: linked,
      testingSummary,
    };
  });

  const preparedAnnotations: PreparedExportAnnotation[] = scopedAnnotations.map((a) => ({
    ...a,
  }));

  // Step 5: Build Dynamic Mode-Specific Legend (only includes items actually represented in export!)
  const legendItems: ExportLegendItem[] = [];
  if (config.includeLegend) {
    if (config.mode === 'testing') {
      if (testingStatusesUsed.has('all_verified')) {
        legendItems.push({ id: 'verified', label: 'Verified (Direct)', kind: 'line_solid', color: '#16a34a' });
      }
      if (testingStatusesUsed.has('partially_verified')) {
        legendItems.push({ id: 'partial', label: 'Partially Verified', kind: 'line_solid', color: '#0d9488' });
      }
      if (testingStatusesUsed.has('failed')) {
        legendItems.push({ id: 'failed', label: 'Failed (Direct)', kind: 'line_dashed', color: '#dc2626' });
      }
      if (testingStatusesUsed.has('untested')) {
        legendItems.push({ id: 'untested', label: 'Untested', kind: 'line_dashed', color: '#94a3b8' });
      }
      if (testingStatusesUsed.has('error_or_unknown')) {
        legendItems.push({ id: 'error', label: 'Error / Unknown', kind: 'line_dashed', color: '#d97706' });
      }
      if (indirectUsed) {
        legendItems.push({
          id: 'indirect',
          label: 'Indirect Observation (Not Verified)',
          kind: 'badge',
          color: '#2563eb',
        });
      }
    } else if (config.mode === 'network_flow') {
      if (preparedEdges.length > 0) {
        legendItems.push({
          id: 'flow-dir',
          label: 'Directional Connection (Source → Destination)',
          kind: 'line_solid',
          color: '#1d4ed8',
        });
      }
      if (preparedZones.length > 0) {
        legendItems.push({
          id: 'flow-zone',
          label: 'Infrastructure Zone Boundary',
          kind: 'swatch',
          color: '#64748b',
        });
      }
    } else {
      // Infrastructure View: only show component types & zone indicator present in the exported nodes
      const seenTypes = new Set<string>();
      for (const n of preparedNodes) {
        if (n.isExternalPlaceholder) continue;
        if (n.componentType && !seenTypes.has(n.componentType)) {
          seenTypes.add(n.componentType);
          const meta = COMPONENT_TYPES[n.componentType];
          legendItems.push({
            id: `ct-${n.componentType}`,
            label: meta.label,
            kind: 'swatch',
            color: meta.accentColor,
          });
        }
      }
      if (preparedZones.length > 0) {
        legendItems.push({
          id: 'infra-zone',
          label: 'Zone Container',
          kind: 'swatch',
          color: '#475569',
        });
      }
    }
    if (externalPlaceholderNodes.length > 0) {
      legendItems.push({
        id: 'external-endpoint',
        label: 'External Endpoint (Outside Export Scope)',
        kind: 'line_dashed',
        color: '#64748b',
      });
    }
  }

  // Step 6: Calculate Export Bounds accounting for zones, nodes, parallel edges, labels, annotations, and padding
  let bounds: ExportBounds;
  if (config.scope === 'current_viewport') {
    bounds = {
      minX: viewportWorldRect.x,
      minY: viewportWorldRect.y,
      maxX: viewportWorldRect.x + viewportWorldRect.width,
      maxY: viewportWorldRect.y + viewportWorldRect.height,
      width: viewportWorldRect.width,
      height: viewportWorldRect.height,
    };
  } else {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    const expand = (x1: number, y1: number, x2: number, y2: number) => {
      if (x1 < minX) minX = x1;
      if (y1 < minY) minY = y1;
      if (x2 > maxX) maxX = x2;
      if (y2 > maxY) maxY = y2;
    };

    for (const z of preparedZones) {
      expand(z.positionX, z.positionY, z.positionX + z.width, z.positionY + z.height);
    }
    for (const n of preparedNodes) {
      expand(n.positionX, n.positionY, n.positionX + n.width, n.positionY + n.height);
    }
    // Expand for parallel edge curve offsets and midpoint labels
    const nodeMap = new Map(preparedNodes.map((n) => [n.id, n]));
    for (const e of preparedEdges) {
      const src = nodeMap.get(e.sourceNodeId);
      const dst = nodeMap.get(e.targetNodeId);
      if (!src || !dst) continue;
      const midX = (src.positionX + src.width / 2 + dst.positionX + dst.width / 2) / 2;
      const midY = (src.positionY + src.height / 2 + dst.positionY + dst.height / 2) / 2;
      const extraPad = e.parallelTotal > 1 ? 56 : 24;
      expand(midX - 90, midY - extraPad, midX + 90, midY + extraPad);
    }
    for (const a of preparedAnnotations) {
      if (a.annotationType === 'freehand') {
        const pts = parseFreehandPoints(a.content);
        if (pts.length > 0) {
          for (const pt of pts) {
            expand(a.positionX + pt.x - 4, a.positionY + pt.y - 4, a.positionX + pt.x + 4, a.positionY + pt.y + 4);
          }
          continue;
        }
      }
      expand(
        a.positionX,
        a.positionY,
        a.positionX + Math.max(a.width, 80),
        a.positionY + Math.max(a.height, 28),
      );
    }

    const pad = Math.max(0, Math.min(200, config.paddingPx));
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;
    bounds = {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(360, Math.ceil(maxX - minX)),
      height: Math.max(240, Math.ceil(maxY - minY)),
    };
  }

  // Step 7: Sanitized Header Metadata (never invents OS username, never exposes masked values!)
  const sanitizedMetadata = {
    includeHeader: config.metadata.includeHeader,
    title:
      scrubMetadataText(config.metadata.title, sensitiveValues) ||
      scrubMetadataText(diagramName, sensitiveValues) ||
      'Infrastructure Topology',
    projectName: scrubMetadataText(config.metadata.projectName, sensitiveValues),
    environment: scrubMetadataText(config.metadata.environment, sensitiveValues),
    description: scrubMetadataText(config.metadata.description, sensitiveValues),
    exportDateText: config.metadata.includeExportDate ? exportDateText : null,
    preparedBy: config.privacy.hideOwner
      ? null
      : scrubMetadataText(config.metadata.preparedBy, sensitiveValues),
  };

  const headerHeight = sanitizedMetadata.includeHeader
    ? sanitizedMetadata.description
      ? 72
      : 54
    : 0;
  const legendHeight = legendItems.length > 0 ? 44 : 0;

  const totalWidth = Math.max(520, bounds.width);
  const totalHeight = headerHeight + bounds.height + legendHeight;

  const backgroundHex =
    config.format === 'jpeg'
      ? config.background === 'light_slate'
        ? '#f8fafc'
        : '#ffffff'
      : config.background === 'transparent'
        ? null
        : config.background === 'light_slate'
          ? '#f8fafc'
          : '#ffffff';

  return {
    diagramName,
    mode: config.mode,
    backgroundHex,
    bounds,
    headerHeight,
    legendHeight,
    totalWidth,
    totalHeight,
    exportDateIso,
    sanitizedMetadata,
    zones: preparedZones,
    nodes: preparedNodes,
    edges: preparedEdges,
    annotations: preparedAnnotations,
    legendItems,
    warnings,
    isEmpty: false,
    emptyReason: null,
  };
}
