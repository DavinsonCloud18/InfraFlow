import { memo, useEffect, useRef, useState } from 'react';
import { Handle, NodeResizer, Position, type Node, type NodeProps } from '@xyflow/react';
import { Boxes, Cpu, Globe, Server, SquareDashed } from 'lucide-react';
import { ComponentTypeIcon } from '@/modules/inventory/components/ComponentTypeIcon';
import {
  COMPONENT_TYPES,
  getComponentTypeDisplay,
  getEnvironmentDisplay,
} from '@/modules/inventory/constants';
import type { ComponentLinkSummaryDto } from '@/modules/inventory/types';
import { VISUAL_NODE_TYPES } from '@/modules/topology/constants';
import type { NodeStyleData, VisualNodeType } from '@/modules/topology/types';
import { isDarkThemeActive, usePreferencesStore } from '@/stores/usePreferencesStore';
import { useTopologyStore } from '@/stores';
import { cn } from '@/utils/cn';

export interface TopologyFlowNodeData extends Record<string, unknown> {
  label: string;
  customLabel: string | null;
  visualType: VisualNodeType;
  styleData: NodeStyleData;
  linkedComponent: ComponentLinkSummaryDto | null;
  isSearchMatch?: boolean;
}

export type TopologyFlowNode = Node<TopologyFlowNodeData, 'topologyNode'>;

function VisualNodeTypeIcon({ visualType, color }: { visualType: VisualNodeType; color: string }) {
  const props = { className: 'h-4 w-4 shrink-0', style: { color }, 'aria-hidden': true as const };
  switch (visualType) {
    case 'generic_server':
      return <Server {...props} />;
    case 'generic_device':
      return <Cpu {...props} />;
    case 'generic_service':
      return <Boxes {...props} />;
    case 'generic_external_entity':
      return <Globe {...props} />;
    case 'generic_custom_node':
      return <SquareDashed {...props} />;
  }
}

export const CustomTopologyNode = memo(function CustomTopologyNode({
  id,
  data,
  selected,
}: NodeProps<TopologyFlowNode>) {
  const activeTool = useTopologyStore((s) => s.activeTool);
  const visualizationMode = useTopologyStore((s) => s.visualizationMode);
  const componentLabels = useTopologyStore((s) => s.displayConfig.componentLabels);
  const theme = usePreferencesStore((s) => s.theme);
  const isNightMode = isDarkThemeActive(theme);
  const beginInteraction = useTopologyStore((s) => s.beginInteraction);
  const commitInteraction = useTopologyStore((s) => s.commitInteraction);
  const updateNode = useTopologyStore((s) => s.updateNode);
  const updateNodesGeometryTransient = useTopologyStore((s) => s.updateNodesGeometryTransient);

  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isEditingLabel) {
      labelInputRef.current?.focus();
      labelInputRef.current?.select();
    }
  }, [isEditingLabel]);

  const linked = data.linkedComponent;
  const visualMeta = VISUAL_NODE_TYPES[data.visualType] ?? VISUAL_NODE_TYPES.generic_custom_node;
  const linkedAccent = linked
    ? COMPONENT_TYPES[linked.component_type]?.accentColor ?? visualMeta.accentColor
    : visualMeta.accentColor;

  // Use neutral border emphasis in Network Flow & Testing modes so edge colors remain unambiguous (Phase 6 Section 8.4)
  const useNeutralBorder = visualizationMode !== 'infrastructure';
  const isArchived = linked?.status === 'archived';
  const displayName = linked ? data.customLabel || linked.name : data.label;
  const subtitle = linked
    ? getComponentTypeDisplay(linked.component_type, linked.custom_type_label)
    : visualMeta.label;

  const hasCustomBg = Boolean(data.styleData.background_color);
  const isDarkSurface = isNightMode && !hasCustomBg;
  const bgColor =
    data.styleData.background_color ||
    (isNightMode
      ? isArchived
        ? '#111827'
        : '#1e293b'
      : isArchived
        ? '#f8fafc'
        : visualMeta.defaultBackground);
  const borderColor =
    data.styleData.border_color ||
    (isArchived
      ? '#64748b'
      : useNeutralBorder
        ? isNightMode
          ? '#475569'
          : '#cbd5e1'
        : linkedAccent);
  const rawTextColor = data.styleData.text_color;
  const isDefaultDarkInk = !rawTextColor || rawTextColor.toLowerCase() === '#0f172a';
  const textColor =
    isDarkSurface && isDefaultDarkInk ? '#f1f5f9' : rawTextColor || visualMeta.defaultText;
  const isGrouped = Boolean(data.styleData.group_id);
  const borderStyle = data.styleData.border_style || (isArchived ? 'dashed' : 'solid');
  const showHandles = selected || activeTool === 'connect';

  const startInlineEdit = (event: React.MouseEvent) => {
    if (activeTool !== 'select') return;
    event.stopPropagation();
    setDraftLabel(displayName);
    setIsEditingLabel(true);
  };

  const commitInlineEdit = () => {
    const trimmed = draftLabel.trim();
    setIsEditingLabel(false);
    if (linked) {
      const nextCustom = trimmed && trimmed !== linked.name ? trimmed : null;
      if (nextCustom !== data.customLabel) {
        updateNode(id, { customLabel: nextCustom });
      }
    } else if (trimmed && trimmed !== data.label) {
      updateNode(id, { label: trimmed });
    }
  };

  return (
    <div
      data-testid={`topology-node-${id}`}
      className={cn(
        'group relative flex h-full w-full flex-col justify-center rounded-lg border-2 px-3 py-2 shadow-xs transition-shadow',
        selected ? 'ring-2 ring-blue-500/40 shadow-md' : 'hover:shadow-sm',
        data.isSearchMatch ? 'ring-2 ring-amber-400' : '',
        isArchived ? 'opacity-85' : '',
      )}
      style={{
        backgroundColor: bgColor,
        borderColor,
        borderStyle,
        color: textColor,
      }}
    >
      <NodeResizer
        isVisible={Boolean(selected) && activeTool === 'select'}
        minWidth={100}
        minHeight={52}
        lineClassName="border-blue-500"
        handleClassName="h-2.5 w-2.5 rounded-xs border border-white bg-blue-600"
        onResizeStart={() => beginInteraction()}
        onResize={(_event, params) => {
          updateNodesGeometryTransient([
            {
              id,
              positionX: Math.round(params.x * 100) / 100,
              positionY: Math.round(params.y * 100) / 100,
              width: Math.round(params.width * 100) / 100,
              height: Math.round(params.height * 100) / 100,
            },
          ]);
        }}
        onResizeEnd={() => commitInteraction()}
      />

      <div className="flex items-center gap-2 overflow-hidden">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
          style={{ backgroundColor: `${linkedAccent}18` }}
        >
          {linked ? (
            <ComponentTypeIcon type={linked.component_type} />
          ) : (
            <VisualNodeTypeIcon visualType={data.visualType} color={visualMeta.accentColor} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          {componentLabels.showName ? (
            <div className="flex items-center gap-1.5">
              {isEditingLabel ? (
                <input
                  ref={labelInputRef}
                  data-testid="inline-node-label-input"
                  aria-label="Edit node label"
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  onBlur={commitInlineEdit}
                  onMouseDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitInlineEdit();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setIsEditingLabel(false);
                    }
                  }}
                  className="nodrag nopan w-full rounded border border-blue-500 bg-card px-1 py-0.5 text-xs font-semibold leading-tight text-foreground outline-none"
                />
              ) : (
                <span
                  onDoubleClick={startInlineEdit}
                  title="Double-click to edit label"
                  className="cursor-text truncate text-xs font-semibold leading-tight"
                >
                  {displayName}
                </span>
              )}
              {isArchived ? (
                <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold uppercase text-amber-800">
                  Archived
                </span>
              ) : null}
            </div>
          ) : null}
          {componentLabels.showType ? (
            <div
              className={cn(
                'flex items-center gap-1 truncate text-[10px]',
                isDarkSurface ? 'text-slate-300' : 'text-slate-500',
              )}
            >
              <span className="truncate">{subtitle}</span>
              {isGrouped ? (
                <span
                  className={cn(
                    'shrink-0 rounded px-1 text-[8px] font-semibold uppercase',
                    isDarkSurface
                      ? 'bg-blue-500/25 text-blue-200'
                      : 'bg-blue-100 text-blue-700',
                  )}
                >
                  Grouped
                </span>
              ) : null}
            </div>
          ) : null}
          {linked && componentLabels.showHostname && linked.hostname ? (
            <div
              className={cn(
                'truncate font-mono text-[10px]',
                isDarkSurface ? 'text-slate-300' : 'text-slate-500',
              )}
            >
              {linked.hostname}
            </div>
          ) : null}
          {linked &&
          ((componentLabels.showPrimaryIp && linked.primary_ip) ||
            (componentLabels.showEnvironment && linked.environment !== 'unspecified')) ? (
            <div
              className={cn(
                'mt-0.5 flex items-center gap-1.5 truncate text-[10px]',
                isDarkSurface ? 'text-slate-200' : 'text-slate-600',
              )}
            >
              {componentLabels.showPrimaryIp && linked.primary_ip ? (
                <span className="font-mono font-medium">{linked.primary_ip}</span>
              ) : null}
              {componentLabels.showEnvironment && linked.environment !== 'unspecified' ? (
                <span
                  className={cn(
                    'rounded px-1 text-[9px]',
                    isDarkSurface
                      ? 'bg-slate-700/80 text-slate-200'
                      : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {getEnvironmentDisplay(linked.environment, linked.custom_environment_label)}
                </span>
              ) : null}
            </div>
          ) : null}
          {linked && (linked.hosted_on_name || linked.shared_infrastructure) ? (
            <div
              title={
                linked.shared_infrastructure
                  ? `Hosted on ${linked.hosted_on_name ?? 'shared machine'} (Shared infrastructure)`
                  : `Hosted on ${linked.hosted_on_name}`
              }
              className={cn(
                'mt-0.5 flex items-center gap-1 truncate text-[9px]',
                isDarkSurface ? 'text-indigo-300' : 'text-indigo-700',
              )}
            >
              {linked.hosted_on_name ? (
                <span className="truncate">Host: {linked.hosted_on_name}</span>
              ) : null}
              {linked.shared_infrastructure ? (
                <span
                  className={cn(
                    'shrink-0 rounded px-1 text-[8px] font-semibold uppercase',
                    isDarkSurface
                      ? 'bg-indigo-500/25 text-indigo-200'
                      : 'bg-indigo-100 text-indigo-700',
                  )}
                >
                  Shared
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Directional handles for connecting nodes */}
      {(
        [
          { type: 'target' as const, position: Position.Left, id: 'in-left' },
          { type: 'source' as const, position: Position.Right, id: 'out-right' },
          { type: 'target' as const, position: Position.Top, id: 'in-top' },
          { type: 'source' as const, position: Position.Bottom, id: 'out-bottom' },
        ] as const
      ).map((h) => (
        <Handle
          key={h.id}
          id={h.id}
          type={h.type}
          position={h.position}
          className={cn(
            '!h-2.5 !w-2.5 !border-2 !border-white !bg-blue-600 transition-opacity',
            showHandles ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
          )}
        />
      ))}
    </div>
  );
});
