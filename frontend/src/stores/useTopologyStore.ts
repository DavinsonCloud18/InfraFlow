import { create } from 'zustand';
import type { EnvironmentType } from '@/modules/inventory/types';
import type {
  DiagramDetailDto,
  DiagramEdgeDto,
  DiagramNodeDto,
  DiagramZoneDto,
} from '@/schemas/diagram';
import {
  MAX_HISTORY_ENTRIES,
  VISUAL_NODE_TYPES,
} from '@/modules/topology/constants';
import type {
  ActiveTool,
  AnnotationStyleData,
  AnnotationType,
  ComponentLabelDisplayConfig,
  ConnectionLabelDisplayConfig,
  DiagramSnapshot,
  EdgeStyleData,
  EdgeType,
  InfrastructureModeFilters,
  NetworkFlowModeFilters,
  NodeStyleData,
  PendingDeleteConfirmation,
  SaveStatus,
  TestingModeFilters,
  TopologyAnnotation,
  TopologyDiagramZone,
  TopologyEdge,
  TopologyNode,
  ViewportState,
  VisualNodeType,
  VisualizationDisplayConfig,
  VisualizationFiltersByMode,
  VisualizationMode,
  VisualizationPresentationSnapshot,
  ZoneDisplayConfig,
  ZoneVisualSettings,
} from '@/modules/topology/types';
import {
  DEFAULT_DISPLAY_CONFIG,
  DEFAULT_FILTERS_BY_MODE,
  DEFAULT_INFRASTRUCTURE_FILTERS,
  DEFAULT_NETWORK_FLOW_FILTERS,
  DEFAULT_TESTING_FILTERS,
} from '@/modules/topology/utils/visualization';
import { createEntityId } from '@/modules/topology/utils/id';
import { snapValue } from '@/modules/topology/utils/geometry';

function captureSnapshot(snapshot: DiagramSnapshot): DiagramSnapshot {
  return {
    diagramZones: snapshot.diagramZones,
    nodes: snapshot.nodes,
    edges: snapshot.edges,
    annotations: snapshot.annotations,
  };
}

function snapshotsEqual(a: DiagramSnapshot, b: DiagramSnapshot): boolean {
  if (
    a.diagramZones === b.diagramZones &&
    a.nodes === b.nodes &&
    a.edges === b.edges &&
    a.annotations === b.annotations
  ) {
    return true;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

function diagramZoneDtoToState(z: DiagramZoneDto): TopologyDiagramZone {
  return {
    id: z.id,
    zoneId: z.zone_id,
    positionX: z.position_x,
    positionY: z.position_y,
    width: z.width,
    height: z.height,
    visualSettings: { ...z.visual_settings },
    linkedZone: z.zone ?? null,
  };
}

function nodeDtoToTopologyNode(n: DiagramNodeDto): TopologyNode {
  return {
    id: n.id,
    componentId: n.component_id,
    diagramZoneId: n.diagram_zone_id ?? null,
    label: n.label,
    customLabel: n.custom_label ?? null,
    visualType: n.visual_type,
    positionX: n.position_x,
    positionY: n.position_y,
    width: n.width,
    height: n.height,
    styleData: { ...n.style_data },
    linkedComponent: n.component ?? null,
  };
}

function edgeDtoToTopologyEdge(e: DiagramEdgeDto): TopologyEdge {
  return {
    id: e.id,
    connectionId: e.connection_id,
    sourceNodeId: e.source_node_id,
    targetNodeId: e.target_node_id,
    label: e.label,
    edgeType: e.edge_type,
    animated: e.animated,
    styleData: { ...e.style_data },
    linkedConnection: e.connection ?? null,
  };
}

function dtoToTopologyState(dto: DiagramDetailDto): {
  diagramId: string;
  diagramName: string;
  diagramDescription: string | null;
  diagramEnvironment: EnvironmentType;
  diagramEnvironmentReviewRequired: boolean;
  viewport: ViewportState;
  diagramZones: TopologyDiagramZone[];
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  annotations: TopologyAnnotation[];
  lastSavedAt: string;
} {
  return {
    diagramId: dto.id,
    diagramName: dto.name,
    diagramDescription: dto.description,
    diagramEnvironment: dto.environment ?? 'unspecified',
    diagramEnvironmentReviewRequired: Boolean(dto.environment_review_required),
    viewport: {
      x: dto.viewport.x,
      y: dto.viewport.y,
      zoom: dto.viewport.zoom,
    },
    diagramZones: (dto.zones ?? []).map(diagramZoneDtoToState),
    nodes: dto.nodes.map(nodeDtoToTopologyNode),
    edges: dto.edges.map(edgeDtoToTopologyEdge),
    annotations: dto.annotations.map((a) => ({
      id: a.id,
      annotationType: a.annotation_type,
      positionX: a.position_x,
      positionY: a.position_y,
      width: a.width,
      height: a.height,
      content: a.content,
      styleData: { ...a.style_data },
      zIndex: a.z_index,
    })),
    lastSavedAt: dto.updated_at,
  };
}

export interface TopologyClipboard {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  annotations: TopologyAnnotation[];
  pasteCount: number;
}

export interface TopologyStoreState {
  // Persistent diagram state (single source of truth)
  diagramId: string | null;
  diagramName: string;
  diagramDescription: string | null;
  diagramEnvironment: EnvironmentType;
  diagramEnvironmentReviewRequired: boolean;
  viewport: ViewportState;
  diagramZones: TopologyDiagramZone[];
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  annotations: TopologyAnnotation[];

  // Centralized undo/redo history
  past: DiagramSnapshot[];
  future: DiagramSnapshot[];
  interactionOriginSnapshot: DiagramSnapshot | null;

  // Temporary interaction state (never saved to SQLite or history)
  activeTool: ActiveTool;
  activeNodeType: VisualNodeType;
  selectedZoneId: string | null;
  selectedZoneIds: string[];
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  selectedAnnotationId: string | null;
  selectedAnnotationIds: string[];
  showGrid: boolean;
  snapToGrid: boolean;
  showMinimap: boolean;
  showPortLabels: boolean;
  visualizationMode: VisualizationMode;
  testingViewEnabled: boolean;
  visualizationFilters: VisualizationFiltersByMode;
  displayConfig: VisualizationDisplayConfig;
  selectionClearedNotice: string | null;
  searchQuery: string;
  clipboard: TopologyClipboard | null;
  pendingDeleteConfirmation: PendingDeleteConfirmation | null;
  isDirty: boolean;
  saveStatus: SaveStatus;
  saveError: string | null;
  lastSavedAt: string | null;

  // Diagram lifecycle actions
  loadDiagram: (dto: DiagramDetailDto) => void;
  syncLinkedComponentsFromDto: (dto: DiagramDetailDto) => void;
  upsertPersistedDiagramZone: (dzDto: DiagramZoneDto) => void;
  removeDiagramZoneLocal: (diagramZoneId: string) => void;
  upsertPersistedNode: (nodeDto: DiagramNodeDto) => void;
  upsertPersistedEdge: (edgeDto: DiagramEdgeDto) => void;
  clearDiagram: () => void;
  setDiagramMetadata: (name: string, description: string | null) => void;
  markSaving: () => void;
  markSaved: (dto: DiagramDetailDto) => void;
  markSaveError: (message: string) => void;

  // Tool & temporary UI actions
  setActiveTool: (tool: ActiveTool) => void;
  setActiveNodeType: (type: VisualNodeType) => void;
  setViewport: (viewport: ViewportState) => void;
  selectDiagramZone: (diagramZoneId: string | null) => void;
  setSelection: (nodeIds: string[], edgeIds: string[]) => void;
  setUnifiedSelection: (
    selection: {
      nodeIds?: string[];
      edgeIds?: string[];
      zoneIds?: string[];
      annotationIds?: string[];
    },
    options?: { expandGroups?: boolean },
  ) => void;
  selectAnnotation: (annotationId: string | null) => void;
  toggleAnnotationSelection: (annotationId: string, additive: boolean) => void;
  selectAll: () => void;
  clearSelection: () => void;
  toggleGrid: () => void;
  toggleSnapToGrid: () => void;
  toggleMinimap: () => void;
  togglePortLabels: () => void;
  setVisualizationMode: (mode: VisualizationMode) => void;
  toggleTestingView: () => void;
  updateInfrastructureFilters: (patch: Partial<InfrastructureModeFilters>) => void;
  updateNetworkFlowFilters: (patch: Partial<NetworkFlowModeFilters>) => void;
  updateTestingFilters: (patch: Partial<TestingModeFilters>) => void;
  resetActiveModeFilters: () => void;
  updateComponentLabelDisplay: (patch: Partial<ComponentLabelDisplayConfig>) => void;
  updateConnectionLabelDisplay: (patch: Partial<ConnectionLabelDisplayConfig>) => void;
  updateZoneDisplay: (patch: Partial<ZoneDisplayConfig>) => void;
  resetDisplayConfig: () => void;
  setSelectionClearedNotice: (message: string | null) => void;
  getVisualizationPresentationSnapshot: () => VisualizationPresentationSnapshot;
  setSearchQuery: (query: string) => void;
  dismissDeleteConfirmation: () => void;

  // Interaction transaction helpers (group drag/resize/typing into 1 undo entry)
  beginInteraction: () => void;
  commitInteraction: () => void;

  // Zone container geometry/visual mutations (per-diagram ONLY)
  updateDiagramZone: (
    diagramZoneId: string,
    patch: Partial<{
      positionX: number;
      positionY: number;
      width: number;
      height: number;
      visualSettings: ZoneVisualSettings;
    }>,
    options?: { recordHistory?: boolean },
  ) => void;
  updateDiagramZonesGeometryTransient: (
    updates: { id: string; positionX?: number; positionY?: number; width?: number; height?: number }[],
  ) => void;

  // Node mutations
  addNode: (visualType: VisualNodeType, positionX: number, positionY: number) => TopologyNode;
  updateNode: (
    nodeId: string,
    patch: Partial<{
      label: string;
      customLabel: string | null;
      diagramZoneId: string | null;
      visualType: VisualNodeType;
      positionX: number;
      positionY: number;
      width: number;
      height: number;
      styleData: NodeStyleData;
    }>,
    options?: { recordHistory?: boolean },
  ) => void;
  updateNodesGeometryTransient: (
    updates: { id: string; positionX?: number; positionY?: number; width?: number; height?: number }[],
  ) => void;

  // Edge mutations
  addEdge: (sourceNodeId: string, targetNodeId: string, label?: string | null) => TopologyEdge | null;
  reconnectEdge: (edgeId: string, sourceNodeId: string, targetNodeId: string) => void;
  updateEdge: (
    edgeId: string,
    patch: Partial<{
      label: string | null;
      edgeType: EdgeType;
      animated: boolean;
      styleData: EdgeStyleData;
    }>,
    options?: { recordHistory?: boolean },
  ) => void;

  // Annotation mutations
  addAnnotation: (input: {
    annotationType: AnnotationType;
    positionX: number;
    positionY: number;
    width: number;
    height: number;
    content: string;
    styleData?: AnnotationStyleData;
  }) => TopologyAnnotation;
  updateAnnotation: (
    annotationId: string,
    patch: Partial<{
      positionX: number;
      positionY: number;
      width: number;
      height: number;
      content: string;
      styleData: AnnotationStyleData;
      zIndex: number;
    }>,
    options?: { recordHistory?: boolean },
  ) => void;
  updateAnnotationsGeometryTransient: (
    updates: { id: string; positionX?: number; positionY?: number; width?: number; height?: number }[],
  ) => void;

  // Selection bulk mutations
  groupSelectedNodes: () => void;
  ungroupSelectedNodes: () => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  duplicateSelection: () => void;
  requestDeleteSelection: () => void;
  confirmDeleteNodesWithEdges: () => void;
  deleteSelectionImmediate: () => void;

  // History actions
  undo: () => void;
  redo: () => void;
}

function getCurrentSnapshot(state: TopologyStoreState): DiagramSnapshot {
  return captureSnapshot({
    diagramZones: state.diagramZones,
    nodes: state.nodes,
    edges: state.edges,
    annotations: state.annotations,
  });
}

function pushHistory(past: DiagramSnapshot[], snapshot: DiagramSnapshot): DiagramSnapshot[] {
  const next = [...past, snapshot];
  if (next.length > MAX_HISTORY_ENTRIES) {
    return next.slice(next.length - MAX_HISTORY_ENTRIES);
  }
  return next;
}

function buildSelectionSlice(
  nodeIds: string[],
  edgeIds: string[],
  zoneIds: string[],
  annotationIds: string[],
) {
  const uniqueNodes = Array.from(new Set(nodeIds));
  const uniqueEdges = Array.from(new Set(edgeIds));
  const uniqueZones = Array.from(new Set(zoneIds));
  const uniqueAnnotations = Array.from(new Set(annotationIds));
  const totalCount =
    uniqueNodes.length + uniqueEdges.length + uniqueZones.length + uniqueAnnotations.length;
  return {
    selectedNodeIds: uniqueNodes,
    selectedEdgeIds: uniqueEdges,
    selectedZoneIds: uniqueZones,
    selectedAnnotationIds: uniqueAnnotations,
    selectedZoneId: totalCount === 1 && uniqueZones.length === 1 ? uniqueZones[0] : null,
    selectedAnnotationId:
      totalCount === 1 && uniqueAnnotations.length === 1 ? uniqueAnnotations[0] : null,
  };
}

function expandGroupsForSelection(
  state: Pick<TopologyStoreState, 'nodes' | 'diagramZones' | 'annotations'>,
  nodeIds: string[],
  zoneIds: string[],
  annotationIds: string[],
): { nodeIds: string[]; zoneIds: string[]; annotationIds: string[] } {
  const nodeSet = new Set(nodeIds);
  const zoneSet = new Set(zoneIds);
  const annSet = new Set(annotationIds);
  const groupIds = new Set<string>();

  for (const n of state.nodes) {
    if (nodeSet.has(n.id) && n.styleData.group_id) groupIds.add(n.styleData.group_id);
  }
  for (const z of state.diagramZones) {
    if (zoneSet.has(z.id) && z.visualSettings.group_id) groupIds.add(z.visualSettings.group_id);
  }
  for (const a of state.annotations) {
    if (annSet.has(a.id) && a.styleData.group_id) groupIds.add(a.styleData.group_id);
  }

  if (groupIds.size > 0) {
    for (const n of state.nodes) {
      if (n.styleData.group_id && groupIds.has(n.styleData.group_id)) nodeSet.add(n.id);
    }
    for (const z of state.diagramZones) {
      if (z.visualSettings.group_id && groupIds.has(z.visualSettings.group_id)) zoneSet.add(z.id);
    }
    for (const a of state.annotations) {
      if (a.styleData.group_id && groupIds.has(a.styleData.group_id)) annSet.add(a.id);
    }
  }

  return {
    nodeIds: Array.from(nodeSet),
    zoneIds: Array.from(zoneSet),
    annotationIds: Array.from(annSet),
  };
}

export const useTopologyStore = create<TopologyStoreState>((set, get) => ({
  diagramId: null,
  diagramName: '',
  diagramDescription: null,
  diagramEnvironment: 'unspecified',
  diagramEnvironmentReviewRequired: false,
  viewport: { x: 0, y: 0, zoom: 1 },
  diagramZones: [],
  nodes: [],
  edges: [],
  annotations: [],

  past: [],
  future: [],
  interactionOriginSnapshot: null,

  activeTool: 'select',
  activeNodeType: 'generic_server',
  selectedZoneId: null,
  selectedZoneIds: [],
  selectedNodeIds: [],
  selectedEdgeIds: [],
  selectedAnnotationId: null,
  selectedAnnotationIds: [],
  showGrid: true,
  snapToGrid: false,
  showMinimap: true,
  showPortLabels: true,
  visualizationMode: 'infrastructure',
  testingViewEnabled: false,
  visualizationFilters: {
    infrastructure: { ...DEFAULT_FILTERS_BY_MODE.infrastructure },
    network_flow: { ...DEFAULT_FILTERS_BY_MODE.network_flow },
    testing: { ...DEFAULT_FILTERS_BY_MODE.testing },
  },
  displayConfig: {
    componentLabels: { ...DEFAULT_DISPLAY_CONFIG.componentLabels },
    connectionLabels: { ...DEFAULT_DISPLAY_CONFIG.connectionLabels },
    zoneDisplay: { ...DEFAULT_DISPLAY_CONFIG.zoneDisplay },
  },
  selectionClearedNotice: null,
  searchQuery: '',
  clipboard: null,
  pendingDeleteConfirmation: null,
  isDirty: false,
  saveStatus: 'idle',
  saveError: null,
  lastSavedAt: null,

  loadDiagram: (dto) => {
    const loaded = dtoToTopologyState(dto);
    set({
      ...loaded,
      past: [],
      future: [],
      interactionOriginSnapshot: null,
      activeTool: 'select',
      selectedZoneId: null,
      selectedZoneIds: [],
      selectedNodeIds: [],
      selectedEdgeIds: [],
      selectedAnnotationId: null,
      selectedAnnotationIds: [],
      pendingDeleteConfirmation: null,
      isDirty: false,
      saveStatus: 'saved',
      saveError: null,
    });
  },

  syncLinkedComponentsFromDto: (dto) => {
    set((state) => {
      if (state.diagramId !== dto.id) return state;

      const freshNodeCompById = new Map(dto.nodes.map((n) => [n.id, n.component ?? null]));
      const freshCompById = new Map(
        dto.nodes.filter((n) => n.component).map((n) => [n.component!.id, n.component!]),
      );
      const freshZoneById = new Map(
        (dto.zones ?? []).filter((z) => z.zone).map((z) => [z.zone!.id, z.zone!]),
      );
      const freshConnById = new Map(
        dto.edges.filter((e) => e.connection).map((e) => [e.connection!.id, e.connection!]),
      );

      return {
        diagramZones: state.diagramZones.map((dz) => {
          const fresh = freshZoneById.get(dz.zoneId) ?? dz.linkedZone;
          return fresh === dz.linkedZone ? dz : { ...dz, linkedZone: fresh };
        }),
        nodes: state.nodes.map((node) => {
          if (!node.componentId) return node;
          const fresh =
            freshNodeCompById.get(node.id) ??
            freshCompById.get(node.componentId) ??
            node.linkedComponent;
          return fresh === node.linkedComponent ? node : { ...node, linkedComponent: fresh };
        }),
        edges: state.edges.map((edge) => {
          if (!edge.connectionId) return edge;
          const fresh = freshConnById.get(edge.connectionId) ?? edge.linkedConnection;
          return fresh === edge.linkedConnection ? edge : { ...edge, linkedConnection: fresh };
        }),
      };
    });
  },

  upsertPersistedDiagramZone: (dzDto) => {
    const mapped = diagramZoneDtoToState(dzDto);
    set((state) => {
      const exists = state.diagramZones.some((z) => z.id === mapped.id);
      return {
        diagramZones: exists
          ? state.diagramZones.map((z) => (z.id === mapped.id ? mapped : z))
          : [...state.diagramZones, mapped],
        selectedZoneId: mapped.id,
        selectedZoneIds: [mapped.id],
        selectedNodeIds: [],
        selectedEdgeIds: [],
        selectedAnnotationId: null,
        selectedAnnotationIds: [],
      };
    });
  },

  removeDiagramZoneLocal: (diagramZoneId) => {
    set((state) => {
      const nextZones = state.selectedZoneIds.filter((id) => id !== diagramZoneId);
      return {
        diagramZones: state.diagramZones.filter((z) => z.id !== diagramZoneId),
        nodes: state.nodes.map((n) =>
          n.diagramZoneId === diagramZoneId ? { ...n, diagramZoneId: null } : n,
        ),
        ...buildSelectionSlice(
          state.selectedNodeIds,
          state.selectedEdgeIds,
          nextZones,
          state.selectedAnnotationIds,
        ),
      };
    });
  },

  upsertPersistedNode: (nodeDto) => {
    const mapped = nodeDtoToTopologyNode(nodeDto);
    set((state) => {
      const exists = state.nodes.some((n) => n.id === mapped.id);
      const nextNodes = exists
        ? state.nodes.map((n) => (n.id === mapped.id ? mapped : n))
        : [...state.nodes, mapped];
      return {
        nodes: nextNodes,
        ...buildSelectionSlice([mapped.id], [], [], []),
      };
    });
  },

  upsertPersistedEdge: (edgeDto) => {
    const mapped = edgeDtoToTopologyEdge(edgeDto);
    set((state) => {
      const exists = state.edges.some((e) => e.id === mapped.id);
      const nextEdges = exists
        ? state.edges.map((e) => (e.id === mapped.id ? mapped : e))
        : [...state.edges, mapped];
      return {
        edges: nextEdges,
        ...buildSelectionSlice([], [mapped.id], [], []),
      };
    });
  },

  clearDiagram: () =>
    set({
      diagramId: null,
      diagramName: '',
      diagramDescription: null,
      diagramEnvironment: 'unspecified',
      diagramEnvironmentReviewRequired: false,
      viewport: { x: 0, y: 0, zoom: 1 },
      diagramZones: [],
      nodes: [],
      edges: [],
      annotations: [],
      past: [],
      future: [],
      interactionOriginSnapshot: null,
      ...buildSelectionSlice([], [], [], []),
      pendingDeleteConfirmation: null,
      isDirty: false,
      saveStatus: 'idle',
      saveError: null,
      lastSavedAt: null,
    }),

  setDiagramMetadata: (name, description) =>
    set({ diagramName: name, diagramDescription: description }),

  markSaving: () => set({ saveStatus: 'saving', saveError: null }),

  markSaved: (dto) => {
    const synced = dtoToTopologyState(dto);
    set({
      diagramName: synced.diagramName,
      diagramDescription: synced.diagramDescription,
      diagramEnvironment: synced.diagramEnvironment,
      diagramEnvironmentReviewRequired: synced.diagramEnvironmentReviewRequired,
      diagramZones: synced.diagramZones,
      nodes: synced.nodes,
      edges: synced.edges,
      annotations: synced.annotations,
      lastSavedAt: synced.lastSavedAt,
      isDirty: false,
      saveStatus: 'saved',
      saveError: null,
    });
  },

  markSaveError: (message) =>
    set({
      saveStatus: 'error',
      saveError: message,
      isDirty: true,
    }),

  setActiveTool: (tool) => set({ activeTool: tool }),
  setActiveNodeType: (type) => set({ activeNodeType: type }),
  setViewport: (viewport) => set({ viewport }),

  selectDiagramZone: (diagramZoneId) =>
    set((state) => {
      if (!diagramZoneId) {
        return buildSelectionSlice([], [], [], []);
      }
      const expanded = expandGroupsForSelection(state, [], [diagramZoneId], []);
      return buildSelectionSlice(expanded.nodeIds, [], expanded.zoneIds, expanded.annotationIds);
    }),

  setSelection: (nodeIds, edgeIds) =>
    set((state) => {
      const hasGraph = nodeIds.length > 0 || edgeIds.length > 0;
      const nextZones = hasGraph ? [] : state.selectedZoneIds;
      const nextAnns = hasGraph ? [] : state.selectedAnnotationIds;
      return buildSelectionSlice(nodeIds, edgeIds, nextZones, nextAnns);
    }),

  setUnifiedSelection: (selection, options) =>
    set((state) => {
      const rawNodes = selection.nodeIds ?? state.selectedNodeIds;
      const rawEdges = selection.edgeIds ?? state.selectedEdgeIds;
      const rawZones = selection.zoneIds ?? state.selectedZoneIds;
      const rawAnns = selection.annotationIds ?? state.selectedAnnotationIds;
      if (options?.expandGroups) {
        const expanded = expandGroupsForSelection(state, rawNodes, rawZones, rawAnns);
        return buildSelectionSlice(
          expanded.nodeIds,
          rawEdges,
          expanded.zoneIds,
          expanded.annotationIds,
        );
      }
      return buildSelectionSlice(rawNodes, rawEdges, rawZones, rawAnns);
    }),

  selectAnnotation: (annotationId) =>
    set((state) => {
      if (!annotationId) {
        return buildSelectionSlice([], [], [], []);
      }
      const expanded = expandGroupsForSelection(state, [], [], [annotationId]);
      return buildSelectionSlice(expanded.nodeIds, [], expanded.zoneIds, expanded.annotationIds);
    }),

  toggleAnnotationSelection: (annotationId, additive) =>
    set((state) => {
      if (!additive) {
        const expanded = expandGroupsForSelection(state, [], [], [annotationId]);
        return buildSelectionSlice(expanded.nodeIds, [], expanded.zoneIds, expanded.annotationIds);
      }

      const target = state.annotations.find((a) => a.id === annotationId);
      const gid = target?.styleData.group_id ?? null;
      const isAlreadySelected = state.selectedAnnotationIds.includes(annotationId);

      if (isAlreadySelected) {
        const nextNodes = gid
          ? state.selectedNodeIds.filter(
              (id) => state.nodes.find((n) => n.id === id)?.styleData.group_id !== gid,
            )
          : state.selectedNodeIds;
        const nextZones = gid
          ? state.selectedZoneIds.filter(
              (id) => state.diagramZones.find((z) => z.id === id)?.visualSettings.group_id !== gid,
            )
          : state.selectedZoneIds;
        const nextAnns = gid
          ? state.selectedAnnotationIds.filter(
              (id) => state.annotations.find((a) => a.id === id)?.styleData.group_id !== gid,
            )
          : state.selectedAnnotationIds.filter((id) => id !== annotationId);
        return buildSelectionSlice(nextNodes, state.selectedEdgeIds, nextZones, nextAnns);
      }

      const expanded = expandGroupsForSelection(
        state,
        state.selectedNodeIds,
        state.selectedZoneIds,
        [...state.selectedAnnotationIds, annotationId],
      );
      return buildSelectionSlice(
        expanded.nodeIds,
        state.selectedEdgeIds,
        expanded.zoneIds,
        expanded.annotationIds,
      );
    }),

  selectAll: () =>
    set((state) =>
      buildSelectionSlice(
        state.nodes.map((n) => n.id),
        state.edges.map((e) => e.id),
        state.diagramZones.map((z) => z.id),
        state.annotations.map((a) => a.id),
      ),
    ),

  clearSelection: () =>
    set({
      ...buildSelectionSlice([], [], [], []),
      pendingDeleteConfirmation: null,
    }),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
  toggleSnapToGrid: () => set((state) => ({ snapToGrid: !state.snapToGrid })),
  toggleMinimap: () => set((state) => ({ showMinimap: !state.showMinimap })),
  togglePortLabels: () => set((state) => ({ showPortLabels: !state.showPortLabels })),
  setVisualizationMode: (mode) =>
    set({
      visualizationMode: mode,
      testingViewEnabled: mode === 'testing',
      selectionClearedNotice: null,
    }),
  toggleTestingView: () =>
    set((state) => {
      const nextMode: VisualizationMode =
        state.visualizationMode === 'testing' ? 'infrastructure' : 'testing';
      return {
        visualizationMode: nextMode,
        testingViewEnabled: nextMode === 'testing',
        selectionClearedNotice: null,
      };
    }),
  updateInfrastructureFilters: (patch) =>
    set((state) => ({
      visualizationFilters: {
        ...state.visualizationFilters,
        infrastructure: { ...state.visualizationFilters.infrastructure, ...patch },
      },
    })),
  updateNetworkFlowFilters: (patch) =>
    set((state) => ({
      visualizationFilters: {
        ...state.visualizationFilters,
        network_flow: { ...state.visualizationFilters.network_flow, ...patch },
      },
    })),
  updateTestingFilters: (patch) =>
    set((state) => ({
      visualizationFilters: {
        ...state.visualizationFilters,
        testing: { ...state.visualizationFilters.testing, ...patch },
      },
    })),
  resetActiveModeFilters: () =>
    set((state) => {
      const mode = state.visualizationMode;
      return {
        visualizationFilters: {
          ...state.visualizationFilters,
          [mode]:
            mode === 'infrastructure'
              ? { ...DEFAULT_INFRASTRUCTURE_FILTERS }
              : mode === 'network_flow'
                ? { ...DEFAULT_NETWORK_FLOW_FILTERS }
                : { ...DEFAULT_TESTING_FILTERS },
        },
        selectionClearedNotice: null,
      };
    }),
  updateComponentLabelDisplay: (patch) =>
    set((state) => ({
      displayConfig: {
        ...state.displayConfig,
        componentLabels: { ...state.displayConfig.componentLabels, ...patch },
      },
    })),
  updateConnectionLabelDisplay: (patch) =>
    set((state) => ({
      displayConfig: {
        ...state.displayConfig,
        connectionLabels: { ...state.displayConfig.connectionLabels, ...patch },
      },
    })),
  updateZoneDisplay: (patch) =>
    set((state) => ({
      displayConfig: {
        ...state.displayConfig,
        zoneDisplay: { ...state.displayConfig.zoneDisplay, ...patch },
      },
    })),
  resetDisplayConfig: () =>
    set({
      displayConfig: {
        componentLabels: { ...DEFAULT_DISPLAY_CONFIG.componentLabels },
        connectionLabels: { ...DEFAULT_DISPLAY_CONFIG.connectionLabels },
        zoneDisplay: { ...DEFAULT_DISPLAY_CONFIG.zoneDisplay },
      },
    }),
  setSelectionClearedNotice: (message) => set({ selectionClearedNotice: message }),
  getVisualizationPresentationSnapshot: () => {
    const state = get();
    return {
      diagramId: state.diagramId,
      mode: state.visualizationMode,
      filters: state.visualizationFilters,
      displayConfig: state.displayConfig,
    };
  },
  setSearchQuery: (query) => set({ searchQuery: query }),
  dismissDeleteConfirmation: () => set({ pendingDeleteConfirmation: null }),

  beginInteraction: () => {
    const state = get();
    if (state.interactionOriginSnapshot === null) {
      set({ interactionOriginSnapshot: getCurrentSnapshot(state) });
    }
  },

  commitInteraction: () => {
    const state = get();
    const origin = state.interactionOriginSnapshot;
    if (!origin) return;
    const current = getCurrentSnapshot(state);
    if (!snapshotsEqual(origin, current)) {
      set({
        past: pushHistory(state.past, origin),
        future: [],
        interactionOriginSnapshot: null,
        isDirty: true,
        saveStatus: 'idle',
      });
    } else {
      set({ interactionOriginSnapshot: null });
    }
  },

  updateDiagramZone: (diagramZoneId, patch, options) => {
    const state = get();
    if (!state.diagramZones.some((z) => z.id === diagramZoneId)) return;
    const recordHistory = options?.recordHistory ?? true;
    const prevSnapshot = recordHistory ? getCurrentSnapshot(state) : null;

    set({
      diagramZones: state.diagramZones.map((dz) => {
        if (dz.id !== diagramZoneId) return dz;
        return {
          ...dz,
          ...(patch.positionX !== undefined ? { positionX: patch.positionX } : {}),
          ...(patch.positionY !== undefined ? { positionY: patch.positionY } : {}),
          ...(patch.width !== undefined ? { width: Math.max(160, patch.width) } : {}),
          ...(patch.height !== undefined ? { height: Math.max(120, patch.height) } : {}),
          ...(patch.visualSettings !== undefined
            ? { visualSettings: { ...dz.visualSettings, ...patch.visualSettings } }
            : {}),
        };
      }),
      ...(prevSnapshot ? { past: pushHistory(state.past, prevSnapshot), future: [] } : {}),
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  updateDiagramZonesGeometryTransient: (updates) => {
    if (updates.length === 0) return;
    const updateMap = new Map(updates.map((u) => [u.id, u]));
    set((state) => ({
      diagramZones: state.diagramZones.map((dz) => {
        const u = updateMap.get(dz.id);
        if (!u) return dz;
        return {
          ...dz,
          ...(u.positionX !== undefined ? { positionX: u.positionX } : {}),
          ...(u.positionY !== undefined ? { positionY: u.positionY } : {}),
          ...(u.width !== undefined ? { width: Math.max(160, u.width) } : {}),
          ...(u.height !== undefined ? { height: Math.max(120, u.height) } : {}),
        };
      }),
    }));
  },

  addNode: (visualType, positionX, positionY) => {
    const state = get();
    const meta = VISUAL_NODE_TYPES[visualType];
    const count = state.nodes.filter((n) => n.visualType === visualType).length + 1;
    const newNode: TopologyNode = {
      id: createEntityId('node'),
      componentId: null,
      diagramZoneId: null,
      label: `${meta.shortLabel} ${count}`,
      customLabel: null,
      visualType,
      positionX: snapValue(positionX, state.snapToGrid),
      positionY: snapValue(positionY, state.snapToGrid),
      width: meta.defaultWidth,
      height: meta.defaultHeight,
      styleData: {},
      linkedComponent: null,
    };

    const prevSnapshot = getCurrentSnapshot(state);
    set({
      nodes: [...state.nodes, newNode],
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      ...buildSelectionSlice([newNode.id], [], [], []),
      isDirty: true,
      saveStatus: 'idle',
    });
    return newNode;
  },

  updateNode: (nodeId, patch, options) => {
    const state = get();
    if (!state.nodes.some((n) => n.id === nodeId)) return;

    const recordHistory = options?.recordHistory ?? true;
    const prevSnapshot = recordHistory ? getCurrentSnapshot(state) : null;

    set({
      nodes: state.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        return {
          ...node,
          ...(patch.label !== undefined ? { label: patch.label } : {}),
          ...(patch.customLabel !== undefined ? { customLabel: patch.customLabel } : {}),
          ...(patch.diagramZoneId !== undefined ? { diagramZoneId: patch.diagramZoneId } : {}),
          ...(patch.visualType !== undefined ? { visualType: patch.visualType } : {}),
          ...(patch.positionX !== undefined ? { positionX: patch.positionX } : {}),
          ...(patch.positionY !== undefined ? { positionY: patch.positionY } : {}),
          ...(patch.width !== undefined ? { width: Math.max(80, patch.width) } : {}),
          ...(patch.height !== undefined ? { height: Math.max(44, patch.height) } : {}),
          ...(patch.styleData !== undefined
            ? { styleData: { ...node.styleData, ...patch.styleData } }
            : {}),
        };
      }),
      ...(prevSnapshot ? { past: pushHistory(state.past, prevSnapshot), future: [] } : {}),
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  updateNodesGeometryTransient: (updates) => {
    if (updates.length === 0) return;
    const updateMap = new Map(updates.map((u) => [u.id, u]));
    set((state) => ({
      nodes: state.nodes.map((node) => {
        const u = updateMap.get(node.id);
        if (!u) return node;
        return {
          ...node,
          ...(u.positionX !== undefined ? { positionX: u.positionX } : {}),
          ...(u.positionY !== undefined ? { positionY: u.positionY } : {}),
          ...(u.width !== undefined ? { width: Math.max(80, u.width) } : {}),
          ...(u.height !== undefined ? { height: Math.max(44, u.height) } : {}),
        };
      }),
    }));
  },

  addEdge: (sourceNodeId, targetNodeId, label = null) => {
    const state = get();
    const sourceExists = state.nodes.some((n) => n.id === sourceNodeId);
    const targetExists = state.nodes.some((n) => n.id === targetNodeId);
    if (!sourceExists || !targetExists || sourceNodeId === targetNodeId) {
      return null;
    }

    const newEdge: TopologyEdge = {
      id: createEntityId('edge'),
      connectionId: null,
      sourceNodeId,
      targetNodeId,
      label,
      edgeType: 'smoothstep',
      animated: false,
      styleData: {
        stroke_color: '#475569',
        stroke_width: 2,
        stroke_style: 'solid',
      },
      linkedConnection: null,
    };

    const prevSnapshot = getCurrentSnapshot(state);
    set({
      edges: [...state.edges, newEdge],
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      ...buildSelectionSlice([], [newEdge.id], [], []),
      isDirty: true,
      saveStatus: 'idle',
    });
    return newEdge;
  },

  reconnectEdge: (edgeId, sourceNodeId, targetNodeId) => {
    const state = get();
    if (sourceNodeId === targetNodeId) return;
    if (!state.nodes.some((n) => n.id === sourceNodeId)) return;
    if (!state.nodes.some((n) => n.id === targetNodeId)) return;
    const targetEdge = state.edges.find((e) => e.id === edgeId);
    if (!targetEdge) return;
    if (targetEdge.sourceNodeId === sourceNodeId && targetEdge.targetNodeId === targetNodeId) return;

    const prevSnapshot = getCurrentSnapshot(state);
    set({
      edges: state.edges.map((edge) =>
        edge.id === edgeId ? { ...edge, sourceNodeId, targetNodeId } : edge,
      ),
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  updateEdge: (edgeId, patch, options) => {
    const state = get();
    if (!state.edges.some((e) => e.id === edgeId)) return;

    const recordHistory = options?.recordHistory ?? true;
    const prevSnapshot = recordHistory ? getCurrentSnapshot(state) : null;
    set({
      edges: state.edges.map((edge) => {
        if (edge.id !== edgeId) return edge;
        return {
          ...edge,
          ...(patch.label !== undefined ? { label: patch.label } : {}),
          ...(patch.edgeType !== undefined ? { edgeType: patch.edgeType } : {}),
          ...(patch.animated !== undefined ? { animated: patch.animated } : {}),
          ...(patch.styleData !== undefined
            ? { styleData: { ...edge.styleData, ...patch.styleData } }
            : {}),
        };
      }),
      ...(prevSnapshot ? { past: pushHistory(state.past, prevSnapshot), future: [] } : {}),
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  addAnnotation: (input) => {
    const state = get();
    const maxZ = state.annotations.reduce((acc, a) => Math.max(acc, a.zIndex), 0);
    const newAnnotation: TopologyAnnotation = {
      id: createEntityId('ann'),
      annotationType: input.annotationType,
      positionX: input.positionX,
      positionY: input.positionY,
      width: Math.max(8, input.width),
      height: Math.max(8, input.height),
      content: input.content,
      styleData: input.styleData ?? {},
      zIndex: maxZ + 1,
    };

    const prevSnapshot = getCurrentSnapshot(state);
    set({
      annotations: [...state.annotations, newAnnotation],
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      ...buildSelectionSlice([], [], [], [newAnnotation.id]),
      isDirty: true,
      saveStatus: 'idle',
    });
    return newAnnotation;
  },

  updateAnnotation: (annotationId, patch, options) => {
    const state = get();
    if (!state.annotations.some((a) => a.id === annotationId)) return;

    const recordHistory = options?.recordHistory ?? true;
    const prevSnapshot = recordHistory ? getCurrentSnapshot(state) : null;

    set({
      annotations: state.annotations.map((ann) => {
        if (ann.id !== annotationId) return ann;
        return {
          ...ann,
          ...(patch.positionX !== undefined ? { positionX: patch.positionX } : {}),
          ...(patch.positionY !== undefined ? { positionY: patch.positionY } : {}),
          ...(patch.width !== undefined ? { width: Math.max(8, patch.width) } : {}),
          ...(patch.height !== undefined ? { height: Math.max(8, patch.height) } : {}),
          ...(patch.content !== undefined ? { content: patch.content } : {}),
          ...(patch.zIndex !== undefined ? { zIndex: patch.zIndex } : {}),
          ...(patch.styleData !== undefined
            ? { styleData: { ...ann.styleData, ...patch.styleData } }
            : {}),
        };
      }),
      ...(prevSnapshot ? { past: pushHistory(state.past, prevSnapshot), future: [] } : {}),
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  updateAnnotationsGeometryTransient: (updates) => {
    if (updates.length === 0) return;
    const updateMap = new Map(updates.map((u) => [u.id, u]));
    set((state) => ({
      annotations: state.annotations.map((ann) => {
        const u = updateMap.get(ann.id);
        if (!u) return ann;
        return {
          ...ann,
          ...(u.positionX !== undefined ? { positionX: u.positionX } : {}),
          ...(u.positionY !== undefined ? { positionY: u.positionY } : {}),
          ...(u.width !== undefined ? { width: Math.max(8, u.width) } : {}),
          ...(u.height !== undefined ? { height: Math.max(8, u.height) } : {}),
        };
      }),
    }));
  },

  groupSelectedNodes: () => {
    const state = get();
    const totalGroupable =
      state.selectedNodeIds.length +
      state.selectedZoneIds.length +
      state.selectedAnnotationIds.length;
    if (totalGroupable < 2) return;

    const selectedNodeSet = new Set(state.selectedNodeIds);
    const selectedZoneSet = new Set(state.selectedZoneIds);
    const selectedAnnSet = new Set(state.selectedAnnotationIds);
    const groupId = createEntityId('grp');
    const prevSnapshot = getCurrentSnapshot(state);

    set({
      nodes: state.nodes.map((n) =>
        selectedNodeSet.has(n.id) ? { ...n, styleData: { ...n.styleData, group_id: groupId } } : n,
      ),
      diagramZones: state.diagramZones.map((z) =>
        selectedZoneSet.has(z.id)
          ? { ...z, visualSettings: { ...z.visualSettings, group_id: groupId } }
          : z,
      ),
      annotations: state.annotations.map((a) =>
        selectedAnnSet.has(a.id) ? { ...a, styleData: { ...a.styleData, group_id: groupId } } : a,
      ),
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  ungroupSelectedNodes: () => {
    const state = get();
    const selectedNodeSet = new Set(state.selectedNodeIds);
    const selectedZoneSet = new Set(state.selectedZoneIds);
    const selectedAnnSet = new Set(state.selectedAnnotationIds);
    if (selectedNodeSet.size === 0 && selectedZoneSet.size === 0 && selectedAnnSet.size === 0) {
      return;
    }

    const targetGroupIds = new Set<string>();
    for (const n of state.nodes) {
      if (selectedNodeSet.has(n.id) && n.styleData.group_id) {
        targetGroupIds.add(n.styleData.group_id);
      }
    }
    for (const z of state.diagramZones) {
      if (selectedZoneSet.has(z.id) && z.visualSettings.group_id) {
        targetGroupIds.add(z.visualSettings.group_id);
      }
    }
    for (const a of state.annotations) {
      if (selectedAnnSet.has(a.id) && a.styleData.group_id) {
        targetGroupIds.add(a.styleData.group_id);
      }
    }
    if (targetGroupIds.size === 0) return;

    const prevSnapshot = getCurrentSnapshot(state);
    set({
      nodes: state.nodes.map((n) =>
        n.styleData.group_id && targetGroupIds.has(n.styleData.group_id)
          ? { ...n, styleData: { ...n.styleData, group_id: null } }
          : n,
      ),
      diagramZones: state.diagramZones.map((z) =>
        z.visualSettings.group_id && targetGroupIds.has(z.visualSettings.group_id)
          ? { ...z, visualSettings: { ...z.visualSettings, group_id: null } }
          : z,
      ),
      annotations: state.annotations.map((a) =>
        a.styleData.group_id && targetGroupIds.has(a.styleData.group_id)
          ? { ...a, styleData: { ...a.styleData, group_id: null } }
          : a,
      ),
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  copySelection: () => {
    const state = get();
    if (state.selectedNodeIds.length === 0 && state.selectedAnnotationIds.length === 0) return;

    const selectedNodeSet = new Set(state.selectedNodeIds);
    const selectedAnnSet = new Set(state.selectedAnnotationIds);

    const copiedNodes = state.nodes
      .filter((n) => selectedNodeSet.has(n.id))
      .map((n) => ({ ...n, styleData: { ...n.styleData } }));

    const copiedEdges = state.edges
      .filter((e) => selectedNodeSet.has(e.sourceNodeId) && selectedNodeSet.has(e.targetNodeId))
      .map((e) => ({ ...e, styleData: { ...e.styleData } }));

    const copiedAnnotations = state.annotations
      .filter((a) => selectedAnnSet.has(a.id))
      .map((a) => ({ ...a, styleData: { ...a.styleData } }));

    if (copiedNodes.length === 0 && copiedAnnotations.length === 0) return;

    set({
      clipboard: {
        nodes: copiedNodes,
        edges: copiedEdges,
        annotations: copiedAnnotations,
        pasteCount: 0,
      },
    });
  },

  pasteClipboard: () => {
    const state = get();
    const clip = state.clipboard;
    if (!clip || (clip.nodes.length === 0 && clip.annotations.length === 0)) return;

    const nextPasteCount = clip.pasteCount + 1;
    const offset = 28 * nextPasteCount;
    const prevSnapshot = getCurrentSnapshot(state);

    // Remap group_ids for pasted multi-item groups so pasted copies form independent groups
    const totalPastedGroupables = clip.nodes.length + clip.annotations.length;
    const groupIdMap = new Map<string, string>();
    const mapGroupId = (oldGroupId: string | null | undefined): string | null => {
      if (!oldGroupId || totalPastedGroupables < 2) return null;
      let mapped = groupIdMap.get(oldGroupId);
      if (!mapped) {
        mapped = createEntityId('grp');
        groupIdMap.set(oldGroupId, mapped);
      }
      return mapped;
    };

    const nodeIdMap = new Map<string, string>();
    const pastedNodes: TopologyNode[] = [];
    for (const node of clip.nodes) {
      const newId = createEntityId('node');
      nodeIdMap.set(node.id, newId);
      pastedNodes.push({
        ...node,
        id: newId,
        componentId: null,
        diagramZoneId: null,
        customLabel: null,
        linkedComponent: null,
        label: `${node.linkedComponent?.name ?? node.label} (Copy)`,
        positionX: snapValue(node.positionX + offset, state.snapToGrid),
        positionY: snapValue(node.positionY + offset, state.snapToGrid),
        styleData: {
          ...node.styleData,
          group_id: mapGroupId(node.styleData.group_id),
        },
      });
    }

    const pastedEdges: TopologyEdge[] = [];
    for (const edge of clip.edges) {
      const mappedSource = nodeIdMap.get(edge.sourceNodeId);
      const mappedTarget = nodeIdMap.get(edge.targetNodeId);
      if (mappedSource && mappedTarget) {
        pastedEdges.push({
          ...edge,
          id: createEntityId('edge'),
          connectionId: null,
          linkedConnection: null,
          sourceNodeId: mappedSource,
          targetNodeId: mappedTarget,
          styleData: { ...edge.styleData },
        });
      }
    }

    let maxZ = state.annotations.reduce((acc, a) => Math.max(acc, a.zIndex), 0);
    const pastedAnnotations: TopologyAnnotation[] = [];
    for (const ann of clip.annotations) {
      maxZ += 1;
      pastedAnnotations.push({
        ...ann,
        id: createEntityId('ann'),
        positionX: snapValue(ann.positionX + offset, state.snapToGrid),
        positionY: snapValue(ann.positionY + offset, state.snapToGrid),
        styleData: {
          ...ann.styleData,
          group_id: mapGroupId(ann.styleData.group_id),
        },
        zIndex: maxZ,
      });
    }

    set({
      nodes: [...state.nodes, ...pastedNodes],
      edges: [...state.edges, ...pastedEdges],
      annotations: [...state.annotations, ...pastedAnnotations],
      clipboard: { ...clip, pasteCount: nextPasteCount },
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      ...buildSelectionSlice(
        pastedNodes.map((n) => n.id),
        pastedEdges.map((e) => e.id),
        [],
        pastedAnnotations.map((a) => a.id),
      ),
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  duplicateSelection: () => {
    const state = get();
    if (state.selectedNodeIds.length === 0 && state.selectedAnnotationIds.length === 0) return;

    const prevSnapshot = getCurrentSnapshot(state);

    if (state.selectedAnnotationIds.length > 0 && state.selectedNodeIds.length === 0) {
      const selectedAnnSet = new Set(state.selectedAnnotationIds);
      const copies: TopologyAnnotation[] = [];
      let maxZ = state.annotations.reduce((acc, a) => Math.max(acc, a.zIndex), 0);
      for (const source of state.annotations) {
        if (!selectedAnnSet.has(source.id)) continue;
        maxZ += 1;
        copies.push({
          ...source,
          id: createEntityId('ann'),
          positionX: source.positionX + 24,
          positionY: source.positionY + 24,
          styleData: { ...source.styleData, group_id: null },
          zIndex: maxZ,
        });
      }
      if (copies.length === 0) return;
      set({
        annotations: [...state.annotations, ...copies],
        past: pushHistory(state.past, prevSnapshot),
        future: [],
        ...buildSelectionSlice([], [], [], copies.map((c) => c.id)),
        isDirty: true,
        saveStatus: 'idle',
      });
      return;
    }

    const selectedSet = new Set(state.selectedNodeIds);
    const idMap = new Map<string, string>();
    const duplicatedNodes: TopologyNode[] = [];

    for (const node of state.nodes) {
      if (!selectedSet.has(node.id)) continue;
      const newId = createEntityId('node');
      idMap.set(node.id, newId);
      duplicatedNodes.push({
        ...node,
        id: newId,
        componentId: null,
        diagramZoneId: null,
        customLabel: null,
        linkedComponent: null,
        label: `${node.linkedComponent?.name ?? node.label} (Copy)`,
        positionX: node.positionX + 32,
        positionY: node.positionY + 32,
        styleData: { ...node.styleData, group_id: null },
      });
    }

    const duplicatedEdges: TopologyEdge[] = [];
    for (const edge of state.edges) {
      const mappedSource = idMap.get(edge.sourceNodeId);
      const mappedTarget = idMap.get(edge.targetNodeId);
      if (mappedSource && mappedTarget) {
        duplicatedEdges.push({
          ...edge,
          id: createEntityId('edge'),
          connectionId: null,
          linkedConnection: null,
          sourceNodeId: mappedSource,
          targetNodeId: mappedTarget,
          styleData: { ...edge.styleData },
        });
      }
    }

    set({
      nodes: [...state.nodes, ...duplicatedNodes],
      edges: [...state.edges, ...duplicatedEdges],
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      selectedNodeIds: duplicatedNodes.map((n) => n.id),
      selectedEdgeIds: duplicatedEdges.map((e) => e.id),
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  requestDeleteSelection: () => {
    const state = get();
    if (state.selectedNodeIds.length > 0) {
      const nodeSet = new Set(state.selectedNodeIds);
      const dependentEdges = state.edges.filter(
        (e) => nodeSet.has(e.sourceNodeId) || nodeSet.has(e.targetNodeId),
      );
      if (dependentEdges.length > 0) {
        set({
          pendingDeleteConfirmation: {
            nodeIds: [...state.selectedNodeIds],
            dependentEdgeCount: dependentEdges.length,
          },
        });
        return;
      }
    }
    get().deleteSelectionImmediate();
  },

  confirmDeleteNodesWithEdges: () => {
    const state = get();
    const pending = state.pendingDeleteConfirmation;
    if (!pending) return;

    const prevSnapshot = getCurrentSnapshot(state);
    const nodeSet = new Set(pending.nodeIds);
    const edgeSet = new Set(state.selectedEdgeIds);

    set({
      nodes: state.nodes.filter((n) => !nodeSet.has(n.id)),
      edges: state.edges.filter(
        (e) =>
          !edgeSet.has(e.id) &&
          !nodeSet.has(e.sourceNodeId) &&
          !nodeSet.has(e.targetNodeId),
      ),
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      selectedNodeIds: [],
      selectedEdgeIds: [],
      pendingDeleteConfirmation: null,
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  deleteSelectionImmediate: () => {
    const state = get();
    const hasNodes = state.selectedNodeIds.length > 0;
    const hasEdges = state.selectedEdgeIds.length > 0;
    const hasAnnotations = state.selectedAnnotationIds.length > 0;
    if (!hasNodes && !hasEdges && !hasAnnotations) return;

    const prevSnapshot = getCurrentSnapshot(state);
    const nodeSet = new Set(state.selectedNodeIds);
    const edgeSet = new Set(state.selectedEdgeIds);
    const annSet = new Set(state.selectedAnnotationIds);

    set({
      nodes: hasNodes ? state.nodes.filter((n) => !nodeSet.has(n.id)) : state.nodes,
      edges:
        hasNodes || hasEdges
          ? state.edges.filter(
              (e) =>
                !edgeSet.has(e.id) &&
                !nodeSet.has(e.sourceNodeId) &&
                !nodeSet.has(e.targetNodeId),
            )
          : state.edges,
      annotations: hasAnnotations
        ? state.annotations.filter((a) => !annSet.has(a.id))
        : state.annotations,
      past: pushHistory(state.past, prevSnapshot),
      future: [],
      ...buildSelectionSlice([], [], [], []),
      pendingDeleteConfirmation: null,
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  undo: () => {
    if (get().interactionOriginSnapshot !== null) {
      get().commitInteraction();
    }
    const state = get();
    if (state.past.length === 0) return;

    const previous = state.past[state.past.length - 1];
    const current = getCurrentSnapshot(state);
    const restored = captureSnapshot(previous);

    set({
      diagramZones: restored.diagramZones,
      nodes: restored.nodes,
      edges: restored.edges,
      annotations: restored.annotations,
      past: state.past.slice(0, -1),
      future: [current, ...state.future].slice(0, MAX_HISTORY_ENTRIES),
      ...buildSelectionSlice([], [], [], []),
      pendingDeleteConfirmation: null,
      isDirty: true,
      saveStatus: 'idle',
    });
  },

  redo: () => {
    if (get().interactionOriginSnapshot !== null) {
      get().commitInteraction();
    }
    const state = get();
    if (state.future.length === 0) return;

    const next = state.future[0];
    const current = getCurrentSnapshot(state);
    const restored = captureSnapshot(next);

    set({
      diagramZones: restored.diagramZones,
      nodes: restored.nodes,
      edges: restored.edges,
      annotations: restored.annotations,
      past: pushHistory(state.past, current),
      future: state.future.slice(1),
      ...buildSelectionSlice([], [], [], []),
      pendingDeleteConfirmation: null,
      isDirty: true,
      saveStatus: 'idle',
    });
  },
}));
