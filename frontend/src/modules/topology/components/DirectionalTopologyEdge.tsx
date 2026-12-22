import { memo, useEffect, useRef, useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { ConnectionLinkSummaryDto } from '@/modules/connections/types';
import {
  CONNECTION_OVERALL_STATUS_META,
  PORT_STATUS_META,
} from '@/modules/testing/constants';
import type { ConnectionTestingSummaryDto } from '@/modules/testing/types';
import type { EdgeStyleData, EdgeType, VisualizationMode } from '@/modules/topology/types';
import { formatModeConnectionLabel } from '@/modules/topology/utils/visualization';
import { useTopologyStore } from '@/stores';
import { cn } from '@/utils/cn';

export interface TopologyFlowEdgeData extends Record<string, unknown> {
  label: string | null;
  edgeType: EdgeType;
  styleData: EdgeStyleData;
  linkedConnection: ConnectionLinkSummaryDto | null;
  showPortLabels: boolean;
  visualizationMode?: VisualizationMode;
  testingViewEnabled?: boolean;
  testingSummary?: ConnectionTestingSummaryDto | null;
  isSearchMatch?: boolean;
  parallelIndex: number;
  parallelTotal: number;
}

export type TopologyFlowEdge = Edge<TopologyFlowEdgeData, 'topologyEdge'>;

function getDashArray(style?: string | null, isArchived?: boolean): string | undefined {
  if (isArchived && (!style || style === 'solid')) return '5 4';
  if (style === 'dashed') return '6 4';
  if (style === 'dotted') return '2 4';
  return undefined;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const DirectionalTopologyEdge = memo(function DirectionalTopologyEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  selected,
  data,
}: EdgeProps<TopologyFlowEdge>) {
  const reactFlow = useReactFlow();
  const activeTool = useTopologyStore((s) => s.activeTool);
  const connectionLabels = useTopologyStore((s) => s.displayConfig.connectionLabels);
  const updateEdge = useTopologyStore((s) => s.updateEdge);
  const beginInteraction = useTopologyStore((s) => s.beginInteraction);
  const commitInteraction = useTopologyStore((s) => s.commitInteraction);

  const [isHovered, setIsHovered] = useState(false);
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isEditingLabel) {
      labelInputRef.current?.focus();
      labelInputRef.current?.select();
    }
  }, [isEditingLabel]);

  const linked = data?.linkedConnection ?? null;
  const isArchived = linked?.status === 'archived';
  const mode: VisualizationMode =
    data?.visualizationMode ?? (data?.testingViewEnabled ? 'testing' : 'infrastructure');
  const isFlowMode = mode === 'network_flow';
  const testingViewEnabled = mode === 'testing';
  const testingSummary = data?.testingSummary ?? null;
  const testingMeta =
    testingViewEnabled && linked && !isArchived
      ? CONNECTION_OVERALL_STATUS_META[testingSummary?.overall_status ?? 'untested']
      : null;

  const edgeType = data?.edgeType ?? 'smoothstep';
  const strokeColor = selected
    ? '#2563eb'
    : data?.isSearchMatch
      ? '#d97706'
      : testingMeta
        ? testingMeta.edgeColor
        : isArchived
          ? '#94a3b8'
          : isFlowMode && linked
            ? '#1d4ed8'
            : data?.styleData?.stroke_color || '#475569';
  const strokeWidth =
    (data?.styleData?.stroke_width ?? 2) +
    (selected ? 0.75 : isFlowMode ? 0.75 : testingMeta ? 0.5 : 0);
  const strokeDasharray = testingMeta
    ? testingMeta.edgeDashed
      ? '6 4'
      : undefined
    : getDashArray(data?.styleData?.stroke_style, isArchived);
  const parallelIndex = data?.parallelIndex ?? 0;
  const parallelTotal = data?.parallelTotal ?? 1;

  const offsetStep = 28;
  const parallelOffset =
    parallelTotal > 1 ? (parallelIndex - (parallelTotal - 1) / 2) * offsetStep : 0;
  const userCurveOffset = data?.styleData?.curve_offset ?? 0;
  const totalCurveOffset = parallelOffset + userCurveOffset;

  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;

  let edgePath = '';
  let baseLabelX = (sourceX + targetX) / 2;
  let baseLabelY = (sourceY + targetY) / 2;

  if (Math.abs(totalCurveOffset) > 0.5) {
    const controlX = (sourceX + targetX) / 2 + nx * totalCurveOffset;
    const controlY = (sourceY + targetY) / 2 + ny * totalCurveOffset;
    edgePath = `M ${sourceX} ${sourceY} Q ${controlX} ${controlY} ${targetX} ${targetY}`;
    baseLabelX = 0.25 * sourceX + 0.5 * controlX + 0.25 * targetX;
    baseLabelY = 0.25 * sourceY + 0.5 * controlY + 0.25 * targetY;
  } else if (edgeType === 'straight') {
    [edgePath, baseLabelX, baseLabelY] = getStraightPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
    });
  } else if (edgeType === 'default') {
    [edgePath, baseLabelX, baseLabelY] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    });
  } else {
    [edgePath, baseLabelX, baseLabelY] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: edgeType === 'step' ? 0 : 12,
    });
  }

  const labelOffsetX = data?.styleData?.label_offset_x ?? 0;
  const labelOffsetY = data?.styleData?.label_offset_y ?? 0;
  const labelX = baseLabelX + labelOffsetX;
  const labelY = baseLabelY + labelOffsetY;

  const displayLabel = linked
    ? formatModeConnectionLabel(
        linked,
        data?.label ?? null,
        connectionLabels,
        Boolean(data?.showPortLabels || isFlowMode),
      )
    : data?.label ?? '';

  // Dragging the midpoint handle moves/bends the arrow path perpendicular to source->target
  const handleMoveArrowPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (activeTool !== 'select' || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const zoom = reactFlow.getZoom() || 1;
    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const startOffset = userCurveOffset;
    let moved = false;

    beginInteraction();

    const onPointerMove = (moveEvent: PointerEvent) => {
      const deltaX = (moveEvent.clientX - startClientX) / zoom;
      const deltaY = (moveEvent.clientY - startClientY) / zoom;
      if (!moved && Math.hypot(deltaX, deltaY) < 2) return;
      moved = true;
      // Project pointer delta onto the edge's normal vector (factor 2 because midpoint of quadratic curve moves by 0.5*offset)
      const projected = (deltaX * nx + deltaY * ny) * 2;
      const nextCurveOffset = Math.round(clamp(startOffset + projected, -600, 600));
      updateEdge(
        id,
        { styleData: { curve_offset: nextCurveOffset } },
        { recordHistory: false },
      );
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (moved) commitInteraction();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  // Dragging the label pill repositions the label cleanly anywhere around the arrow
  const handleLabelPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activeTool !== 'select' || event.button !== 0 || isEditingLabel) return;
    event.stopPropagation();
    const zoom = reactFlow.getZoom() || 1;
    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const startOffX = labelOffsetX;
    const startOffY = labelOffsetY;
    let moved = false;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const deltaX = (moveEvent.clientX - startClientX) / zoom;
      const deltaY = (moveEvent.clientY - startClientY) / zoom;
      if (!moved && Math.hypot(deltaX, deltaY) < 4) return;
      if (!moved) {
        moved = true;
        beginInteraction();
      }
      updateEdge(
        id,
        {
          styleData: {
            label_offset_x: Math.round(clamp(startOffX + deltaX, -400, 400)),
            label_offset_y: Math.round(clamp(startOffY + deltaY, -400, 400)),
          },
        },
        { recordHistory: false },
      );
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (moved) commitInteraction();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const startLabelInlineEdit = (event: React.MouseEvent) => {
    if (activeTool !== 'select') return;
    event.stopPropagation();
    setDraftLabel(data?.label ?? linked?.name ?? '');
    setIsEditingLabel(true);
  };

  const commitLabelInlineEdit = () => {
    const trimmed = draftLabel.trim();
    setIsEditingLabel(false);
    const nextLabel = trimmed || null;
    if (nextLabel !== (data?.label ?? null)) {
      updateEdge(id, { label: nextLabel });
    }
  };

  return (
    <>
      <g
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <BaseEdge
          id={id}
          path={edgePath}
          markerEnd={markerEnd}
          interactionWidth={18}
          style={{
            stroke: strokeColor,
            strokeWidth,
            strokeDasharray,
          }}
        />
      </g>

      <EdgeLabelRenderer>
        {/* Draggable midpoint handle to move/bend the arrow path out of the way */}
        {(selected || isHovered) && activeTool === 'select' ? (
          <button
            type="button"
            data-testid={`edge-move-handle-${id}`}
            aria-label="Drag to move arrow path"
            title="Drag to move arrow path • Double-click to reset"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onPointerDown={handleMoveArrowPointerDown}
            onDoubleClick={(e) => {
              e.stopPropagation();
              updateEdge(id, {
                styleData: { curve_offset: 0, label_offset_x: 0, label_offset_y: 0 },
              });
            }}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${baseLabelX}px,${baseLabelY - (displayLabel || testingMeta ? 22 : 0)}px)`,
              pointerEvents: 'all',
              zIndex: 45,
            }}
            className="nodrag nopan flex h-4 w-4 cursor-grab items-center justify-center rounded-full border-2 border-blue-600 bg-card shadow-sm transition-transform hover:scale-125 active:cursor-grabbing"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
          </button>
        ) : null}

        {displayLabel || testingMeta || isEditingLabel ? (
          <div
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onPointerDown={handleLabelPointerDown}
            onDoubleClick={startLabelInlineEdit}
            title="Drag to reposition label • Double-click to edit text"
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
              zIndex: selected || isHovered || isEditingLabel ? 40 : 25,
            }}
            className={cn(
              'nodrag nopan flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium shadow-sm backdrop-blur-xs transition-shadow',
              isEditingLabel ? 'cursor-text' : 'cursor-grab active:cursor-grabbing',
              selected || isHovered ? 'shadow-md ring-2 ring-blue-500/35' : '',
              data?.isSearchMatch ? 'ring-2 ring-amber-400' : '',
              testingMeta && testingSummary?.has_indirect_observations
                ? 'border-blue-500 bg-card/95 ring-1 ring-blue-300 dark:ring-blue-500/40'
                : isArchived
                  ? 'border-border bg-muted/95 text-muted-foreground'
                  : isFlowMode && linked
                    ? 'border-blue-400 bg-blue-50/95 font-mono font-semibold text-blue-900 dark:bg-slate-900/95 dark:text-blue-300'
                    : linked
                      ? 'border-blue-200 bg-card/95 font-mono text-foreground'
                      : 'border-border bg-card/95 text-foreground',
            )}
          >
            {testingMeta && testingSummary && testingSummary.ports.length > 0 ? (
              <span className="inline-flex items-center gap-0.5" aria-label="Per-port test status">
                {testingSummary.ports.slice(0, 4).map((p) => (
                  <span
                    key={p.connection_port_id}
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: PORT_STATUS_META[p.status].dotColor }}
                    title={`${p.protocol.toUpperCase()}${p.port != null ? `:${p.port}` : ''} — ${PORT_STATUS_META[p.status].label}`}
                  />
                ))}
              </span>
            ) : null}

            {isEditingLabel ? (
              <input
                ref={labelInputRef}
                data-testid="inline-edge-label-input"
                aria-label="Edit arrow label"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                onBlur={commitLabelInlineEdit}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitLabelInlineEdit();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setIsEditingLabel(false);
                  }
                }}
                className="w-28 rounded border border-blue-500 bg-background px-1 py-0.5 text-[11px] font-medium text-foreground outline-none"
              />
            ) : (
              <span>
                {displayLabel}
                {isArchived ? ' (Archived)' : ''}
              </span>
            )}

            {testingMeta && !isEditingLabel ? (
              <span
                className={cn(
                  'rounded px-1 py-0.2 text-[9px] font-semibold uppercase',
                  testingMeta.badgeClass,
                )}
              >
                {testingMeta.label}
              </span>
            ) : null}
            {testingMeta && testingSummary?.has_indirect_observations && !isEditingLabel ? (
              <span
                className="rounded border border-blue-200 bg-blue-50 px-1 py-0.2 text-[9px] font-semibold text-blue-700"
                title="Local host indirect observations exist"
              >
                Indirect
              </span>
            ) : null}
          </div>
        ) : null}
      </EdgeLabelRenderer>
    </>
  );
});
