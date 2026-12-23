import { memo } from 'react';
import { NodeResizer, type Node, type NodeProps } from '@xyflow/react';
import { getEnvironmentDisplay } from '@/modules/inventory/constants';
import { getZoneDefaultColor, getZoneTypeLabel } from '@/modules/zones/constants';
import type { ZoneLinkSummaryDto } from '@/modules/zones/types';
import type { ZoneVisualSettings } from '@/modules/topology/types';
import { useTopologyStore } from '@/stores';
import { cn } from '@/utils/cn';

export interface TopologyZoneFlowNodeData extends Record<string, unknown> {
  diagramZoneId: string;
  zoneId: string;
  visualSettings: ZoneVisualSettings;
  linkedZone: ZoneLinkSummaryDto | null;
  isSearchMatch?: boolean;
}

export type TopologyZoneFlowNode = Node<TopologyZoneFlowNodeData, 'topologyZone'>;

export const ZoneContainerNode = memo(function ZoneContainerNode({
  data,
  selected,
}: NodeProps<TopologyZoneFlowNode>) {
  const activeTool = useTopologyStore((s) => s.activeTool);
  const zoneDisplay = useTopologyStore((s) => s.displayConfig.zoneDisplay);
  const beginInteraction = useTopologyStore((s) => s.beginInteraction);
  const commitInteraction = useTopologyStore((s) => s.commitInteraction);
  const updateDiagramZonesGeometryTransient = useTopologyStore(
    (s) => s.updateDiagramZonesGeometryTransient,
  );

  const zone = data.linkedZone;
  const rawColor = zone?.color ?? (zone ? getZoneDefaultColor(zone.zone_type) : '#475569');
  const baseColor = zoneDisplay.showColor ? rawColor : '#64748b';
  const isArchived = zone?.status === 'archived';
  const borderStyle = data.visualSettings.border_style || (isArchived ? 'dashed' : 'solid');
  const opacity = data.visualSettings.opacity ?? 0.1;

  return (
    <div
      data-testid={`diagram-zone-${data.diagramZoneId}`}
      className={cn(
        'relative h-full w-full rounded-xl transition-shadow',
        zoneDisplay.showBoundaries ? 'border-2' : 'border border-transparent',
        selected ? 'ring-2 ring-blue-500/40 shadow-sm' : '',
        data.isSearchMatch ? 'ring-2 ring-amber-400' : '',
      )}
      style={{
        borderColor: zoneDisplay.showBoundaries
          ? isArchived
            ? '#94a3b8'
            : baseColor
          : 'transparent',
        borderStyle,
        backgroundColor: zoneDisplay.showBoundaries
          ? `${isArchived ? '#94a3b8' : baseColor}${Math.round(opacity * 255)
              .toString(16)
              .padStart(2, '0')}`
          : 'transparent',
      }}
    >
      <NodeResizer
        isVisible={Boolean(selected) && activeTool === 'select'}
        minWidth={180}
        minHeight={120}
        lineClassName="border-blue-500"
        handleClassName="h-2.5 w-2.5 rounded-xs border border-white bg-blue-600"
        onResizeStart={() => beginInteraction()}
        onResize={(_event, params) => {
          updateDiagramZonesGeometryTransient([
            {
              id: data.diagramZoneId,
              positionX: Math.round(params.x * 100) / 100,
              positionY: Math.round(params.y * 100) / 100,
              width: Math.round(params.width * 100) / 100,
              height: Math.round(params.height * 100) / 100,
            },
          ]);
        }}
        onResizeEnd={() => commitInteraction()}
      />

      <div
        className="flex items-center justify-between gap-2 rounded-t-[10px] border-b px-3 py-1.5"
        style={{
          borderColor: zoneDisplay.showBoundaries
            ? `${isArchived ? '#94a3b8' : baseColor}40`
            : 'transparent',
          backgroundColor: zoneDisplay.showBoundaries
            ? `${isArchived ? '#94a3b8' : baseColor}18`
            : 'rgba(255,255,255,0.75)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          {zoneDisplay.showColor ? (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: isArchived ? '#64748b' : baseColor }}
            />
          ) : null}
          {zoneDisplay.showName ? (
            <span className="truncate text-xs font-semibold text-foreground">
              {zone?.name ?? 'Zone'}
            </span>
          ) : null}
          {zone && zoneDisplay.showType ? (
            <span className="shrink-0 rounded bg-card/80 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {getZoneTypeLabel(zone.zone_type)}
            </span>
          ) : null}
          {isArchived ? (
            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-800">
              Archived
            </span>
          ) : null}
          {data.visualSettings.group_id ? (
            <span className="shrink-0 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-indigo-700">
              Grouped
            </span>
          ) : null}
        </div>
        {zone && zoneDisplay.showEnvironment && zone.environment !== 'unspecified' ? (
          <span className="shrink-0 rounded bg-card/75 px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {getEnvironmentDisplay(zone.environment)}
          </span>
        ) : null}
      </div>
    </div>
  );
});
