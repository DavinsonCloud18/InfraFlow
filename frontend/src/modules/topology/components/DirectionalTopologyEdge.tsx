import { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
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
  const connectionLabels = useTopologyStore((s) => s.displayConfig.connectionLabels);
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
  const centeredOffset =
    parallelTotal > 1 ? (parallelIndex - (parallelTotal - 1) / 2) * offsetStep : 0;

  let edgePath = '';
  let labelX = (sourceX + targetX) / 2;
  let labelY = (sourceY + targetY) / 2;

  if (centeredOffset !== 0) {
    const dx = targetX - sourceX;
    const dy = targetY - sourceY;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    const controlX = (sourceX + targetX) / 2 + nx * centeredOffset;
    const controlY = (sourceY + targetY) / 2 + ny * centeredOffset;
    edgePath = `M ${sourceX} ${sourceY} Q ${controlX} ${controlY} ${targetX} ${targetY}`;
    labelX = 0.25 * sourceX + 0.5 * controlX + 0.25 * targetX;
    labelY = 0.25 * sourceY + 0.5 * controlY + 0.25 * targetY;
  } else if (edgeType === 'straight') {
    [edgePath, labelX, labelY] = getStraightPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
    });
  } else if (edgeType === 'default') {
    [edgePath, labelX, labelY] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    });
  } else {
    [edgePath, labelX, labelY] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: edgeType === 'step' ? 0 : 12,
    });
  }

  const displayLabel = linked
    ? formatModeConnectionLabel(
        linked,
        data?.label ?? null,
        connectionLabels,
        Boolean(data?.showPortLabels || isFlowMode),
      )
    : data?.label ?? '';

  return (
    <>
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
      {displayLabel || testingMeta ? (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className={cn(
              'nodrag nopan flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium shadow-2xs',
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
            <span>
              {displayLabel}
              {isArchived ? ' (Archived)' : ''}
            </span>
            {testingMeta ? (
              <span
                className={cn(
                  'rounded px-1 py-0.2 text-[9px] font-semibold uppercase',
                  testingMeta.badgeClass,
                )}
              >
                {testingMeta.shortLabel}
              </span>
            ) : null}
            {testingMeta && testingSummary?.has_indirect_observations ? (
              <span
                className="rounded border border-blue-200 bg-blue-50 px-1 text-[9px] font-semibold text-blue-700"
                title="Indirect observation recorded (does not mark Connection Verified)"
              >
                Indirect
              </span>
            ) : null}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
});
