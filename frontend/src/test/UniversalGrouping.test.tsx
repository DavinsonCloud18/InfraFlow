import { beforeEach, describe, expect, it } from 'vitest';
import { useTopologyStore } from '@/stores';

describe('Universal Canvas Grouping (Zones, Nodes, and All Annotation Tools)', () => {
  beforeEach(() => {
    useTopologyStore.getState().clearDiagram();
    useTopologyStore.getState().loadDiagram({
      id: 'diag-grp-1',
      name: 'Grouping Test Diagram',
      description: null,
      environment: 'production',
      environment_review_required: false,
      viewport: { x: 0, y: 0, zoom: 1 },
      zones: [
        {
          id: 'dz-1',
          diagram_id: 'diag-grp-1',
          zone_id: 'zone-prod-app',
          position_x: 100,
          position_y: 100,
          width: 400,
          height: 300,
          visual_settings: { border_style: 'solid', opacity: 0.1 },
          zone: null,
          created_at: '2026-12-23T00:00:00Z',
          updated_at: '2026-12-23T00:00:00Z',
        },
      ],
      nodes: [],
      edges: [],
      annotations: [],
      created_at: '2026-12-23T00:00:00Z',
      updated_at: '2026-12-23T00:00:00Z',
    });
  });

  it('groups and ungroups a Zone together with a Node and all canvas annotation tools (Text, Rectangle, Ellipse, Freehand)', () => {
    const store = useTopologyStore.getState();

    const node = store.addNode('generic_server', 150, 150);
    const textAnn = store.addAnnotation({
      annotationType: 'text',
      positionX: 160,
      positionY: 120,
      width: 140,
      height: 32,
      content: 'Cluster Note',
    });
    const rectAnn = store.addAnnotation({
      annotationType: 'rectangle',
      positionX: 120,
      positionY: 120,
      width: 180,
      height: 90,
      content: 'Box',
    });
    const ellipseAnn = store.addAnnotation({
      annotationType: 'ellipse',
      positionX: 200,
      positionY: 200,
      width: 120,
      height: 80,
      content: '',
    });
    const freehandAnn = store.addAnnotation({
      annotationType: 'freehand',
      positionX: 220,
      positionY: 220,
      width: 60,
      height: 40,
      content: '[[0,0],[30,20],[60,40]]',
    });

    // Multi-select Zone + Node + all 4 annotation types
    useTopologyStore.getState().setUnifiedSelection({
      zoneIds: ['dz-1'],
      nodeIds: [node.id],
      annotationIds: [textAnn.id, rectAnn.id, ellipseAnn.id, freehandAnn.id],
      edgeIds: [],
    });

    // Group them all
    useTopologyStore.getState().groupSelectedNodes();

    const afterGroup = useTopologyStore.getState();
    const gid = afterGroup.diagramZones[0].visualSettings.group_id;
    expect(gid).toBeTruthy();
    expect(afterGroup.nodes.find((n) => n.id === node.id)?.styleData.group_id).toBe(gid);
    for (const annId of [textAnn.id, rectAnn.id, ellipseAnn.id, freehandAnn.id]) {
      expect(afterGroup.annotations.find((a) => a.id === annId)?.styleData.group_id).toBe(gid);
    }

    // Clear selection, then click ONLY the Freehand annotation -> entire group (Zone + Node + all 4 annotations) is selected
    useTopologyStore.getState().clearSelection();
    useTopologyStore.getState().selectAnnotation(freehandAnn.id);
    const afterSelectFreehand = useTopologyStore.getState();
    expect(afterSelectFreehand.selectedZoneIds).toEqual(['dz-1']);
    expect(afterSelectFreehand.selectedNodeIds).toEqual([node.id]);
    expect(afterSelectFreehand.selectedAnnotationIds).toHaveLength(4);

    // Clear selection, then click ONLY the Zone -> entire group is selected
    useTopologyStore.getState().clearSelection();
    useTopologyStore.getState().selectDiagramZone('dz-1');
    const afterSelectZone = useTopologyStore.getState();
    expect(afterSelectZone.selectedZoneIds).toEqual(['dz-1']);
    expect(afterSelectZone.selectedNodeIds).toEqual([node.id]);
    expect(afterSelectZone.selectedAnnotationIds).toHaveLength(4);

    // Ungroup -> clears group_id from Zone, Node, and all 4 annotations
    useTopologyStore.getState().ungroupSelectedNodes();
    const afterUngroup = useTopologyStore.getState();
    expect(afterUngroup.diagramZones[0].visualSettings.group_id).toBeNull();
    expect(afterUngroup.nodes.find((n) => n.id === node.id)?.styleData.group_id).toBeNull();
    for (const annId of [textAnn.id, rectAnn.id, ellipseAnn.id, freehandAnn.id]) {
      expect(afterUngroup.annotations.find((a) => a.id === annId)?.styleData.group_id).toBeNull();
    }

    // Undo restores the group across all element types
    useTopologyStore.getState().undo();
    const afterUndo = useTopologyStore.getState();
    expect(afterUndo.diagramZones[0].visualSettings.group_id).toBe(gid);
    expect(afterUndo.nodes.find((n) => n.id === node.id)?.styleData.group_id).toBe(gid);
    expect(afterUndo.annotations.find((a) => a.id === textAnn.id)?.styleData.group_id).toBe(gid);
  });

  it('supports additive Shift-click multi-selection between a Zone and an Annotation', () => {
    const ann = useTopologyStore.getState().addAnnotation({
      annotationType: 'rectangle',
      positionX: 50,
      positionY: 50,
      width: 100,
      height: 60,
      content: 'Highlight',
    });

    useTopologyStore.getState().selectDiagramZone('dz-1');
    expect(useTopologyStore.getState().selectedZoneIds).toEqual(['dz-1']);

    // Shift-click the rectangle annotation -> both Zone and Rectangle are selected together
    useTopologyStore.getState().toggleAnnotationSelection(ann.id, true);
    const state = useTopologyStore.getState();
    expect(state.selectedZoneIds).toEqual(['dz-1']);
    expect(state.selectedAnnotationIds).toEqual([ann.id]);
    expect(state.selectedZoneId).toBeNull();
    expect(state.selectedAnnotationId).toBeNull();

    // Group them
    useTopologyStore.getState().groupSelectedNodes();
    const grouped = useTopologyStore.getState();
    const gid = grouped.diagramZones[0].visualSettings.group_id;
    expect(gid).toBeTruthy();
    expect(grouped.annotations[0].styleData.group_id).toBe(gid);
  });

  it('copies and pastes nodes, internal edges, and annotations with cascading offset and independent group_id', () => {
    const store = useTopologyStore.getState();
    const n1 = store.addNode('generic_server', 100, 100);
    const n2 = store.addNode('generic_device', 300, 100);
    const edge = store.addEdge(n1.id, n2.id, 'HTTP');
    expect(edge).not.toBeNull();
    const ann = store.addAnnotation({
      annotationType: 'text',
      positionX: 120,
      positionY: 60,
      width: 140,
      height: 32,
      content: 'Cluster A',
    });

    // Select all and group
    useTopologyStore.getState().setUnifiedSelection({
      nodeIds: [n1.id, n2.id],
      annotationIds: [ann.id],
      zoneIds: [],
      edgeIds: [],
    });
    useTopologyStore.getState().groupSelectedNodes();
    const origGroupId = useTopologyStore.getState().nodes[0].styleData.group_id;
    expect(origGroupId).toBeTruthy();

    // Copy (Ctrl+C) and Paste (Ctrl+V)
    useTopologyStore.getState().copySelection();
    useTopologyStore.getState().pasteClipboard();

    const afterPaste1 = useTopologyStore.getState();
    expect(afterPaste1.nodes).toHaveLength(4);
    expect(afterPaste1.edges).toHaveLength(2);
    expect(afterPaste1.annotations).toHaveLength(2);
    expect(afterPaste1.selectedNodeIds).toHaveLength(2);
    expect(afterPaste1.selectedAnnotationIds).toHaveLength(1);

    const pastedNode1 = afterPaste1.nodes.find((n) => n.id === afterPaste1.selectedNodeIds[0])!;
    const pastedAnn1 = afterPaste1.annotations.find(
      (a) => a.id === afterPaste1.selectedAnnotationIds[0],
    )!;
    expect(pastedNode1.positionX).toBe(128);
    expect(pastedNode1.positionY).toBe(128);
    expect(pastedAnn1.positionX).toBe(148);
    expect(pastedAnn1.positionY).toBe(88);
    // Pasted group gets its own independent group_id
    expect(pastedNode1.styleData.group_id).toBeTruthy();
    expect(pastedNode1.styleData.group_id).not.toBe(origGroupId);
    expect(pastedAnn1.styleData.group_id).toBe(pastedNode1.styleData.group_id);

    // Second Paste (Ctrl+V again) cascades by another +28px
    useTopologyStore.getState().pasteClipboard();
    const afterPaste2 = useTopologyStore.getState();
    expect(afterPaste2.nodes).toHaveLength(6);
    const pastedNode2 = afterPaste2.nodes.find((n) => n.id === afterPaste2.selectedNodeIds[0])!;
    expect(pastedNode2.positionX).toBe(156);
    expect(pastedNode2.positionY).toBe(156);

    // Undo cleanly reverts only the second paste
    useTopologyStore.getState().undo();
    expect(useTopologyStore.getState().nodes).toHaveLength(4);
  });
});
