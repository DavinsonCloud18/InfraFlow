import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { AlertTriangle, Plus } from 'lucide-react';
import {
  createConnection,
  type SaveConnectionPayload,
} from '@/modules/connections/services/connectionsApi';
import { ExportModal } from '@/modules/export/ExportModal';
import type { CreateComponentPayload } from '@/modules/inventory/services/componentsApi';
import type { EnvironmentType } from '@/modules/inventory/types';
import {
  NetworkTestModal,
  type NetworkTestModalContext,
} from '@/modules/testing/components/NetworkTestModal';
import { TestRecordDetailModal } from '@/modules/testing/components/TestRecordDetailModal';
import { getConnectionsTestingSummaries } from '@/modules/testing/services/networkTestsApi';
import type { NetworkTestDto } from '@/modules/testing/types';
import {
  addComponentNodeToDiagram,
  addConnectionToDiagram,
  addZoneToDiagram,
  createDiagram,
  deleteDiagram,
  getDiagram,
  linkEdgeConnection,
  linkNodeComponent,
  listDiagrams,
  removeZoneFromDiagram,
  saveDiagramContent,
  setNodeDiagramZone,
  updateDiagram,
} from '@/services/api/diagrams';
import { AddComponentModal } from '@/modules/topology/components/AddComponentModal';
import { AddConnectionModal } from '@/modules/topology/components/AddConnectionModal';
import { AddZoneModal } from '@/modules/topology/components/AddZoneModal';
import { DiagramListModal } from '@/modules/topology/components/DiagramListModal';
import { LeftToolbar } from '@/modules/topology/components/LeftToolbar';
import { RightPropertiesPanel } from '@/modules/topology/components/RightPropertiesPanel';
import { TopToolbar } from '@/modules/topology/components/TopToolbar';
import { TopologyCanvas } from '@/modules/topology/components/TopologyCanvas';
import { VisualizationFilterBar } from '@/modules/topology/components/VisualizationFilterBar';
import { useTopologyShortcuts } from '@/modules/topology/hooks/useTopologyShortcuts';
import { usePreferencesStore, useToastStore, useTopologyStore } from '@/stores';

interface TopologyWorkspaceProps {
  initialDiagramId?: string | null;
  onOpenComponentDetail?: (componentId: string) => void;
  onOpenConnectionDetail?: (connectionId: string) => void;
}

function TopologyWorkspaceInner({
  initialDiagramId = null,
  onOpenComponentDetail,
  onOpenConnectionDetail,
}: TopologyWorkspaceProps) {
  const queryClient = useQueryClient();
  const reactFlow = useReactFlow();
  const [selectedDiagramId, setSelectedDiagramId] = useState<string | null>(initialDiagramId);
  const [isManagerOpen, setIsManagerOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [isZonePickerOpen, setIsZonePickerOpen] = useState(false);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const [componentPickerState, setComponentPickerState] = useState<
    | { open: false }
    | { open: true; mode: 'add-to-canvas' }
    | { open: true; mode: 'link-existing-node'; nodeId: string }
  >({ open: false });
  const [connectionPickerState, setConnectionPickerState] = useState<
    | { open: false }
    | { open: true; mode: 'add-to-canvas' }
    | {
        open: true;
        mode: 'link-existing-edge' | 'create-from-edge';
        edgeId: string;
        sourceComponentId: string;
        destinationComponentId: string;
      }
  >({ open: false });
  const [networkTestModal, setNetworkTestModal] = useState<{
    open: boolean;
    context?: NetworkTestModalContext;
  }>({ open: false });
  const [inspectedTestRecord, setInspectedTestRecord] = useState<NetworkTestDto | null>(null);

  const activeDiagramId = useTopologyStore((s) => s.diagramId);
  const diagramEnvironment = useTopologyStore((s) => s.diagramEnvironment);
  const diagramZones = useTopologyStore((s) => s.diagramZones);
  const nodes = useTopologyStore((s) => s.nodes);
  const edges = useTopologyStore((s) => s.edges);
  const isDirty = useTopologyStore((s) => s.isDirty);
  const pendingDeleteConfirmation = useTopologyStore((s) => s.pendingDeleteConfirmation);
  const loadDiagram = useTopologyStore((s) => s.loadDiagram);
  const syncLinkedComponentsFromDto = useTopologyStore((s) => s.syncLinkedComponentsFromDto);
  const upsertPersistedDiagramZone = useTopologyStore((s) => s.upsertPersistedDiagramZone);
  const removeDiagramZoneLocal = useTopologyStore((s) => s.removeDiagramZoneLocal);
  const upsertPersistedNode = useTopologyStore((s) => s.upsertPersistedNode);
  const upsertPersistedEdge = useTopologyStore((s) => s.upsertPersistedEdge);
  const clearDiagram = useTopologyStore((s) => s.clearDiagram);
  const setDiagramMetadata = useTopologyStore((s) => s.setDiagramMetadata);
  const markSaving = useTopologyStore((s) => s.markSaving);
  const markSaved = useTopologyStore((s) => s.markSaved);
  const markSaveError = useTopologyStore((s) => s.markSaveError);
  const confirmDeleteNodesWithEdges = useTopologyStore((s) => s.confirmDeleteNodesWithEdges);
  const dismissDeleteConfirmation = useTopologyStore((s) => s.dismissDeleteConfirmation);
  const pushToast = useToastStore((s) => s.pushToast);

  // Sync persisted topology preferences on initial mount when no diagram is dirty
  useEffect(() => {
    const prefs = usePreferencesStore.getState();
    const topo = useTopologyStore.getState();
    if (!topo.isDirty) {
      if (topo.showGrid !== prefs.defaultShowGrid) topo.toggleGrid();
      if (topo.showMinimap !== prefs.defaultShowMinimap) topo.toggleMinimap();
      if (topo.visualizationMode !== prefs.defaultVisualizationMode) {
        topo.setVisualizationMode(prefs.defaultVisualizationMode);
      }
    }
  }, []);

  useEffect(() => {
    if (initialDiagramId) {
      setSelectedDiagramId(initialDiagramId);
    }
  }, [initialDiagramId]);

  const diagramsListQuery = useQuery({
    queryKey: ['diagrams'],
    queryFn: listDiagrams,
  });

  useEffect(() => {
    if (!selectedDiagramId && diagramsListQuery.data && diagramsListQuery.data.length > 0) {
      setSelectedDiagramId(diagramsListQuery.data[0].id);
    }
  }, [diagramsListQuery.data, selectedDiagramId]);

  const diagramDetailQuery = useQuery({
    queryKey: ['diagrams', selectedDiagramId],
    queryFn: () => getDiagram(selectedDiagramId!),
    enabled: Boolean(selectedDiagramId),
  });

  useEffect(() => {
    if (!diagramDetailQuery.data) return;
    if (diagramDetailQuery.data.id !== activeDiagramId) {
      loadDiagram(diagramDetailQuery.data);
    } else {
      syncLinkedComponentsFromDto(diagramDetailQuery.data);
    }
  }, [diagramDetailQuery.data, activeDiagramId, loadDiagram, syncLinkedComponentsFromDto]);

  const flushIfDirty = async () => {
    const state = useTopologyStore.getState();
    if (!state.diagramId || !state.isDirty) return;
    const saved = await saveDiagramContent(state.diagramId, {
      viewport: state.viewport,
      zones: state.diagramZones,
      nodes: state.nodes,
      edges: state.edges,
      annotations: state.annotations,
    });
    markSaved(saved);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const state = useTopologyStore.getState();
      if (!state.diagramId) {
        throw new Error('No active diagram to save.');
      }
      return saveDiagramContent(state.diagramId, {
        viewport: state.viewport,
        zones: state.diagramZones,
        nodes: state.nodes,
        edges: state.edges,
        annotations: state.annotations,
      });
    },
    onMutate: () => markSaving(),
    onSuccess: (savedDto) => {
      markSaved(savedDto);
      queryClient.setQueryData(['diagrams', savedDto.id], savedDto);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      pushToast('success', `Saved "${savedDto.name}".`);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Failed to save diagram.';
      markSaveError(msg);
      pushToast('error', msg);
    },
  });

  const createMutation = useMutation({
    mutationFn: ({
      name,
      description,
      environment,
    }: {
      name: string;
      description: string | null;
      environment: EnvironmentType;
    }) => createDiagram({ name, description, environment }),
    onSuccess: (created) => {
      queryClient.setQueryData(['diagrams', created.id], created);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      setSelectedDiagramId(created.id);
      loadDiagram(created);
    },
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => updateDiagram(id, { name }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['diagrams', updated.id], updated);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      if (updated.id === activeDiagramId) {
        setDiagramMetadata(updated.name, updated.description);
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDiagram(id),
    onSuccess: (_void, deletedId) => {
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      void queryClient.invalidateQueries({ queryKey: ['components'] });
      void queryClient.invalidateQueries({ queryKey: ['zones'] });
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
      queryClient.removeQueries({ queryKey: ['diagrams', deletedId] });
      if (deletedId === activeDiagramId || deletedId === selectedDiagramId) {
        clearDiagram();
        setSelectedDiagramId(null);
      }
    },
  });

  const addZoneMutation = useMutation({
    mutationFn: async (zoneId: string) => {
      const state = useTopologyStore.getState();
      if (!state.diagramId) throw new Error('No active diagram selected.');
      const vp = reactFlow.getViewport();
      const offset = (state.diagramZones.length % 4) * 36;
      return addZoneToDiagram(state.diagramId, {
        zone_id: zoneId,
        position_x: Math.round(((-vp.x + 80 + offset) / (vp.zoom || 1)) * 100) / 100,
        position_y: Math.round(((-vp.y + 80 + offset) / (vp.zoom || 1)) * 100) / 100,
      });
    },
    onSuccess: (dzDto) => {
      upsertPersistedDiagramZone(dzDto);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      void queryClient.invalidateQueries({ queryKey: ['zones'] });
    },
  });

  const removeZoneMutation = useMutation({
    mutationFn: async (diagramZoneId: string) => {
      const state = useTopologyStore.getState();
      if (!state.diagramId) throw new Error('No active diagram selected.');
      await removeZoneFromDiagram(state.diagramId, diagramZoneId);
      return diagramZoneId;
    },
    onSuccess: (diagramZoneId) => {
      removeDiagramZoneLocal(diagramZoneId);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      void queryClient.invalidateQueries({ queryKey: ['zones'] });
    },
  });

  const addComponentNodeMutation = useMutation({
    mutationFn: async (input: {
      existingComponentId?: string;
      newComponent?: CreateComponentPayload;
    }) => {
      const state = useTopologyStore.getState();
      if (!state.diagramId) throw new Error('No active diagram selected.');
      const vp = reactFlow.getViewport();
      const offset = (state.nodes.length % 6) * 28;
      return addComponentNodeToDiagram(state.diagramId, {
        ...(input.existingComponentId
          ? { existing_component_id: input.existingComponentId }
          : { new_component: input.newComponent }),
        position_x: Math.round(((-vp.x + 260 + offset) / (vp.zoom || 1)) * 100) / 100,
        position_y: Math.round(((-vp.y + 160 + offset) / (vp.zoom || 1)) * 100) / 100,
      });
    },
    onSuccess: (nodeDto) => {
      upsertPersistedNode(nodeDto);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      void queryClient.invalidateQueries({ queryKey: ['components'] });
    },
  });

  const linkNodeMutation = useMutation({
    mutationFn: async ({
      nodeId,
      componentId,
    }: {
      nodeId: string;
      componentId: string | null;
    }) => {
      const state = useTopologyStore.getState();
      if (!state.diagramId) throw new Error('No active diagram selected.');
      await flushIfDirty();
      return linkNodeComponent(state.diagramId, nodeId, componentId);
    },
    onSuccess: (nodeDto) => {
      upsertPersistedNode(nodeDto);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      void queryClient.invalidateQueries({ queryKey: ['components'] });
    },
  });

  const setNodeZoneMutation = useMutation({
    mutationFn: async ({
      nodeId,
      diagramZoneId,
    }: {
      nodeId: string;
      diagramZoneId: string | null;
    }) => {
      const state = useTopologyStore.getState();
      if (!state.diagramId) throw new Error('No active diagram selected.');
      await flushIfDirty();
      return setNodeDiagramZone(state.diagramId, nodeId, diagramZoneId);
    },
    onSuccess: (nodeDto) => {
      upsertPersistedNode(nodeDto);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
    },
  });

  const addConnectionMutation = useMutation({
    mutationFn: async (input: {
      existingConnectionId?: string;
      newConnection?: SaveConnectionPayload;
    }) => {
      const state = useTopologyStore.getState();
      if (!state.diagramId) throw new Error('No active diagram selected.');
      await flushIfDirty();
      return addConnectionToDiagram(state.diagramId, {
        ...(input.existingConnectionId
          ? { existing_connection_id: input.existingConnectionId }
          : { new_connection: input.newConnection }),
      });
    },
    onSuccess: (edgeDto) => {
      upsertPersistedEdge(edgeDto);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
    },
  });

  const linkEdgeMutation = useMutation({
    mutationFn: async ({
      edgeId,
      connectionId,
    }: {
      edgeId: string;
      connectionId: string | null;
    }) => {
      const state = useTopologyStore.getState();
      if (!state.diagramId) throw new Error('No active diagram selected.');
      await flushIfDirty();
      return linkEdgeConnection(state.diagramId, edgeId, connectionId);
    },
    onSuccess: (edgeDto) => {
      upsertPersistedEdge(edgeDto);
      void queryClient.invalidateQueries({ queryKey: ['diagrams'] });
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
    },
  });

  const handleSave = useCallback(() => {
    const store = useTopologyStore.getState();
    if (!store.diagramId || saveMutation.isPending) return;
    if (store.interactionOriginSnapshot !== null) {
      store.commitInteraction();
    }
    saveMutation.mutate();
  }, [saveMutation]);

  useTopologyShortcuts({
    onSave: handleSave,
    enabled:
      Boolean(activeDiagramId) &&
      !isManagerOpen &&
      !isExportModalOpen &&
      !isZonePickerOpen &&
      !componentPickerState.open &&
      !connectionPickerState.open &&
      !networkTestModal.open &&
      !inspectedTestRecord,
  });

  const linkedConnectionIds = useMemo(
    () =>
      Array.from(
        new Set(
          edges
            .map((e) => e.connectionId)
            .filter((cid): cid is string => Boolean(cid)),
        ),
      ).sort(),
    [edges],
  );

  const connectionTestingSummariesQuery = useQuery({
    queryKey: ['network-tests', 'connection-summaries', linkedConnectionIds],
    queryFn: () => getConnectionsTestingSummaries(linkedConnectionIds),
    enabled: linkedConnectionIds.length > 0,
  });

  const isBusy =
    createMutation.isPending ||
    renameMutation.isPending ||
    deleteMutation.isPending ||
    addZoneMutation.isPending ||
    removeZoneMutation.isPending ||
    addComponentNodeMutation.isPending ||
    linkNodeMutation.isPending ||
    addConnectionMutation.isPending ||
    linkEdgeMutation.isPending;

  const diagramComponentIds = nodes
    .map((n) => n.componentId)
    .filter((id): id is string => Boolean(id));

  return (
    <div className="flex flex-1 flex-col overflow-hidden" data-testid="topology-workspace">
      <TopToolbar
        onSave={handleSave}
        onOpenDiagramManager={() => setIsManagerOpen(true)}
        onOpenExportModal={() => setIsExportModalOpen(true)}
        showFilterBar={showFilterBar}
        onToggleFilterBar={() => setShowFilterBar((prev) => !prev)}
      />

      {activeDiagramId && showFilterBar ? (
        <VisualizationFilterBar onClose={() => setShowFilterBar(false)} />
      ) : null}

      {activeDiagramId ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <LeftToolbar
            onOpenAddComponent={() =>
              setComponentPickerState({ open: true, mode: 'add-to-canvas' })
            }
            onOpenAddZone={() => setIsZonePickerOpen(true)}
            onOpenAddConnection={() =>
              setConnectionPickerState({ open: true, mode: 'add-to-canvas' })
            }
          />
          <div ref={canvasContainerRef} className="relative min-w-0 flex-1">
            <TopologyCanvas connectionTestingSummaries={connectionTestingSummariesQuery.data} />
          </div>
          <RightPropertiesPanel
            connectionTestingSummaries={connectionTestingSummariesQuery.data}
            onRequestLinkNode={(nodeId) =>
              setComponentPickerState({ open: true, mode: 'link-existing-node', nodeId })
            }
            onUnlinkNode={(nodeId) => linkNodeMutation.mutate({ nodeId, componentId: null })}
            onOpenComponentDetail={(componentId) => onOpenComponentDetail?.(componentId)}
            onRemoveDiagramZone={(dzId) => removeZoneMutation.mutate(dzId)}
            onSetNodeDiagramZone={(nodeId, diagramZoneId) =>
              setNodeZoneMutation.mutate({ nodeId, diagramZoneId })
            }
            onRequestLinkEdge={(edgeId, mode) => {
              const state = useTopologyStore.getState();
              const edge = state.edges.find((e) => e.id === edgeId);
              const srcNode = state.nodes.find((n) => n.id === edge?.sourceNodeId);
              const dstNode = state.nodes.find((n) => n.id === edge?.targetNodeId);
              if (!edge || !srcNode?.componentId || !dstNode?.componentId) return;
              setConnectionPickerState({
                open: true,
                mode,
                edgeId,
                sourceComponentId: srcNode.componentId,
                destinationComponentId: dstNode.componentId,
              });
            }}
            onUnlinkEdge={(edgeId) => linkEdgeMutation.mutate({ edgeId, connectionId: null })}
            onOpenConnectionDetail={(connectionId) => onOpenConnectionDetail?.(connectionId)}
            onOpenNetworkTest={(context) => setNetworkTestModal({ open: true, context })}
            onInspectTestRecord={(record) => setInspectedTestRecord(record)}
          />
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center bg-background p-6">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-xs">
            <h1 className="text-lg font-semibold text-foreground">
              Interactive Topology Workspace
            </h1>
            <p className="mt-2 text-xs text-muted-foreground">
              {diagramsListQuery.isPending
                ? 'Loading diagrams from local SQLite database...'
                : diagramsListQuery.isError
                  ? 'Unable to load diagrams. Make sure the local backend is running on 127.0.0.1:8000.'
                  : 'Create your first diagram to organize zones, infrastructure components, directional connections, and annotations.'}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setIsManagerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Diagram
              </button>
            </div>
          </div>
        </div>
      )}

      <DiagramListModal
        isOpen={isManagerOpen}
        diagrams={diagramsListQuery.data ?? []}
        activeDiagramId={activeDiagramId}
        isDirty={isDirty}
        isBusy={isBusy}
        onClose={() => setIsManagerOpen(false)}
        onSelectDiagram={(id) => {
          setSelectedDiagramId(id);
          const cached = queryClient.getQueryData(['diagrams', id]);
          if (cached) {
            void queryClient.invalidateQueries({ queryKey: ['diagrams', id] });
          }
        }}
        onCreateDiagram={async (name, description, environment) => {
          await createMutation.mutateAsync({ name, description, environment });
        }}
        onRenameDiagram={async (id, name) => {
          await renameMutation.mutateAsync({ id, name });
        }}
        onDeleteDiagram={async (id) => {
          await deleteMutation.mutateAsync(id);
        }}
      />

      <AddZoneModal
        isOpen={isZonePickerOpen}
        diagramEnvironment={diagramEnvironment}
        existingZoneIdsInDiagram={diagramZones.map((dz) => dz.zoneId)}
        isBusy={isBusy}
        onClose={() => setIsZonePickerOpen(false)}
        onSelectZone={async (zoneId) => {
          await addZoneMutation.mutateAsync(zoneId);
        }}
      />

      <AddComponentModal
        isOpen={componentPickerState.open}
        mode={componentPickerState.open ? componentPickerState.mode : 'add-to-canvas'}
        diagramEnvironment={diagramEnvironment}
        isBusy={isBusy}
        onClose={() => setComponentPickerState({ open: false })}
        onSelectExisting={async (componentId) => {
          if (!componentPickerState.open) return;
          if (componentPickerState.mode === 'add-to-canvas') {
            await addComponentNodeMutation.mutateAsync({ existingComponentId: componentId });
          } else {
            await linkNodeMutation.mutateAsync({
              nodeId: componentPickerState.nodeId,
              componentId,
            });
          }
        }}
        onCreateAndAdd={async (payload) => {
          await addComponentNodeMutation.mutateAsync({ newComponent: payload });
        }}
      />

      <AddConnectionModal
        isOpen={connectionPickerState.open}
        mode={connectionPickerState.open ? connectionPickerState.mode : 'add-to-canvas'}
        diagramEnvironment={diagramEnvironment}
        diagramComponentIds={diagramComponentIds}
        lockedEndpoints={
          connectionPickerState.open && connectionPickerState.mode !== 'add-to-canvas'
            ? {
                sourceComponentId: connectionPickerState.sourceComponentId,
                destinationComponentId: connectionPickerState.destinationComponentId,
              }
            : null
        }
        isBusy={isBusy}
        onClose={() => setConnectionPickerState({ open: false })}
        onSelectExisting={async (connectionId) => {
          if (!connectionPickerState.open) return;
          if (connectionPickerState.mode === 'add-to-canvas') {
            await addConnectionMutation.mutateAsync({ existingConnectionId: connectionId });
          } else {
            await linkEdgeMutation.mutateAsync({
              edgeId: connectionPickerState.edgeId,
              connectionId,
            });
          }
        }}
        onCreateAndAdd={async (payload) => {
          if (!connectionPickerState.open) return;
          if (connectionPickerState.mode === 'add-to-canvas') {
            await addConnectionMutation.mutateAsync({ newConnection: payload });
          } else {
            // Create the Connection record once, then link it to the existing visual edge (never create a duplicate edge!)
            const createdConn = await createConnection(payload);
            await linkEdgeMutation.mutateAsync({
              edgeId: connectionPickerState.edgeId,
              connectionId: createdConn.id,
            });
          }
        }}
      />

      <ExportModal
        open={isExportModalOpen}
        canvasSize={{
          width: canvasContainerRef.current?.clientWidth || 1200,
          height: canvasContainerRef.current?.clientHeight || 720,
        }}
        connectionTestingSummaries={connectionTestingSummariesQuery.data}
        onClose={() => setIsExportModalOpen(false)}
      />

      <NetworkTestModal
        open={networkTestModal.open}
        context={networkTestModal.context}
        onClose={() => setNetworkTestModal({ open: false })}
      />

      <TestRecordDetailModal
        record={inspectedTestRecord}
        onClose={() => setInspectedTestRecord(null)}
      />

      {pendingDeleteConfirmation ? (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Confirm node deletion"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-lg">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Delete node(s) and connected edges?
                </h3>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Deleting {pendingDeleteConfirmation.nodeIds.length} selected node(s) will also
                  remove {pendingDeleteConfirmation.dependentEdgeCount} connected edge(s) from this
                  diagram. Underlying inventory components and documented connections will remain
                  intact. You can undo with Ctrl+Z.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={dismissDeleteConfirmation}
                className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteNodesWithEdges}
                className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function TopologyWorkspace(props: TopologyWorkspaceProps) {
  return (
    <ReactFlowProvider>
      <TopologyWorkspaceInner {...props} />
    </ReactFlowProvider>
  );
}
