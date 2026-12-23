import { useReactFlow, useViewport } from '@xyflow/react';
import {
  Activity,
  AlertCircle,
  Check,
  Download,
  Filter,
  FolderOpen,
  GitBranch,
  Grid3x3,
  Layers,
  Loader2,
  Magnet,
  Map as MapIcon,
  Maximize2,
  Redo2,
  Save,
  Search,
  Tag,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getEnvironmentDisplay } from '@/modules/inventory/constants';
import { DisplayConfigPopover } from '@/modules/topology/components/DisplayConfigPopover';
import { countActiveFilters } from '@/modules/topology/utils/visualization';
import { useTopologyStore } from '@/stores';
import { cn } from '@/utils/cn';

interface TopToolbarProps {
  onSave: () => void;
  onOpenDiagramManager: () => void;
  onOpenExportModal: () => void;
  showFilterBar: boolean;
  onToggleFilterBar: () => void;
}

export function TopToolbar({
  onSave,
  onOpenDiagramManager,
  onOpenExportModal,
  showFilterBar,
  onToggleFilterBar,
}: TopToolbarProps) {
  const reactFlow = useReactFlow();
  const liveViewport = useViewport();

  const diagramId = useTopologyStore((s) => s.diagramId);
  const diagramName = useTopologyStore((s) => s.diagramName);
  const diagramEnvironment = useTopologyStore((s) => s.diagramEnvironment);
  const diagramEnvironmentReviewRequired = useTopologyStore(
    (s) => s.diagramEnvironmentReviewRequired,
  );
  const diagramZones = useTopologyStore((s) => s.diagramZones);
  const nodes = useTopologyStore((s) => s.nodes);
  const edges = useTopologyStore((s) => s.edges);
  const pastCount = useTopologyStore((s) => s.past.length);
  const futureCount = useTopologyStore((s) => s.future.length);
  const isDirty = useTopologyStore((s) => s.isDirty);
  const saveStatus = useTopologyStore((s) => s.saveStatus);
  const saveError = useTopologyStore((s) => s.saveError);
  const showGrid = useTopologyStore((s) => s.showGrid);
  const snapToGrid = useTopologyStore((s) => s.snapToGrid);
  const showMinimap = useTopologyStore((s) => s.showMinimap);
  const showPortLabels = useTopologyStore((s) => s.showPortLabels);
  const visualizationMode = useTopologyStore((s) => s.visualizationMode);
  const visualizationFilters = useTopologyStore((s) => s.visualizationFilters);
  const searchQuery = useTopologyStore((s) => s.searchQuery);

  const undo = useTopologyStore((s) => s.undo);
  const redo = useTopologyStore((s) => s.redo);
  const toggleGrid = useTopologyStore((s) => s.toggleGrid);
  const toggleSnapToGrid = useTopologyStore((s) => s.toggleSnapToGrid);
  const toggleMinimap = useTopologyStore((s) => s.toggleMinimap);
  const togglePortLabels = useTopologyStore((s) => s.togglePortLabels);
  const setVisualizationMode = useTopologyStore((s) => s.setVisualizationMode);
  const setSearchQuery = useTopologyStore((s) => s.setSearchQuery);
  const setSelection = useTopologyStore((s) => s.setSelection);
  const selectDiagramZone = useTopologyStore((s) => s.selectDiagramZone);

  const zoomPercent = Math.round((liveViewport.zoom || 1) * 100);
  const activeFilterCount = countActiveFilters(visualizationMode, visualizationFilters);

  const handleFindEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || !searchQuery.trim()) return;
    const q = searchQuery.trim().toLowerCase();

    // 1. Match Component / Node (name, hostname, IP addresses)
    const nodeMatch = nodes.find((n) => {
      const c = n.linkedComponent;
      const ips = c ? c.ip_addresses.map((ip) => ip.address).join(' ') : '';
      return [n.label, n.customLabel, c?.name, c?.hostname, c?.primary_ip, ips]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    if (nodeMatch) {
      setSelection([nodeMatch.id], []);
      void reactFlow.setCenter(
        nodeMatch.positionX + nodeMatch.width / 2,
        nodeMatch.positionY + nodeMatch.height / 2,
        { zoom: Math.max(liveViewport.zoom, 1), duration: 250 },
      );
      return;
    }

    // 2. Match Zone name
    const zoneMatch = diagramZones.find((dz) =>
      (dz.linkedZone?.name ?? '').toLowerCase().includes(q),
    );
    if (zoneMatch) {
      selectDiagramZone(zoneMatch.id);
      void reactFlow.setCenter(
        zoneMatch.positionX + zoneMatch.width / 2,
        zoneMatch.positionY + zoneMatch.height / 2,
        { zoom: Math.max(liveViewport.zoom, 0.9), duration: 250 },
      );
      return;
    }

    // 3. Match Connection name / port
    const edgeMatch = edges.find((e) => {
      const conn = e.linkedConnection;
      const ports = conn ? conn.ports.map((p) => `${p.protocol} ${p.port ?? ''}`).join(' ') : '';
      return [e.label, conn?.name, conn?.purpose, ports]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    if (edgeMatch) {
      setSelection([], [edgeMatch.id]);
      const src = nodes.find((n) => n.id === edgeMatch.sourceNodeId);
      const dst = nodes.find((n) => n.id === edgeMatch.targetNodeId);
      if (src && dst) {
        void reactFlow.setCenter(
          (src.positionX + dst.positionX + src.width / 2 + dst.width / 2) / 2,
          (src.positionY + dst.positionY + src.height / 2 + dst.height / 2) / 2,
          { zoom: Math.max(liveViewport.zoom, 1), duration: 250 },
        );
      }
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Diagram toolbar"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-1.5"
    >
      {/* Left: Diagram switcher & Save status */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenDiagramManager}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
          title="Manage or switch diagrams"
        >
          <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          <span className="max-w-[180px] truncate">{diagramName || 'No Diagram'}</span>
        </button>

        <button
          type="button"
          onClick={onSave}
          disabled={!diagramId || saveStatus === 'saving'}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
            isDirty
              ? 'bg-primary text-primary-foreground hover:bg-primary/90'
              : 'border border-border bg-card text-foreground hover:bg-muted',
            (!diagramId || saveStatus === 'saving') && 'cursor-not-allowed opacity-50',
          )}
          title="Save diagram (Ctrl+S)"
        >
          {saveStatus === 'saving' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Save
        </button>

        {/* Phase 9: Always-visible Topology Environment indicator */}
        {diagramId ? (
          <span
            data-testid="topology-environment-badge"
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold',
              diagramEnvironmentReviewRequired
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-blue-200 bg-blue-50 text-blue-700',
            )}
            title={
              diagramEnvironmentReviewRequired
                ? 'Mixed-environment diagram — review required'
                : `Topology Environment: ${getEnvironmentDisplay(diagramEnvironment)}`
            }
          >
            {diagramEnvironmentReviewRequired
              ? 'Env: Review Required'
              : `Env: ${getEnvironmentDisplay(diagramEnvironment)}`}
          </span>
        ) : null}

        {/* Explicit Save status indicator */}
        <span data-testid="save-status-indicator" className="text-xs">
          {saveStatus === 'saving' ? (
            <span className="text-muted-foreground">Saving...</span>
          ) : saveStatus === 'error' ? (
            <span
              className="inline-flex items-center gap-1 font-medium text-destructive"
              title={saveError ?? 'Save failed'}
            >
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Save failed
            </span>
          ) : isDirty ? (
            <span className="font-medium text-amber-600">Unsaved changes</span>
          ) : diagramId ? (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Saved
            </span>
          ) : null}
        </span>
      </div>

      {/* Center: Undo/Redo & Viewport Zoom Controls */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={undo}
          disabled={pastCount === 0}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-foreground hover:border-border hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={futureCount === 0}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-foreground hover:border-border hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <div className="mx-1 h-4 w-px bg-border" />

        <button
          type="button"
          onClick={() => void reactFlow.zoomOut({ duration: 150 })}
          aria-label="Zoom out"
          title="Zoom out"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-foreground hover:border-border hover:bg-muted"
        >
          <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <span
          data-testid="zoom-percentage"
          className="min-w-[44px] text-center text-xs font-medium tabular-nums text-muted-foreground"
        >
          {zoomPercent}%
        </span>
        <button
          type="button"
          onClick={() => void reactFlow.zoomIn({ duration: 150 })}
          aria-label="Zoom in"
          title="Zoom in"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-foreground hover:border-border hover:bg-muted"
        >
          <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => void reactFlow.fitView({ padding: 0.2, duration: 200 })}
          aria-label="Fit view"
          title="Fit view"
          className="inline-flex h-7 items-center gap-1 rounded-md border border-transparent px-2 text-xs text-foreground hover:border-border hover:bg-muted"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Fit</span>
        </button>

        <div className="mx-1 h-4 w-px bg-border" />

        <button
          type="button"
          onClick={toggleGrid}
          aria-pressed={showGrid}
          aria-label="Toggle grid"
          title="Toggle grid"
          className={cn(
            'inline-flex h-7 w-7 items-center justify-center rounded-md border',
            showGrid
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted',
          )}
        >
          <Grid3x3 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={toggleSnapToGrid}
          aria-pressed={snapToGrid}
          aria-label="Toggle snap to grid"
          title="Toggle snap to grid"
          className={cn(
            'inline-flex h-7 w-7 items-center justify-center rounded-md border',
            snapToGrid
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted',
          )}
        >
          <Magnet className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={toggleMinimap}
          aria-pressed={showMinimap}
          aria-label="Toggle minimap"
          title="Toggle minimap"
          className={cn(
            'inline-flex h-7 w-7 items-center justify-center rounded-md border',
            showMinimap
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted',
          )}
        >
          <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={togglePortLabels}
          aria-pressed={showPortLabels}
          aria-label="Toggle port labels"
          title="Toggle connection port labels"
          className={cn(
            'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs',
            showPortLabels
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted',
          )}
        >
          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden xl:inline">Ports</span>
        </button>

        <div className="mx-1 h-4 w-px bg-border" />

        {/* Phase 6: Three-way Visualization Mode Selector */}
        <div
          role="group"
          aria-label="Visualization mode"
          className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5"
        >
          <button
            type="button"
            onClick={() => setVisualizationMode('infrastructure')}
            aria-pressed={visualizationMode === 'infrastructure'}
            aria-label="Infrastructure View"
            title="Infrastructure View: Components, zones, and topology structure"
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors',
              visualizationMode === 'infrastructure'
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Layers className="h-3 w-3" aria-hidden="true" />
            <span>Infrastructure</span>
          </button>
          <button
            type="button"
            onClick={() => setVisualizationMode('network_flow')}
            aria-pressed={visualizationMode === 'network_flow'}
            aria-label="Network Flow View"
            title="Network Flow View: Emphasize directional connections, protocols, and ports"
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors',
              visualizationMode === 'network_flow'
                ? 'bg-card text-blue-700 shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <GitBranch className="h-3 w-3" aria-hidden="true" />
            <span>Network Flow</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setVisualizationMode(
                visualizationMode === 'testing' ? 'infrastructure' : 'testing',
              )
            }
            aria-pressed={visualizationMode === 'testing'}
            aria-label="Toggle Testing View"
            title="Testing View: Authoritative connectivity verification status per connection"
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors',
              visualizationMode === 'testing'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Activity className="h-3 w-3" aria-hidden="true" />
            <span>Testing</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleFilterBar}
          aria-pressed={showFilterBar}
          aria-label="Toggle filters"
          title="Filter visible elements in the current visualization mode"
          className={cn(
            'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium',
            showFilterBar || activeFilterCount > 0
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted',
          )}
        >
          <Filter className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">Filters</span>
          {activeFilterCount > 0 ? (
            <span className="rounded-full bg-blue-600 px-1.5 text-[10px] font-semibold text-white">
              {activeFilterCount}
            </span>
          ) : null}
        </button>

        <DisplayConfigPopover />

        <button
          type="button"
          onClick={onOpenExportModal}
          disabled={!diagramId}
          aria-label="Export diagram"
          title="Export diagram as PNG, JPEG, or PDF"
          className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">Export</span>
        </button>
      </div>

      {/* Right: Enhanced Topology Search */}
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={handleFindEnter}
          placeholder="Find component, IP, zone..."
          aria-label="Find node"
          className="h-7 w-40 rounded-md border border-border bg-background pr-2 pl-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-blue-500 focus:outline-none sm:w-48"
        />
      </div>
    </div>
  );
}
