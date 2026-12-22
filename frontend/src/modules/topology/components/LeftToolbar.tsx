import { useReactFlow } from '@xyflow/react';
import {
  Boxes,
  Circle,
  Cpu,
  Database,
  Globe,
  Layers,
  Link2,
  MousePointer2,
  Pencil,
  PlusSquare,
  Server,
  Share2,
  Square,
  SquareDashed,
  Type,
} from 'lucide-react';
import { VISUAL_NODE_TYPE_LIST } from '@/modules/topology/constants';
import type { ActiveTool, VisualNodeType } from '@/modules/topology/types';
import { useTopologyStore } from '@/stores';
import { cn } from '@/utils/cn';

function VisualTypeSmallIcon({ type }: { type: VisualNodeType }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (type) {
    case 'generic_server':
      return <Server className={cls} aria-hidden="true" />;
    case 'generic_device':
      return <Cpu className={cls} aria-hidden="true" />;
    case 'generic_service':
      return <Boxes className={cls} aria-hidden="true" />;
    case 'generic_external_entity':
      return <Globe className={cls} aria-hidden="true" />;
    case 'generic_custom_node':
      return <SquareDashed className={cls} aria-hidden="true" />;
  }
}

const TOOL_BUTTONS: {
  id: ActiveTool;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'connect', label: 'Connect', icon: Share2 },
  { id: 'add-node', label: 'Add Node', icon: PlusSquare },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'rectangle', label: 'Rectangle', icon: Square },
  { id: 'ellipse', label: 'Ellipse', icon: Circle },
  { id: 'freehand', label: 'Freehand', icon: Pencil },
];

interface LeftToolbarProps {
  onOpenAddComponent: () => void;
  onOpenAddZone: () => void;
  onOpenAddConnection: () => void;
}

export function LeftToolbar({
  onOpenAddComponent,
  onOpenAddZone,
  onOpenAddConnection,
}: LeftToolbarProps) {
  const reactFlow = useReactFlow();
  const activeTool = useTopologyStore((s) => s.activeTool);
  const activeNodeType = useTopologyStore((s) => s.activeNodeType);
  const setActiveTool = useTopologyStore((s) => s.setActiveTool);
  const setActiveNodeType = useTopologyStore((s) => s.setActiveNodeType);
  const addNode = useTopologyStore((s) => s.addNode);
  const nodeCount = useTopologyStore((s) => s.nodes.length);

  const handleQuickAddNode = (visualType: VisualNodeType) => {
    setActiveNodeType(visualType);
    const vp = reactFlow.getViewport();
    const offset = (nodeCount % 6) * 28;
    const centerX = (-vp.x + 280 + offset) / (vp.zoom || 1);
    const centerY = (-vp.y + 180 + offset) / (vp.zoom || 1);
    addNode(visualType, centerX, centerY);
    setActiveTool('select');
  };

  return (
    <aside
      aria-label="Diagram tools"
      className="flex w-52 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-card p-3"
    >
      <div>
        <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Canvas Tools
        </p>
        <div className="mt-2 grid grid-cols-1 gap-1" role="radiogroup" aria-label="Canvas tools">
          {TOOL_BUTTONS.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => setActiveTool(tool.id)}
                className={cn(
                  'flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors',
                  isActive
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-transparent text-foreground hover:bg-muted',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-border pt-3">
        <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Infrastructure
        </p>
        <div className="mt-2 space-y-1.5">
          <button
            type="button"
            onClick={onOpenAddComponent}
            className="flex w-full items-center justify-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            Add Component
          </button>
          <button
            type="button"
            onClick={onOpenAddZone}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Add Zone
          </button>
          <button
            type="button"
            onClick={onOpenAddConnection}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            Add Connection
          </button>
        </div>
      </div>

      <div className="border-t border-border pt-3">
        <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Generic Visual Nodes
        </p>
        <p className="mt-1 px-1 text-[11px] text-muted-foreground">
          Click to place on canvas, or select with Add Node tool.
        </p>
        <div className="mt-2 space-y-1">
          {VISUAL_NODE_TYPE_LIST.map((item) => {
            const isSelectedType = activeNodeType === item.type;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => {
                  if (activeTool === 'add-node') {
                    setActiveNodeType(item.type);
                  } else {
                    handleQuickAddNode(item.type);
                  }
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors',
                  isSelectedType && activeTool === 'add-node'
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-border bg-background text-foreground hover:bg-muted',
                )}
              >
                <span style={{ color: item.accentColor }}>
                  <VisualTypeSmallIcon type={item.type} />
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
