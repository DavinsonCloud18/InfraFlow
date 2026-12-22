import { forwardRef } from 'react';
import type {
  ExportConfig,
  PdfLayoutPlan,
  PreparedExportAnnotation,
  PreparedExportEdge,
  PreparedExportNode,
  PreparedExportScene,
} from '@/modules/export/types';

interface ExportDiagramSvgProps {
  scene: PreparedExportScene;
  zoneFields: ExportConfig['zoneFields'];
  pdfPreviewPlan?: PdfLayoutPlan | null;
  className?: string;
}

const FONT_SANS = 'Segoe UI, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
const FONT_MONO = 'Consolas, ui-monospace, SFMono-Regular, Menlo, monospace';

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1))}…`;
}

function computeEdgeGeometry(
  edge: PreparedExportEdge,
  src: PreparedExportNode,
  dst: PreparedExportNode,
): { path: string; labelX: number; labelY: number } {
  const srcCx = src.positionX + src.width / 2;
  const srcCy = src.positionY + src.height / 2;
  const dstCx = dst.positionX + dst.width / 2;
  const dstCy = dst.positionY + dst.height / 2;

  const dx = dstCx - srcCx;
  const dy = dstCy - srcCy;

  // Choose clean side anchors based on relative orientation
  let sx = srcCx;
  let sy = srcCy;
  let tx = dstCx;
  let ty = dstCy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) {
      sx = src.positionX + src.width;
      tx = dst.positionX;
    } else {
      sx = src.positionX;
      tx = dst.positionX + dst.width;
    }
  } else if (dy >= 0) {
    sy = src.positionY + src.height;
    ty = dst.positionY;
  } else {
    sy = src.positionY;
    ty = dst.positionY + dst.height;
  }

  const offsetStep = 30;
  const centeredOffset =
    edge.parallelTotal > 1
      ? (edge.parallelIndex - (edge.parallelTotal - 1) / 2) * offsetStep
      : 0;

  if (centeredOffset !== 0) {
    const vx = tx - sx;
    const vy = ty - sy;
    const len = Math.hypot(vx, vy) || 1;
    const nx = -vy / len;
    const ny = vx / len;
    const cx = (sx + tx) / 2 + nx * centeredOffset;
    const cy = (sy + ty) / 2 + ny * centeredOffset;
    return {
      path: `M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`,
      labelX: 0.25 * sx + 0.5 * cx + 0.25 * tx,
      labelY: 0.25 * sy + 0.5 * cy + 0.25 * ty,
    };
  }

  if (edge.edgeType === 'straight') {
    return {
      path: `M ${sx} ${sy} L ${tx} ${ty}`,
      labelX: (sx + tx) / 2,
      labelY: (sy + ty) / 2,
    };
  }

  if (edge.edgeType === 'default') {
    const midX = (sx + tx) / 2;
    return {
      path: `M ${sx} ${sy} C ${midX} ${sy}, ${midX} ${ty}, ${tx} ${ty}`,
      labelX: (sx + tx) / 2,
      labelY: (sy + ty) / 2,
    };
  }

  // Orthogonal smoothstep / step routing
  if (Math.abs(dx) >= Math.abs(dy)) {
    const midX = (sx + tx) / 2;
    return {
      path: `M ${sx} ${sy} L ${midX} ${sy} L ${midX} ${ty} L ${tx} ${ty}`,
      labelX: midX,
      labelY: (sy + ty) / 2,
    };
  }
  const midY = (sy + ty) / 2;
  return {
    path: `M ${sx} ${sy} L ${sx} ${midY} L ${tx} ${midY} L ${tx} ${ty}`,
    labelX: (sx + tx) / 2,
    labelY: midY,
  };
}

function renderAnnotationSvg(annotation: PreparedExportAnnotation) {
  const stroke = annotation.styleData.stroke_color || '#475569';
  const fill = annotation.styleData.fill_color || 'transparent';
  const textColor = annotation.styleData.text_color || '#0f172a';
  const strokeWidth = annotation.styleData.stroke_width ?? 2;
  const fontSize = annotation.styleData.font_size ?? 13;
  const opacity = annotation.styleData.opacity ?? 1;

  if (annotation.annotationType === 'rectangle') {
    return (
      <rect
        key={annotation.id}
        x={annotation.positionX}
        y={annotation.positionY}
        width={Math.max(10, annotation.width)}
        height={Math.max(10, annotation.height)}
        rx={6}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        opacity={opacity}
      />
    );
  }

  if (annotation.annotationType === 'ellipse') {
    return (
      <ellipse
        key={annotation.id}
        cx={annotation.positionX + annotation.width / 2}
        cy={annotation.positionY + annotation.height / 2}
        rx={Math.max(5, annotation.width / 2)}
        ry={Math.max(5, annotation.height / 2)}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        opacity={opacity}
      />
    );
  }

  if (annotation.annotationType === 'freehand') {
    let pts: { x: number; y: number }[] = [];
    try {
      const parsed = JSON.parse(annotation.content) as unknown;
      if (Array.isArray(parsed)) {
        pts = parsed.filter(
          (p): p is { x: number; y: number } =>
            Boolean(p) &&
            typeof (p as { x?: unknown }).x === 'number' &&
            typeof (p as { y?: unknown }).y === 'number',
        );
      }
    } catch {
      pts = [];
    }
    if (pts.length < 2) return null;
    const pointsAttr = pts
      .map((p) => `${annotation.positionX + p.x},${annotation.positionY + p.y}`)
      .join(' ');
    return (
      <polyline
        key={annotation.id}
        points={pointsAttr}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={opacity}
      />
    );
  }

  // Text annotation (safe plain-text lines, zero raw HTML injection)
  const lines = (annotation.content || '').split('\n');
  return (
    <g key={annotation.id} opacity={opacity}>
      {lines.map((line, i) => (
        <text
          key={`${annotation.id}-line-${i}`}
          x={annotation.positionX + 4}
          y={annotation.positionY + fontSize + i * (fontSize + 4)}
          fill={textColor}
          fontSize={fontSize}
          fontFamily={FONT_SANS}
          fontWeight={500}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

function getComponentBadgeCode(node: PreparedExportNode): string {
  if (node.isExternalPlaceholder) return 'EXT';
  switch (node.componentType) {
    case 'application_server':
      return 'APP';
    case 'web_server':
      return 'WEB';
    case 'database_server':
      return 'DB';
    case 'load_balancer':
      return 'LB';
    case 'firewall':
      return 'FW';
    case 'router':
      return 'RTR';
    case 'switch':
      return 'SW';
    case 'reverse_proxy':
      return 'PRX';
    case 'cache_server':
      return 'CCH';
    case 'monitoring_server':
      return 'MON';
    case 'external_service':
      return 'EXT';
    default:
      return 'SRV';
  }
}

export const ExportDiagramSvg = forwardRef<SVGSVGElement, ExportDiagramSvgProps>(
  function ExportDiagramSvg({ scene, zoneFields, pdfPreviewPlan, className }, ref) {
    const nodeMap = new Map(scene.nodes.map((n) => [n.id, n]));
    const modeLabel =
      scene.mode === 'testing'
        ? 'Testing View'
        : scene.mode === 'network_flow'
          ? 'Network Flow View'
          : 'Infrastructure View';

    // Collect distinct arrow colors for crisp SVG <marker> definitions
    const arrowColors = Array.from(new Set(scene.edges.map((e) => e.strokeColor)));
    const markerIdFor = (color: string) => `export-arrow-${color.replace(/[^a-zA-Z0-9]/g, '')}`;

    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={scene.totalWidth}
        height={scene.totalHeight}
        viewBox={`0 0 ${scene.totalWidth} ${scene.totalHeight}`}
        className={className}
        data-testid="export-diagram-svg"
      >
        <defs>
          {arrowColors.map((color) => (
            <marker
              key={color}
              id={markerIdFor(color)}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill={color} />
            </marker>
          ))}
          <clipPath id="export-diagram-content-clip">
            <rect
              x={0}
              y={scene.headerHeight}
              width={scene.totalWidth}
              height={scene.bounds.height}
            />
          </clipPath>
        </defs>

        {/* Background */}
        {scene.backgroundHex ? (
          <rect
            x={0}
            y={0}
            width={scene.totalWidth}
            height={scene.totalHeight}
            fill={scene.backgroundHex}
          />
        ) : null}

        {/* Optional Document Metadata Header */}
        {scene.sanitizedMetadata.includeHeader && scene.headerHeight > 0 ? (
          <g data-testid="export-header">
            <rect
              x={0}
              y={0}
              width={scene.totalWidth}
              height={scene.headerHeight}
              fill="#f8fafc"
            />
            <line
              x1={0}
              y1={scene.headerHeight}
              x2={scene.totalWidth}
              y2={scene.headerHeight}
              stroke="#e2e8f0"
              strokeWidth={1}
            />
            <text
              x={20}
              y={24}
              fill="#0f172a"
              fontSize={16}
              fontWeight={700}
              fontFamily={FONT_SANS}
            >
              {scene.sanitizedMetadata.title}
            </text>
            <text
              x={20}
              y={42}
              fill="#475569"
              fontSize={11}
              fontFamily={FONT_SANS}
            >
              {[
                modeLabel,
                scene.sanitizedMetadata.projectName,
                scene.sanitizedMetadata.environment,
                scene.sanitizedMetadata.preparedBy
                  ? `Prepared by: ${scene.sanitizedMetadata.preparedBy}`
                  : null,
              ]
                .filter(Boolean)
                .join('  •  ')}
            </text>
            {scene.sanitizedMetadata.description ? (
              <text
                x={20}
                y={60}
                fill="#64748b"
                fontSize={10.5}
                fontFamily={FONT_SANS}
              >
                {truncateText(scene.sanitizedMetadata.description, 120)}
              </text>
            ) : null}
            {scene.sanitizedMetadata.exportDateText ? (
              <text
                x={scene.totalWidth - 20}
                y={24}
                textAnchor="end"
                fill="#64748b"
                fontSize={11}
                fontFamily={FONT_MONO}
              >
                Exported: {scene.sanitizedMetadata.exportDateText}
              </text>
            ) : null}
          </g>
        ) : null}

        {/* Main Diagram World Canvas */}
        <g clipPath="url(#export-diagram-content-clip)">
          <g
            transform={`translate(${-scene.bounds.minX}, ${scene.headerHeight - scene.bounds.minY})`}
          >
            {/* Layer 1: Zone Containers */}
            {scene.zones.map((z) => {
              const borderColor = z.isArchived ? '#94a3b8' : z.color;
              const opacity = z.visualSettings.opacity ?? 0.1;
              const dash =
                z.visualSettings.border_style === 'dashed' || z.isArchived
                  ? '6 4'
                  : z.visualSettings.border_style === 'dotted'
                    ? '2 4'
                    : undefined;

              return (
                <g key={z.id} data-testid={`export-zone-${z.id}`}>
                  {zoneFields.showBoundaries ? (
                    <>
                      <rect
                        x={z.positionX}
                        y={z.positionY}
                        width={z.width}
                        height={z.height}
                        rx={12}
                        fill={borderColor}
                        fillOpacity={opacity}
                        stroke={borderColor}
                        strokeWidth={2}
                        strokeDasharray={dash}
                      />
                      <rect
                        x={z.positionX}
                        y={z.positionY}
                        width={z.width}
                        height={28}
                        rx={10}
                        fill={borderColor}
                        fillOpacity={0.14}
                      />
                    </>
                  ) : null}
                  <circle cx={z.positionX + 14} cy={z.positionY + 14} r={4.5} fill={borderColor} />
                  {zoneFields.showName ? (
                    <text
                      x={z.positionX + 25}
                      y={z.positionY + 18}
                      fill="#1e293b"
                      fontSize={12}
                      fontWeight={700}
                      fontFamily={FONT_SANS}
                    >
                      {z.name}
                      {z.isArchived ? ' (Archived)' : ''}
                    </text>
                  ) : null}
                  {zoneFields.showZoneType || (zoneFields.showEnvironment && z.environmentLabel) ? (
                    <text
                      x={z.positionX + z.width - 12}
                      y={z.positionY + 18}
                      textAnchor="end"
                      fill="#475569"
                      fontSize={10}
                      fontWeight={600}
                      fontFamily={FONT_SANS}
                    >
                      {[
                        zoneFields.showZoneType ? z.zoneTypeLabel : null,
                        zoneFields.showEnvironment ? z.environmentLabel : null,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </text>
                  ) : null}
                </g>
              );
            })}

            {/* Layer 2: Directional Edge Paths (drawn behind nodes) */}
            {scene.edges.map((edge) => {
              const src = nodeMap.get(edge.sourceNodeId);
              const dst = nodeMap.get(edge.targetNodeId);
              if (!src || !dst) return null;

              const { path } = computeEdgeGeometry(edge, src, dst);
              return (
                <g key={edge.id} data-testid={`export-edge-${edge.id}`}>
                  <path
                    d={path}
                    fill="none"
                    stroke={edge.strokeColor}
                    strokeWidth={edge.strokeWidth}
                    strokeDasharray={edge.strokeDasharray ?? undefined}
                    markerEnd={`url(#${markerIdFor(edge.strokeColor)})`}
                  />
                </g>
              );
            })}

            {/* Layer 3: Infrastructure Component Nodes */}
            {scene.nodes.map((node) => {
              const useNeutralBorder = scene.mode !== 'infrastructure';
              const borderColor = node.isExternalPlaceholder
                ? '#64748b'
                : node.styleData.border_color ||
                  (node.isArchived ? '#94a3b8' : useNeutralBorder ? '#cbd5e1' : node.accentColor);
              const bgColor = node.isExternalPlaceholder
                ? '#f8fafc'
                : node.styleData.background_color || (node.isArchived ? '#f8fafc' : '#ffffff');
              const dash =
                node.isExternalPlaceholder ||
                node.isArchived ||
                node.styleData.border_style === 'dashed'
                  ? '6 4'
                  : undefined;

              const detailLine = [node.primaryIp, node.environmentLabel, node.zoneName]
                .filter(Boolean)
                .join(' • ');
              const badgeCode = getComponentBadgeCode(node);
              const maxTextChars = Math.max(14, Math.floor((node.width - 54) / 6.2));

              let lineY = node.positionY + 23;

              return (
                <g key={node.id} data-testid={`export-node-${node.id}`}>
                  <rect
                    x={node.positionX}
                    y={node.positionY}
                    width={node.width}
                    height={node.height}
                    rx={8}
                    fill={bgColor}
                    stroke={borderColor}
                    strokeWidth={2}
                    strokeDasharray={dash}
                  />
                  {/* Icon badge */}
                  <rect
                    x={node.positionX + 10}
                    y={node.positionY + Math.max(10, (node.height - 28) / 2)}
                    width={30}
                    height={28}
                    rx={6}
                    fill={node.accentColor}
                    fillOpacity={0.14}
                  />
                  <text
                    x={node.positionX + 25}
                    y={node.positionY + Math.max(10, (node.height - 28) / 2) + 18}
                    textAnchor="middle"
                    fill={node.accentColor}
                    fontSize={9}
                    fontWeight={700}
                    fontFamily={FONT_MONO}
                  >
                    {badgeCode}
                  </text>

                  {node.displayName ? (
                    <text
                      x={node.positionX + 48}
                      y={lineY}
                      fill="#0f172a"
                      fontSize={12}
                      fontWeight={700}
                      fontFamily={FONT_SANS}
                    >
                      {truncateText(
                        `${node.displayName}${node.isArchived ? ' (Archived)' : ''}`,
                        maxTextChars,
                      )}
                    </text>
                  ) : null}

                  {node.subtitle ? (
                    <text
                      x={node.positionX + 48}
                      y={(lineY += 14)}
                      fill="#64748b"
                      fontSize={10}
                      fontFamily={FONT_SANS}
                    >
                      {truncateText(node.subtitle, maxTextChars + 4)}
                    </text>
                  ) : null}

                  {node.hostname ? (
                    <text
                      x={node.positionX + 48}
                      y={(lineY += 13)}
                      fill="#475569"
                      fontSize={9.5}
                      fontFamily={FONT_MONO}
                    >
                      {truncateText(node.hostname, maxTextChars + 4)}
                    </text>
                  ) : null}

                  {detailLine ? (
                    <text
                      x={node.positionX + 48}
                      y={(lineY += 13)}
                      fill="#334155"
                      fontSize={9.5}
                      fontFamily={FONT_MONO}
                    >
                      {truncateText(detailLine, maxTextChars + 6)}
                    </text>
                  ) : null}
                </g>
              );
            })}

            {/* Layer 4: Edge Label Pills (drawn above nodes so labels are never clipped) */}
            {scene.edges.map((edge) => {
              const src = nodeMap.get(edge.sourceNodeId);
              const dst = nodeMap.get(edge.targetNodeId);
              if (!src || !dst) return null;

              const { labelX, labelY } = computeEdgeGeometry(edge, src, dst);
              const badgeText = edge.statusPill ? ` [${edge.statusPill.label}]` : '';
              const indirectText = edge.hasIndirectMarker ? ' (Indirect)' : '';
              const fullText = `${edge.label}${badgeText}${indirectText}`.trim();
              if (!fullText && edge.portDots.length === 0) return null;

              const dotsWidth = edge.portDots.length > 0 ? edge.portDots.length * 9 + 6 : 0;
              const pillWidth = Math.max(
                64,
                Math.min(240, fullText.length * 6.0 + 18 + dotsWidth),
              );
              const pillHeight = edge.latestTestCaption ? 32 : 21;

              return (
                <g
                  key={`${edge.id}-label`}
                  transform={`translate(${labelX - pillWidth / 2}, ${labelY - pillHeight / 2})`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={pillWidth}
                    height={pillHeight}
                    rx={5}
                    fill="#ffffff"
                    fillOpacity={0.96}
                    stroke={
                      edge.hasIndirectMarker
                        ? '#2563eb'
                        : edge.statusPill
                          ? edge.statusPill.border
                          : '#cbd5e1'
                    }
                    strokeWidth={edge.hasIndirectMarker ? 1.75 : 1}
                  />
                  {edge.portDots.map((dot, idx) => (
                    <circle key={dot.id} cx={9 + idx * 9} cy={10.5} r={3} fill={dot.color} />
                  ))}
                  <text
                    x={dotsWidth > 0 ? 8 + dotsWidth : pillWidth / 2}
                    y={14}
                    textAnchor={dotsWidth > 0 ? 'start' : 'middle'}
                    fill={edge.statusPill ? edge.statusPill.text : '#1e293b'}
                    fontSize={10}
                    fontWeight={600}
                    fontFamily={FONT_MONO}
                  >
                    {truncateText(fullText, 32)}
                  </text>
                  {edge.latestTestCaption ? (
                    <text
                      x={pillWidth / 2}
                      y={26.5}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize={8}
                      fontFamily={FONT_SANS}
                    >
                      {truncateText(edge.latestTestCaption, 36)}
                    </text>
                  ) : null}
                </g>
              );
            })}

            {/* Layer 5: Annotations */}
            {[...scene.annotations]
              .sort((a, b) => a.zIndex - b.zIndex)
              .map((annotation) => renderAnnotationSvg(annotation))}
          </g>
        </g>

        {/* Optional Dynamic Mode-Specific Legend */}
        {scene.legendItems.length > 0 && scene.legendHeight > 0 ? (
          <g
            data-testid="export-legend"
            transform={`translate(0, ${scene.headerHeight + scene.bounds.height})`}
          >
            <rect
              x={0}
              y={0}
              width={scene.totalWidth}
              height={scene.legendHeight}
              fill="#f8fafc"
            />
            <line
              x1={0}
              y1={0}
              x2={scene.totalWidth}
              y2={0}
              stroke="#e2e8f0"
              strokeWidth={1}
            />
            <text
              x={20}
              y={26}
              fill="#334155"
              fontSize={11}
              fontWeight={700}
              fontFamily={FONT_SANS}
            >
              Legend:
            </text>
            {(() => {
              let cursorX = 76;
              return scene.legendItems.map((item) => {
                const startX = cursorX;
                const itemWidth = Math.max(85, item.label.length * 6.2 + 34);
                cursorX += itemWidth;
                return (
                  <g key={item.id} transform={`translate(${startX}, 15)`}>
                    {item.kind === 'line_solid' ? (
                      <line
                        x1={0}
                        y1={7}
                        x2={18}
                        y2={7}
                        stroke={item.color}
                        strokeWidth={2.5}
                      />
                    ) : item.kind === 'line_dashed' ? (
                      <line
                        x1={0}
                        y1={7}
                        x2={18}
                        y2={7}
                        stroke={item.color}
                        strokeWidth={2.5}
                        strokeDasharray="5 3"
                      />
                    ) : item.kind === 'badge' ? (
                      <rect
                        x={2}
                        y={1}
                        width={14}
                        height={12}
                        rx={3}
                        fill="#eff6ff"
                        stroke={item.color}
                        strokeWidth={1.75}
                      />
                    ) : (
                      <rect x={2} y={1} width={14} height={12} rx={3} fill={item.color} />
                    )}
                    <text
                      x={24}
                      y={11}
                      fill="#334155"
                      fontSize={10.5}
                      fontFamily={FONT_SANS}
                    >
                      {item.label}
                    </text>
                  </g>
                );
              });
            })()}
          </g>
        ) : null}

        {/* Optional Print Preview Page Grid Overlay (UI preview ONLY — omitted in actual file exports) */}
        {pdfPreviewPlan && pdfPreviewPlan.tiles.length > 1 ? (
          <g data-testid="pdf-multipage-preview-overlay" pointerEvents="none">
            {pdfPreviewPlan.tiles.map((tile) => (
              <g key={tile.pageIndex}>
                <rect
                  x={tile.srcX}
                  y={tile.srcY}
                  width={tile.srcWidth}
                  height={tile.srcHeight}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={2}
                  strokeDasharray="8 5"
                  opacity={0.7}
                />
                <rect
                  x={tile.srcX + 8}
                  y={tile.srcY + 8}
                  width={76}
                  height={20}
                  rx={4}
                  fill="#2563eb"
                  opacity={0.85}
                />
                <text
                  x={tile.srcX + 46}
                  y={tile.srcY + 21}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={10}
                  fontWeight={700}
                  fontFamily={FONT_SANS}
                >
                  Page {tile.pageIndex + 1}/{pdfPreviewPlan.tiles.length}
                </text>
              </g>
            ))}
          </g>
        ) : null}
      </svg>
    );
  },
);
