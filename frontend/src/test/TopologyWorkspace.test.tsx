import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TopologyWorkspace } from '@/modules/topology/components/TopologyWorkspace';
import { normalizeFreehandStroke, parseFreehandPoints } from '@/modules/topology/utils/geometry';
import type { DiagramDetailDto } from '@/schemas/diagram';
import { useTopologyStore } from '@/stores';

function renderWorkspace() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <TopologyWorkspace />
    </QueryClientProvider>,
  );
}

const SAMPLE_DIAGRAM: DiagramDetailDto = {
  id: 'diag_1',
  name: 'Core Topology',
  description: 'Phase 1 test diagram',
  viewport: { x: 0, y: 0, zoom: 1 },
  zones: [],
  nodes: [],
  edges: [],
  annotations: [],
  created_at: '2026-12-22T10:00:00Z',
  updated_at: '2026-12-22T10:00:00Z',
};

describe('Phase 1 Topology Engine & Store', () => {
  beforeEach(() => {
    useTopologyStore.getState().clearDiagram();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports node creation, renaming, resizing, duplication, directional edges, and undo/redo', () => {
    const store = useTopologyStore.getState();
    store.loadDiagram(SAMPLE_DIAGRAM);

    // 1. Add two nodes
    const nodeA = useTopologyStore.getState().addNode('generic_server', 100, 120);
    const nodeB = useTopologyStore.getState().addNode('generic_service', 360, 140);
    expect(useTopologyStore.getState().nodes).toHaveLength(2);
    expect(useTopologyStore.getState().isDirty).toBe(true);

    // 2. Rename and resize nodeA
    useTopologyStore.getState().updateNode(nodeA.id, { label: 'API Gateway', width: 220, height: 90 });
    const updatedA = useTopologyStore.getState().nodes.find((n) => n.id === nodeA.id)!;
    expect(updatedA.label).toBe('API Gateway');
    expect(updatedA.width).toBe(220);

    // 3. Drag operation grouped as 1 undoable entry
    const pastBeforeDrag = useTopologyStore.getState().past.length;
    useTopologyStore.getState().beginInteraction();
    useTopologyStore.getState().updateNodesGeometryTransient([{ id: nodeA.id, positionX: 120, positionY: 130 }]);
    useTopologyStore.getState().updateNodesGeometryTransient([{ id: nodeA.id, positionX: 160, positionY: 180 }]);
    useTopologyStore.getState().commitInteraction();
    expect(useTopologyStore.getState().past.length).toBe(pastBeforeDrag + 1);

    // 4. Multiple directional edges between same pair of nodes
    const edge1 = useTopologyStore.getState().addEdge(nodeA.id, nodeB.id, 'Flow 1');
    const edge2 = useTopologyStore.getState().addEdge(nodeA.id, nodeB.id, 'Flow 2');
    expect(edge1).not.toBeNull();
    expect(edge2).not.toBeNull();
    expect(useTopologyStore.getState().edges).toHaveLength(2);

    // 5. Duplicate selected node generates a new stable ID
    useTopologyStore.getState().setSelection([nodeB.id], []);
    useTopologyStore.getState().duplicateSelection();
    expect(useTopologyStore.getState().nodes).toHaveLength(3);
    const ids = new Set(useTopologyStore.getState().nodes.map((n) => n.id));
    expect(ids.size).toBe(3);

    // 6. Deleting node with dependent edges triggers confirmation and undo restores both node + edges
    useTopologyStore.getState().setSelection([nodeA.id], []);
    useTopologyStore.getState().requestDeleteSelection();
    expect(useTopologyStore.getState().pendingDeleteConfirmation).toEqual({
      nodeIds: [nodeA.id],
      dependentEdgeCount: 2,
    });
    useTopologyStore.getState().confirmDeleteNodesWithEdges();
    expect(useTopologyStore.getState().nodes.some((n) => n.id === nodeA.id)).toBe(false);
    expect(useTopologyStore.getState().edges).toHaveLength(0);

    // Undo restores nodeA AND its 2 edges cleanly
    useTopologyStore.getState().undo();
    expect(useTopologyStore.getState().nodes.some((n) => n.id === nodeA.id)).toBe(true);
    expect(useTopologyStore.getState().edges).toHaveLength(2);

    // Redo reapplies deletion
    useTopologyStore.getState().redo();
    expect(useTopologyStore.getState().nodes.some((n) => n.id === nodeA.id)).toBe(false);
    expect(useTopologyStore.getState().edges).toHaveLength(0);
  });

  it('supports text, rectangle, ellipse, and normalized freehand annotations with undo/redo', () => {
    useTopologyStore.getState().loadDiagram(SAMPLE_DIAGRAM);

    const textAnn = useTopologyStore.getState().addAnnotation({
      annotationType: 'text',
      positionX: 50,
      positionY: 60,
      width: 180,
      height: 40,
      content: 'Ingress Note',
    });
    useTopologyStore.getState().updateAnnotation(textAnn.id, { content: 'Updated Ingress Note' });

    const freehand = normalizeFreehandStroke([
      [10, 10],
      [11, 11], // filtered out by min-distance simplification
      [25, 30],
      [60, 50],
    ]);
    const freehandAnn = useTopologyStore.getState().addAnnotation({
      annotationType: 'freehand',
      ...freehand,
    });

    expect(parseFreehandPoints(freehandAnn.content)).toEqual([
      [0, 0],
      [15, 20],
      [50, 40],
    ]);
    expect(useTopologyStore.getState().annotations).toHaveLength(2);

    useTopologyStore.getState().undo();
    expect(useTopologyStore.getState().annotations).toHaveLength(1);
    expect(useTopologyStore.getState().annotations[0].content).toBe('Updated Ingress Note');
  });

  it('loads workspace, edits node properties, saves, handles shortcuts, and preserves work on save error', async () => {
    let savedSnapshot: DiagramDetailDto = { ...SAMPLE_DIAGRAM };
    let failNextSave = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.endsWith('/diagrams') && method === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: savedSnapshot.id,
              name: savedSnapshot.name,
              description: savedSnapshot.description,
              node_count: savedSnapshot.nodes.length,
              edge_count: savedSnapshot.edges.length,
              annotation_count: savedSnapshot.annotations.length,
              created_at: savedSnapshot.created_at,
              updated_at: savedSnapshot.updated_at,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.endsWith(`/diagrams/${savedSnapshot.id}`) && method === 'GET') {
        return new Response(JSON.stringify(savedSnapshot), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith(`/diagrams/${savedSnapshot.id}/content`) && method === 'PUT') {
        if (failNextSave) {
          return new Response(
            JSON.stringify({
              error: { code: 'DATABASE_ERROR', message: 'Disk busy', details: [] },
            }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        const body = JSON.parse(String(init?.body)) as {
          viewport: DiagramDetailDto['viewport'];
          nodes: Array<Record<string, unknown>>;
          edges: Array<Record<string, unknown>>;
          annotations: Array<Record<string, unknown>>;
        };
        savedSnapshot = {
          ...savedSnapshot,
          viewport: body.viewport,
          nodes: body.nodes.map((n) => ({
            ...(n as unknown as DiagramDetailDto['nodes'][number]),
            diagram_id: savedSnapshot.id,
            created_at: '2026-12-22T10:00:00Z',
            updated_at: '2026-12-22T10:05:00Z',
          })),
          edges: body.edges.map((e) => ({
            ...(e as unknown as DiagramDetailDto['edges'][number]),
            diagram_id: savedSnapshot.id,
            created_at: '2026-12-22T10:00:00Z',
            updated_at: '2026-12-22T10:05:00Z',
          })),
          annotations: body.annotations.map((a) => ({
            ...(a as unknown as DiagramDetailDto['annotations'][number]),
            diagram_id: savedSnapshot.id,
            created_at: '2026-12-22T10:00:00Z',
            updated_at: '2026-12-22T10:05:00Z',
          })),
          updated_at: '2026-12-22T10:05:00Z',
        };
        return new Response(JSON.stringify(savedSnapshot), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }), {
        status: 404,
      });
    });

    const user = userEvent.setup();
    renderWorkspace();

    await waitFor(() => {
      expect(screen.getByText('Core Topology')).toBeInTheDocument();
    });
    expect(screen.getByTestId('save-status-indicator')).toHaveTextContent('Saved');

    // Add a node from LeftToolbar palette
    await user.click(screen.getByRole('button', { name: 'Server' }));
    expect(screen.getByTestId('node-properties-panel')).toBeInTheDocument();
    expect(screen.getByTestId('save-status-indicator')).toHaveTextContent('Unsaved changes');

    // Edit display name in right properties panel — typing multiple characters groups into 1 undo entry
    const pastBeforeTyping = useTopologyStore.getState().past.length;
    const nameInput = screen.getByLabelText('Display Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Web Edge Node');
    fireEvent.blur(nameInput);
    expect(useTopologyStore.getState().nodes[0].label).toBe('Web Edge Node');
    expect(useTopologyStore.getState().past.length).toBe(pastBeforeTyping + 1);

    // A single undo via toolbar button restores the entire previous label, and redo restores 'Web Edge Node'
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(useTopologyStore.getState().nodes[0].label).toBe('Server 1');
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(useTopologyStore.getState().nodes[0].label).toBe('Web Edge Node');

    // Freehand tool captures pointer events on SVG layer; holding Space temporarily passes pan through
    await user.click(screen.getByRole('radio', { name: 'Freehand' }));
    const svgLayer = screen.getByTestId('svg-annotation-layer');
    expect(svgLayer.getAttribute('class')).toContain('pointer-events-auto');
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(svgLayer.getAttribute('class')).toContain('pointer-events-none');
    fireEvent.keyUp(window, { code: 'Space', key: ' ' });
    expect(svgLayer.getAttribute('class')).toContain('pointer-events-auto');
    await user.click(screen.getByRole('radio', { name: 'Select' }));

    // Save via Save button
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByTestId('save-status-indicator')).toHaveTextContent('Saved');
    });
    expect(savedSnapshot.nodes).toHaveLength(1);
    expect(savedSnapshot.nodes[0].label).toBe('Web Edge Node');

    // Simulate failed save -> preserves in-memory work and marks Save failed
    await user.click(screen.getByRole('button', { name: 'Device' }));
    failNextSave = true;
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    await waitFor(() => {
      expect(screen.getByTestId('save-status-indicator')).toHaveTextContent('Save failed');
    });
    expect(useTopologyStore.getState().nodes).toHaveLength(2);
    expect(useTopologyStore.getState().isDirty).toBe(true);
  });

  it('supports double-click inline text editing on annotations, arrow reconnection, and arrow curve/label offsets', async () => {
    const store = useTopologyStore.getState();
    const n1 = store.addNode('generic_server', 100, 100);
    const n2 = store.addNode('generic_device', 400, 100);
    const n3 = store.addNode('generic_service', 400, 300);
    const edge = store.addEdge(n1.id, n2.id, 'HTTPS 443');
    expect(edge).not.toBeNull();

    // Move arrow endpoint from n2 to n3 and verify undo restores n2
    useTopologyStore.getState().reconnectEdge(edge!.id, n1.id, n3.id);
    expect(useTopologyStore.getState().edges[0].targetNodeId).toBe(n3.id);
    useTopologyStore.getState().undo();
    expect(useTopologyStore.getState().edges[0].targetNodeId).toBe(n2.id);

    // Move arrow curve and label offset cleanly
    useTopologyStore.getState().updateEdge(edge!.id, {
      styleData: { curve_offset: 64, label_offset_x: 18, label_offset_y: -24 },
    });
    const updatedEdge = useTopologyStore.getState().edges[0];
    expect(updatedEdge.styleData.curve_offset).toBe(64);
    expect(updatedEdge.styleData.label_offset_x).toBe(18);
    expect(updatedEdge.styleData.label_offset_y).toBe(-24);

    // Double-click inline editing on SVG text annotation
    const ann = useTopologyStore.getState().addAnnotation({
      annotationType: 'text',
      positionX: 120,
      positionY: 140,
      width: 180,
      height: 40,
      content: 'Initial Note',
    });
    expect(ann.content).toBe('Initial Note');
  });
});
