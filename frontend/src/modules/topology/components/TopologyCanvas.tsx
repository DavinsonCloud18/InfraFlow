import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  PanOnScrollMode,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  type Connection,
  type EdgeChange,
  type NodeChange,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { CONNECTION_OVERALL_STATUS_META } from '@/modules/testing/constants';
import type { ConnectionTestingSummaryDto } from '@/modules/testing/types';
import {
  CANVAS_GRID_SIZE,
  MAX_ZOOM,
  MIN_ZOOM,
  VISUAL_NODE_TYPES,
} from '@/modules/topology/constants';
import type { VisualNodeType } from '@/modules/topology/types';
import { computeVisualizationVisibility } from '@/modules/topology/utils/visualization';
import {
  CustomTopologyNode,
  type TopologyFlowNode,
} from '@/modules/topology/components/CustomTopologyNode';
import {
  DirectionalTopologyEdge,
  type TopologyFlowEdge,
} from '@/modules/topology/components/DirectionalTopologyEdge';
import { SvgAnnotationLayer } from '@/modules/topology/components/SvgAnnotationLayer';
import {
  ZoneContainerNode,
  type TopologyZoneFlowNode,
} from '@/modules/topology/components/ZoneContainerNode';
import { isDarkThemeActive, usePreferencesStore } from '@/stores/usePreferencesStore';
import { useTopologyStore } from '@/stores';

type AnyFlowNode = TopologyFlowNode | TopologyZoneFlowNode;

const nodeTypes = {
  topologyNode: CustomTopologyNode,
  topologyZone: ZoneContainerNode,
};

const edgeTypes = {
  topologyEdge: DirectionalTopologyEdge,
};

const ZONE_NODE_PREFIX = 'zone_container::';

interface TopologyCanvasProps {
  connectionTestingSummaries?: Record<string, ConnectionTestingSummaryDto>;
}

export function TopologyCanvas({ connectionTestingSummaries }: TopologyCanvasProps) {
  const reactFlow = useReactFlow();
  const [spacePressed, setSpacePressed] = useState(false);
  const shiftPressedRef = useRef(false);
  const lastLoadedDiagramId = useRef<string | null>(null);
  const theme = usePreferencesStore((s) => s.theme);
  const isNightMode = isDarkThemeActive(theme);

  const diagramId = useTopologyStore((s) => s.diagramId);
  const diagramZones = useTopologyStore((s) => s.diagramZones);
  const nodes = useTopologyStore((s) => s.nodes);
  const edges = useTopologyStore((s) => s.edges);
  const viewport = useTopologyStore((s) => s.viewport);
  const activeTool = useTopologyStore((s) => s.activeTool);
  const activeNodeType = useTopologyStore((s) => s.activeNodeType);
  const selectedZoneIds = useTopologyStore((s) => s.selectedZoneIds);
  const selectedNodeIds = useTopologyStore((s) => s.selectedNodeIds);
  const selectedEdgeIds = useTopologyStore((s) => s.selectedEdgeIds);
  const showGrid = useTopologyStore((s) => s.showGrid);
  const snapToGrid = useTopologyStore((s) => s.snapToGrid);
  const showMinimap = useTopologyStore((s) => s.showMinimap);
  const showPortLabels = useTopologyStore((s) => s.showPortLabels);
  const visualizationMode = useTopologyStore((s) => s.visualizationMode);
  const testingViewEnabled = useTopologyStore((s) => s.testingViewEnabled);
  const visualizationFilters = useTopologyStore((s) => s.visualizationFilters);
  const selectionClearedNotice = useTopologyStore((s) => s.selectionClearedNotice);
  const searchQuery = useTopologyStore((s) => s.searchQuery);

  const setViewport = useTopologyStore((s) => s.setViewport);
  const setUnifiedSelection = useTopologyStore((s) => s.setUnifiedSelection);
  const clearSelection = useTopologyStore((s) => s.clearSelection);
  const setSelectionClearedNotice = useTopologyStore((s) => s.setSelectionClearedNotice);
  const addNode = useTopologyStore((s) => s.addNode);
  const addEdge = useTopologyStore((s) => s.addEdge);
  const reconnectEdge = useTopologyStore((s) => s.reconnectEdge);
  const setActiveTool = useTopologyStore((s) => s.setActiveTool);
  const beginInteraction = useTopologyStore((s) => s.beginInteraction);
  const commitInteraction = useTopologyStore((s) => s.commitInteraction);
  const updateNodesGeometryTransient = useTopologyStore((s) => s.updateNodesGeometryTransient);
  const updateDiagramZonesGeometryTransient = useTopologyStore(
    (s) => s.updateDiagramZonesGeometryTransient,
  );
  const updateAnnotationsGeometryTransient = useTopologyStore(
    (s) => s.updateAnnotationsGeometryTransient,
  );

  useEffect(() => {
    if (diagramId && diagramId !== lastLoadedDiagramId.current) {
      lastLoadedDiagramId.current = diagramId;
      void reactFlow.setViewport(viewport, { duration: 0 });
    }
  }, [diagramId, reactFlow, viewport]);

  useEffect(() => {
    const isEditable = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Shift') {
        shiftPressedRef.current = true;
      }
      if (event.code === 'Space' && !isEditable(event.target)) {
        event.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift') {
        shiftPressedRef.current = false;
      }
      if (event.code === 'Space') {
        setSpacePressed(false);
      }
    };
    const onBlur = () => {
      shiftPressedRef.current = false;
      setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const selectedZoneSet = useMemo(() => new Set(selectedZoneIds), [selectedZoneIds]);
  const selectedNodeSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const selectedEdgeSet = useMemo(() => new Set(selectedEdgeIds), [selectedEdgeIds]);

  const visibility = useMemo(
    () =>
      computeVisualizationVisibility({
        mode: visualizationMode,
        filters: visualizationFilters,
        searchQuery,
        diagramZones,
        nodes,
        edges,
        connectionTestingSummaries,
      }),
    [
      visualizationMode,
      visualizationFilters,
      searchQuery,
      diagramZones,
      nodes,
      edges,
      connectionTestingSummaries,
    ],
  );

  // Preserve selection if visible; clear with explanation if hidden by active mode/filters (Phase 6 Section 4.2)
  useEffect(() => {
    const hiddenZones = selectedZoneIds.filter((id) => !visibility.visibleZoneIds.has(id));
    const hiddenNodes = selectedNodeIds.filter((id) => !visibility.visibleNodeIds.has(id));
    const hiddenEdges = selectedEdgeIds.filter((id) => !visibility.visibleEdgeIds.has(id));
    if (hiddenZones.length > 0 || hiddenNodes.length > 0 || hiddenEdges.length > 0) {
      setUnifiedSelection({
        zoneIds: selectedZoneIds.filter((id) => visibility.visibleZoneIds.has(id)),
        nodeIds: selectedNodeIds.filter((id) => visibility.visibleNodeIds.has(id)),
        edgeIds: selectedEdgeIds.filter((id) => visibility.visibleEdgeIds.has(id)),
      });
      setSelectionClearedNotice(
        hiddenZones.length > 0 && hiddenNodes.length === 0 && hiddenEdges.length === 0
          ? 'Selection cleared because the selected zone is hidden by the active mode filters.'
          : 'Selection updated because one or more selected items are hidden by active filters.',
      );
    }
  }, [
    selectedZoneIds,
    selectedNodeIds,
    selectedEdgeIds,
    visibility,
    setUnifiedSelection,
    setSelectionClearedNotice,
  ]);

  // Render DiagramZone containers behind topology nodes (visual grouping only, never mutates component.zone_id)
  const flowNodes: AnyFlowNode[] = useMemo(() => {
    const zoneFlowNodes: TopologyZoneFlowNode[] = diagramZones
      .filter((dz) => visibility.visibleZoneIds.has(dz.id))
      .map((dz) => ({
        id: `${ZONE_NODE_PREFIX}${dz.id}`,
        type: 'topologyZone',
        position: { x: dz.positionX, y: dz.positionY },
        width: dz.width,
        height: dz.height,
        style: { width: dz.width, height: dz.height },
        zIndex: -10,
        selected: selectedZoneSet.has(dz.id),
        data: {
          diagramZoneId: dz.id,
          zoneId: dz.zoneId,
          visualSettings: dz.visualSettings,
          linkedZone: dz.linkedZone,
          isSearchMatch: visibility.searchMatchZoneIds.has(dz.id),
        },
      }));

    const componentFlowNodes: TopologyFlowNode[] = nodes
      .filter((node) => visibility.visibleNodeIds.has(node.id))
      .map((node) => ({
        id: node.id,
        type: 'topologyNode',
        position: { x: node.positionX, y: node.positionY },
        width: node.width,
        height: node.height,
        style: { width: node.width, height: node.height },
        zIndex: 10,
        selected: selectedNodeSet.has(node.id),
        data: {
          label: node.label,
          customLabel: node.customLabel,
          visualType: node.visualType,
          styleData: node.styleData,
          linkedComponent: node.linkedComponent,
          isSearchMatch: visibility.searchMatchNodeIds.has(node.id),
        },
      }));

    return [...zoneFlowNodes, ...componentFlowNodes];
  }, [diagramZones, selectedZoneSet, nodes, selectedNodeSet, visibility]);

  const flowEdges: TopologyFlowEdge[] = useMemo(() => {
    const visibleEdges = edges.filter((e) => visibility.visibleEdgeIds.has(e.id));
    const pairBuckets = new Map<string, string[]>();
    for (const edge of visibleEdges) {
      const pairKey = [edge.sourceNodeId, edge.targetNodeId].sort().join('::');
      const bucket = pairBuckets.get(pairKey) ?? [];
      bucket.push(edge.id);
      pairBuckets.set(pairKey, bucket);
    }

    return visibleEdges.map((edge) => {
      const pairKey = [edge.sourceNodeId, edge.targetNodeId].sort().join('::');
      const bucket = pairBuckets.get(pairKey) ?? [edge.id];
      const parallelIndex = bucket.indexOf(edge.id);
      const isArchived = edge.linkedConnection?.status === 'archived';
      const testingSummary =
        edge.connectionId && connectionTestingSummaries
          ? connectionTestingSummaries[edge.connectionId] ?? null
          : null;
      const testingMeta =
        testingViewEnabled && edge.linkedConnection && !isArchived
          ? CONNECTION_OVERALL_STATUS_META[testingSummary?.overall_status ?? 'untested']
          : null;
      const isSearchMatch = visibility.searchMatchEdgeIds.has(edge.id);
      const strokeColor = selectedEdgeSet.has(edge.id)
        ? '#2563eb'
        : isSearchMatch
          ? '#d97706'
          : testingMeta
            ? testingMeta.edgeColor
            : isArchived
              ? '#94a3b8'
              : visualizationMode === 'network_flow' && edge.linkedConnection
                ? '#1d4ed8'
                : edge.styleData.stroke_color || '#475569';

      return {
        id: edge.id,
        type: 'topologyEdge',
        source: edge.sourceNodeId,
        target: edge.targetNodeId,
        selected: selectedEdgeSet.has(edge.id),
        animated: edge.animated,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 18,
          height: 18,
          color: strokeColor,
        },
        data: {
          label: edge.label,
          edgeType: edge.edgeType,
          styleData: edge.styleData,
          linkedConnection: edge.linkedConnection,
          showPortLabels,
          visualizationMode,
          testingViewEnabled,
          testingSummary,
          isSearchMatch,
          parallelIndex,
          parallelTotal: bucket.length,
        },
      };
    });
  }, [
    edges,
    selectedEdgeSet,
    showPortLabels,
    visualizationMode,
    testingViewEnabled,
    connectionTestingSummaries,
    visibility,
  ]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<AnyFlowNode>[]) => {
      const storeState = useTopologyStore.getState();
      const nodeGeoUpdates: {
        id: string;
        positionX?: number;
        positionY?: number;
        width?: number;
        height?: number;
      }[] = [];
      const zoneGeoUpdates: {
        id: string;
        positionX?: number;
        positionY?: number;
        width?: number;
        height?: number;
      }[] = [];

      let selectionChanged = false;
      let anyNewlySelected = false;
      const nextSelectedNodes = new Set(storeState.selectedNodeIds);
      const nextSelectedZones = new Set(storeState.selectedZoneIds);
      let dragDelta: { dx: number; dy: number } | null = null;

      for (const change of changes) {
        const isZone = change.type !== 'add' && change.id.startsWith(ZONE_NODE_PREFIX);
        const rawId =
          change.type !== 'add' && isZone ? change.id.slice(ZONE_NODE_PREFIX.length) : null;

        if (change.type === 'position' && change.position) {
          const nextX = Math.round(change.position.x * 100) / 100;
          const nextY = Math.round(change.position.y * 100) / 100;
          if (!dragDelta) {
            if (isZone && rawId) {
              const prev = storeState.diagramZones.find((z) => z.id === rawId);
              if (prev) dragDelta = { dx: nextX - prev.positionX, dy: nextY - prev.positionY };
            } else {
              const prev = storeState.nodes.find((n) => n.id === change.id);
              if (prev) dragDelta = { dx: nextX - prev.positionX, dy: nextY - prev.positionY };
            }
          }
          const item = {
            id: rawId ?? change.id,
            positionX: nextX,
            positionY: nextY,
          };
          if (isZone) zoneGeoUpdates.push(item);
          else nodeGeoUpdates.push(item);
        } else if (change.type === 'dimensions' && change.dimensions && change.resizing) {
          const item = {
            id: rawId ?? change.id,
            width: Math.round(change.dimensions.width * 100) / 100,
            height: Math.round(change.dimensions.height * 100) / 100,
          };
          if (isZone) zoneGeoUpdates.push(item);
          else nodeGeoUpdates.push(item);
        } else if (change.type === 'select') {
          selectionChanged = true;
          if (isZone && rawId) {
            if (change.selected) {
              nextSelectedZones.add(rawId);
              anyNewlySelected = true;
            } else {
              nextSelectedZones.delete(rawId);
            }
          } else {
            if (change.selected) {
              nextSelectedNodes.add(change.id);
              anyNewlySelected = true;
            } else {
              nextSelectedNodes.delete(change.id);
            }
          }
        }
      }

      if (zoneGeoUpdates.length > 0) {
        updateDiagramZonesGeometryTransient(zoneGeoUpdates);
      }
      if (nodeGeoUpdates.length > 0) {
        updateNodesGeometryTransient(nodeGeoUpdates);
      }
      // Keep any selected/grouped SVG annotations moving in lockstep when dragging a node or zone
      if (
        dragDelta &&
        (dragDelta.dx !== 0 || dragDelta.dy !== 0) &&
        storeState.selectedAnnotationIds.length > 0
      ) {
        const selectedAnnSet = new Set(storeState.selectedAnnotationIds);
        const annUpdates = storeState.annotations
          .filter((a) => selectedAnnSet.has(a.id))
          .map((a) => ({
            id: a.id,
            positionX: Math.round((a.positionX + dragDelta!.dx) * 100) / 100,
            positionY: Math.round((a.positionY + dragDelta!.dy) * 100) / 100,
          }));
        if (annUpdates.length > 0) {
          updateAnnotationsGeometryTransient(annUpdates);
        }
      }

      if (selectionChanged) {
        const keepAnnotations = shiftPressedRef.current ? storeState.selectedAnnotationIds : [];
        setUnifiedSelection(
          {
            nodeIds: Array.from(nextSelectedNodes),
            zoneIds: Array.from(nextSelectedZones),
            edgeIds: storeState.selectedEdgeIds,
            annotationIds: keepAnnotations,
          },
          { expandGroups: anyNewlySelected },
        );
      }
    },
    [
      setUnifiedSelection,
      updateAnnotationsGeometryTransient,
      updateDiagramZonesGeometryTransient,
      updateNodesGeometryTransient,
    ],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<TopologyFlowEdge>[]) => {
      let selectionChanged = false;
      const storeState = useTopologyStore.getState();
      const nextSelectedEdges = new Set(storeState.selectedEdgeIds);

      for (const change of changes) {
        if (change.type === 'select') {
          selectionChanged = true;
          if (change.selected) nextSelectedEdges.add(change.id);
          else nextSelectedEdges.delete(change.id);
        }
      }

      if (selectionChanged) {
        setUnifiedSelection({
          nodeIds: storeState.selectedNodeIds,
          zoneIds: storeState.selectedZoneIds,
          edgeIds: Array.from(nextSelectedEdges),
          annotationIds: shiftPressedRef.current ? storeState.selectedAnnotationIds : [],
        });
      }
    },
    [setUnifiedSelection],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (
        connection.source.startsWith(ZONE_NODE_PREFIX) ||
        connection.target.startsWith(ZONE_NODE_PREFIX)
      ) {
        return;
      }
      // Always creates a generic visual edge first — never silently creates an infrastructure Connection
      addEdge(connection.source, connection.target);
    },
    [addEdge],
  );

  const handleReconnect = useCallback(
    (oldEdge: TopologyFlowEdge, newConnection: Connection) => {
      if (!newConnection.source || !newConnection.target) return;
      if (
        newConnection.source.startsWith(ZONE_NODE_PREFIX) ||
        newConnection.target.startsWith(ZONE_NODE_PREFIX)
      ) {
        return;
      }
      reconnectEdge(oldEdge.id, newConnection.source, newConnection.target);
    },
    [reconnectEdge],
  );

  const handlePaneClick = useCallback(
    (event: React.MouseEvent) => {
      if (activeTool === 'add-node') {
        const position = reactFlow.screenToFlowPosition({
          x: event.clientX,
          y: event.clientY,
        });
        addNode(activeNodeType, position.x - 90, position.y - 36);
        setActiveTool('select');
        return;
      }
      clearSelection();
    },
    [activeTool, activeNodeType, addNode, clearSelection, reactFlow, setActiveTool],
  );

  const handleMoveEnd = useCallback(
    (_event: unknown, nextViewport: Viewport) => {
      setViewport({
        x: Math.round(nextViewport.x * 100) / 100,
        y: Math.round(nextViewport.y * 100) / 100,
        zoom: Math.round(nextViewport.zoom * 1000) / 1000,
      });
    },
    [setViewport],
  );

  const isSelectOrConnect = activeTool === 'select' || activeTool === 'connect';

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-background"
      data-testid="topology-canvas-container"
    >
      <ReactFlow<AnyFlowNode, TopologyFlowEdge>
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={handleConnect}
        onReconnect={handleReconnect}
        edgesReconnectable={activeTool === 'select' && !spacePressed}
        reconnectRadius={20}
        onNodeDragStart={() => beginInteraction()}
        onNodeDragStop={() => commitInteraction()}
        onPaneClick={handlePaneClick}
        onMoveEnd={handleMoveEnd}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        snapToGrid={snapToGrid}
        snapGrid={[CANVAS_GRID_SIZE, CANVAS_GRID_SIZE]}
        nodesDraggable={activeTool === 'select' && !spacePressed}
        nodesConnectable={isSelectOrConnect}
        elementsSelectable={isSelectOrConnect && !spacePressed}
        selectionOnDrag={false}
        selectionKeyCode="Shift"
        selectionMode={SelectionMode.Partial}
        panOnDrag={activeTool === 'select' || spacePressed ? [0, 1, 2] : [1, 2]}
        panOnScroll
        panOnScrollMode={PanOnScrollMode.Free}
        zoomOnPinch
        deleteKeyCode={null}
        multiSelectionKeyCode="Shift"
        proOptions={{ hideAttribution: true }}
        className={
          spacePressed || activeTool === 'select'
            ? 'cursor-grab active:cursor-grabbing'
            : activeTool === 'add-node'
              ? 'cursor-copy'
              : activeTool === 'connect'
                ? 'cursor-crosshair'
                : ''
        }
      >
        {showGrid ? (
          <Background
            variant={BackgroundVariant.Dots}
            gap={CANVAS_GRID_SIZE}
            size={1.25}
            color={isNightMode ? '#334155' : '#cbd5e1'}
          />
        ) : null}

        {showMinimap ? (
          <MiniMap
            pannable
            zoomable
            nodeStrokeWidth={2}
            nodeColor={(n) => {
              if (n.type === 'topologyZone') return isNightMode ? '#475569' : '#cbd5e1';
              const vt = n.data?.visualType as VisualNodeType | undefined;
              return vt && vt in VISUAL_NODE_TYPES
                ? VISUAL_NODE_TYPES[vt].accentColor
                : '#64748b';
            }}
            className="!z-20 !rounded-lg !border !border-border !bg-card/95 !shadow-sm"
          />
        ) : null}
      </ReactFlow>

      <SvgAnnotationLayer isPanning={spacePressed} />

      {visualizationMode === 'network_flow' ? (
        <div
          data-testid="network-flow-mode-banner"
          className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-2 rounded-lg border border-blue-200 bg-card/95 px-3 py-1.5 text-[11px] text-foreground shadow-sm"
        >
          <span className="font-semibold text-blue-700">Network Flow View</span>
          <span>
            Showing {flowEdges.length} of {edges.length} connection
            {edges.length === 1 ? '' : 's'}
          </span>
        </div>
      ) : null}

      {selectionClearedNotice ? (
        <div
          data-testid="selection-cleared-notice"
          className="pointer-events-auto absolute top-3 right-3 z-20 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-[11px] text-amber-900 shadow-sm"
        >
          <span>{selectionClearedNotice}</span>
          <button
            type="button"
            onClick={() => setSelectionClearedNotice(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {testingViewEnabled ? (
        <div
          data-testid="testing-view-legend"
          className="pointer-events-auto absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card/95 px-3 py-1.5 text-[11px] shadow-sm"
        >
          <span className="font-semibold text-foreground">Testing View:</span>
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <span className="inline-block h-0.5 w-3.5 bg-emerald-600" />
            Verified
          </span>
          <span className="inline-flex items-center gap-1 text-red-700">
            <span className="inline-block h-0.5 w-3.5 border-t-2 border-dashed border-red-600" />
            Failed
          </span>
          <span className="inline-flex items-center gap-1 text-slate-600">
            <span className="inline-block h-0.5 w-3.5 border-t-2 border-dashed border-slate-400" />
            Untested
          </span>
          <span className="inline-flex items-center gap-1 text-amber-800">
            <span className="inline-block h-0.5 w-3.5 border-t-2 border-dashed border-amber-600" />
            Error / Unknown
          </span>
          <span className="inline-flex items-center gap-1 text-blue-700">
            <span className="inline-block h-2.5 w-2.5 rounded-sm border border-blue-500 ring-1 ring-blue-300" />
            Indirect Obs.
          </span>
        </div>
      ) : null}

      {activeTool === 'add-node' ? (
        <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-blue-200 bg-blue-50/95 px-3 py-1 text-xs font-medium text-blue-700 shadow-xs">
          Click anywhere on the canvas to place a {VISUAL_NODE_TYPES[activeNodeType].label} (Esc to
          cancel)
        </div>
      ) : activeTool === 'connect' ? (
        <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-blue-200 bg-blue-50/95 px-3 py-1 text-xs font-medium text-blue-700 shadow-xs">
          Drag from source handle to destination handle to draw a directional edge
        </div>
      ) : activeTool !== 'select' ? (
        <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-blue-200 bg-blue-50/95 px-3 py-1 text-xs font-medium text-blue-700 shadow-xs">
          {activeTool === 'text'
            ? 'Click on canvas to place a text annotation (Esc to cancel)'
            : `Drag on canvas to draw ${activeTool} annotation (Esc to cancel)`}
        </div>
      ) : null}
    </div>
  );
}
