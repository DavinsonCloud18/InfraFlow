import { useEffect, useRef, useState } from 'react';
import { useViewport } from '@xyflow/react';
import type { TopologyAnnotation } from '@/modules/topology/types';
import {
  normalizeFreehandStroke,
  parseFreehandPoints,
  pointsToSvgPath,
  snapValue,
  type Point2D,
} from '@/modules/topology/utils/geometry';
import { isDarkThemeActive, usePreferencesStore } from '@/stores/usePreferencesStore';
import { useTopologyStore } from '@/stores';

type DrawingDraft =
  | { kind: 'rectangle' | 'ellipse'; startX: number; startY: number; currentX: number; currentY: number }
  | { kind: 'freehand'; points: Point2D[] };

interface DragState {
  mode: 'move' | 'resize';
  annotationId: string;
  startCanvasX: number;
  startCanvasY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  memberOrigins?: {
    annotations: { id: string; x: number; y: number }[];
    nodes: { id: string; x: number; y: number }[];
    zones: { id: string; x: number; y: number }[];
  };
}

interface SvgAnnotationLayerProps {
  isPanning?: boolean;
}

export function SvgAnnotationLayer({ isPanning = false }: SvgAnnotationLayerProps) {
  const viewport = useViewport();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const theme = usePreferencesStore((s) => s.theme);
  const isNightMode = isDarkThemeActive(theme);

  const annotations = useTopologyStore((s) => s.annotations);
  const activeTool = useTopologyStore((s) => s.activeTool);
  const selectedAnnotationIds = useTopologyStore((s) => s.selectedAnnotationIds);
  const snapToGrid = useTopologyStore((s) => s.snapToGrid);
  const addAnnotation = useTopologyStore((s) => s.addAnnotation);
  const updateAnnotation = useTopologyStore((s) => s.updateAnnotation);
  const updateAnnotationsGeometryTransient = useTopologyStore(
    (s) => s.updateAnnotationsGeometryTransient,
  );
  const updateNodesGeometryTransient = useTopologyStore((s) => s.updateNodesGeometryTransient);
  const updateDiagramZonesGeometryTransient = useTopologyStore(
    (s) => s.updateDiagramZonesGeometryTransient,
  );
  const selectAnnotation = useTopologyStore((s) => s.selectAnnotation);
  const toggleAnnotationSelection = useTopologyStore((s) => s.toggleAnnotationSelection);
  const setActiveTool = useTopologyStore((s) => s.setActiveTool);
  const beginInteraction = useTopologyStore((s) => s.beginInteraction);
  const commitInteraction = useTopologyStore((s) => s.commitInteraction);

  const [draft, setDraft] = useState<DrawingDraft | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const inlineEditorRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingAnnotationId) {
      inlineEditorRef.current?.focus();
      inlineEditorRef.current?.select();
    }
  }, [editingAnnotationId]);

  const startAnnotationInlineEdit = (
    event: React.MouseEvent<SVGElement>,
    annotation: TopologyAnnotation,
  ) => {
    if (activeTool !== 'select' || annotation.annotationType === 'freehand') return;
    event.stopPropagation();
    setDragState(null);
    selectAnnotation(annotation.id);
    setEditingAnnotationId(annotation.id);
    setEditingContent(annotation.content ?? '');
  };

  const commitAnnotationInlineEdit = () => {
    if (!editingAnnotationId) return;
    const target = annotations.find((a) => a.id === editingAnnotationId);
    setEditingAnnotationId(null);
    if (target && editingContent !== target.content) {
      updateAnnotation(target.id, { content: editingContent });
    }
  };

  const isDrawingMode =
    activeTool === 'text' ||
    activeTool === 'rectangle' ||
    activeTool === 'ellipse' ||
    activeTool === 'freehand';

  const clientToCanvas = (clientX: number, clientY: number): Point2D => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return [0, 0];
    const x = (clientX - rect.left - viewport.x) / viewport.zoom;
    const y = (clientY - rect.top - viewport.y) / viewport.zoom;
    return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
  };

  const handleBackdropPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!isDrawingMode || event.button !== 0) return;

    event.stopPropagation();
    const [cx, cy] = clientToCanvas(event.clientX, event.clientY);

    if (activeTool === 'text') {
      const created = addAnnotation({
        annotationType: 'text',
        positionX: snapValue(cx, snapToGrid),
        positionY: snapValue(cy, snapToGrid),
        width: 180,
        height: 40,
        content: 'Text annotation',
        styleData: {
          fill_color: 'transparent',
          stroke_color: 'transparent',
          font_size: 14,
          opacity: 1,
        },
      });
      setActiveTool('select');
      setEditingAnnotationId(created.id);
      setEditingContent(created.content);
      return;
    }

    event.currentTarget.setPointerCapture?.(event.pointerId);

    if (activeTool === 'rectangle' || activeTool === 'ellipse') {
      setDraft({
        kind: activeTool,
        startX: cx,
        startY: cy,
        currentX: cx,
        currentY: cy,
      });
    } else if (activeTool === 'freehand') {
      setDraft({
        kind: 'freehand',
        points: [[cx, cy]],
      });
    }
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (draft) {
      event.stopPropagation();
      const [cx, cy] = clientToCanvas(event.clientX, event.clientY);
      if (draft.kind === 'freehand') {
        setDraft((prev) =>
          prev && prev.kind === 'freehand'
            ? { ...prev, points: [...prev.points, [cx, cy]] }
            : prev,
        );
      } else {
        setDraft((prev) =>
          prev && prev.kind !== 'freehand'
            ? { ...prev, currentX: cx, currentY: cy }
            : prev,
        );
      }
      return;
    }

    if (dragState) {
      event.stopPropagation();
      const [cx, cy] = clientToCanvas(event.clientX, event.clientY);
      const dx = cx - dragState.startCanvasX;
      const dy = cy - dragState.startCanvasY;

      if (dragState.mode === 'move') {
        const snappedPrimaryX = snapValue(dragState.origX + dx, snapToGrid);
        const snappedPrimaryY = snapValue(dragState.origY + dy, snapToGrid);
        const appliedDx = snappedPrimaryX - dragState.origX;
        const appliedDy = snappedPrimaryY - dragState.origY;

        if (dragState.memberOrigins) {
          const { annotations: annOrigins, nodes: nodeOrigins, zones: zoneOrigins } =
            dragState.memberOrigins;
          if (annOrigins.length > 0) {
            updateAnnotationsGeometryTransient(
              annOrigins.map((m) => ({
                id: m.id,
                positionX: Math.round((m.x + appliedDx) * 100) / 100,
                positionY: Math.round((m.y + appliedDy) * 100) / 100,
              })),
            );
          }
          if (nodeOrigins.length > 0) {
            updateNodesGeometryTransient(
              nodeOrigins.map((m) => ({
                id: m.id,
                positionX: Math.round((m.x + appliedDx) * 100) / 100,
                positionY: Math.round((m.y + appliedDy) * 100) / 100,
              })),
            );
          }
          if (zoneOrigins.length > 0) {
            updateDiagramZonesGeometryTransient(
              zoneOrigins.map((m) => ({
                id: m.id,
                positionX: Math.round((m.x + appliedDx) * 100) / 100,
                positionY: Math.round((m.y + appliedDy) * 100) / 100,
              })),
            );
          }
        } else {
          updateAnnotation(
            dragState.annotationId,
            {
              positionX: snappedPrimaryX,
              positionY: snappedPrimaryY,
            },
            { recordHistory: false },
          );
        }
      } else {
        updateAnnotation(
          dragState.annotationId,
          {
            width: Math.max(24, snapValue(dragState.origW + dx, snapToGrid)),
            height: Math.max(24, snapValue(dragState.origH + dy, snapToGrid)),
          },
          { recordHistory: false },
        );
      }
    }
  };

  const handlePointerUp = (event: React.PointerEvent<SVGSVGElement>) => {
    if (draft) {
      event.stopPropagation();
      if (draft.kind === 'freehand') {
        if (draft.points.length >= 2) {
          const normalized = normalizeFreehandStroke(draft.points);
          addAnnotation({
            annotationType: 'freehand',
            positionX: normalized.positionX,
            positionY: normalized.positionY,
            width: normalized.width,
            height: normalized.height,
            content: normalized.content,
            styleData: {
              stroke_color: '#2563eb',
              stroke_width: 2.5,
              opacity: 1,
            },
          });
        }
      } else {
        const x = Math.min(draft.startX, draft.currentX);
        const y = Math.min(draft.startY, draft.currentY);
        const w = Math.max(40, Math.abs(draft.currentX - draft.startX));
        const h = Math.max(30, Math.abs(draft.currentY - draft.startY));
        addAnnotation({
          annotationType: draft.kind,
          positionX: snapValue(x, snapToGrid),
          positionY: snapValue(y, snapToGrid),
          width: snapValue(w, snapToGrid),
          height: snapValue(h, snapToGrid),
          content: '',
          styleData: {
            fill_color: '#dbeafe',
            stroke_color: '#3b82f6',
            stroke_width: 2,
            opacity: 0.45,
          },
        });
        setActiveTool('select');
      }
      setDraft(null);
      return;
    }

    if (dragState) {
      event.stopPropagation();
      commitInteraction();
      setDragState(null);
    }
  };

  const handlePointerCancel = () => {
    if (draft) {
      setDraft(null);
    }
    if (dragState) {
      commitInteraction();
      setDragState(null);
    }
  };

  const startAnnotationDrag = (
    event: React.PointerEvent<SVGElement>,
    annotation: TopologyAnnotation,
    mode: 'move' | 'resize',
  ) => {
    if (activeTool !== 'select' || event.button !== 0) return;
    event.stopPropagation();

    // Double-click (detail >= 2) opens inline text editor immediately without starting a drag or pointer capture
    if (mode === 'move' && event.detail >= 2 && annotation.annotationType !== 'freehand') {
      event.preventDefault();
      setDragState(null);
      selectAnnotation(annotation.id);
      setEditingAnnotationId(annotation.id);
      setEditingContent(annotation.content ?? '');
      return;
    }

    // Shift-click adds/removes this annotation (and its group) to/from the current multi-selection
    if (mode === 'move' && event.shiftKey) {
      toggleAnnotationSelection(annotation.id, true);
      return;
    }

    const currentStore = useTopologyStore.getState();
    const alreadyInMultiSelection =
      currentStore.selectedAnnotationIds.includes(annotation.id) &&
      currentStore.selectedAnnotationIds.length +
        currentStore.selectedNodeIds.length +
        currentStore.selectedZoneIds.length >
        1;

    if (!alreadyInMultiSelection) {
      selectAnnotation(annotation.id);
    }

    const afterSelect = useTopologyStore.getState();
    const selAnnSet = new Set(afterSelect.selectedAnnotationIds);
    const selNodeSet = new Set(afterSelect.selectedNodeIds);
    const selZoneSet = new Set(afterSelect.selectedZoneIds);

    beginInteraction();
    const [cx, cy] = clientToCanvas(event.clientX, event.clientY);
    setDragState({
      mode,
      annotationId: annotation.id,
      startCanvasX: cx,
      startCanvasY: cy,
      origX: annotation.positionX,
      origY: annotation.positionY,
      origW: annotation.width,
      origH: annotation.height,
      memberOrigins:
        mode === 'move'
          ? {
              annotations: afterSelect.annotations
                .filter((a) => selAnnSet.has(a.id))
                .map((a) => ({ id: a.id, x: a.positionX, y: a.positionY })),
              nodes: afterSelect.nodes
                .filter((n) => selNodeSet.has(n.id))
                .map((n) => ({ id: n.id, x: n.positionX, y: n.positionY })),
              zones: afterSelect.diagramZones
                .filter((z) => selZoneSet.has(z.id))
                .map((z) => ({ id: z.id, x: z.positionX, y: z.positionY })),
            }
          : undefined,
    });
  };

  const sortedAnnotations = [...annotations].sort((a, b) => a.zIndex - b.zIndex);
  const editingAnnotation = editingAnnotationId
    ? annotations.find((a) => a.id === editingAnnotationId) ?? null
    : null;

  return (
    <>
    <svg
      ref={svgRef}
      data-testid="svg-annotation-layer"
      aria-label="Diagram annotation layer"
      onPointerDown={handleBackdropPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      className={
        !isPanning && (isDrawingMode || dragState)
          ? 'pointer-events-auto absolute inset-0 z-10 h-full w-full'
          : 'pointer-events-none absolute inset-0 z-10 h-full w-full'
      }
      style={{
        cursor: isPanning
          ? undefined
          : activeTool === 'text'
            ? 'text'
            : isDrawingMode
              ? 'crosshair'
              : dragState?.mode === 'move'
                ? 'grabbing'
                : undefined,
      }}
    >
      <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}>
        {sortedAnnotations.map((ann) => {
          const isSelected = selectedAnnotationIds.includes(ann.id);
          const fill = ann.styleData.fill_color ?? 'transparent';
          const stroke = ann.styleData.stroke_color ?? '#3b82f6';
          const strokeWidth = ann.styleData.stroke_width ?? 2;
          const opacity = ann.styleData.opacity ?? 1;
          const rawTextColor = ann.styleData.text_color;
          const isDefaultDarkText = !rawTextColor || rawTextColor.toLowerCase() === '#0f172a';
          const textColor =
            isNightMode && isDefaultDarkText && (fill === 'transparent' || opacity < 0.75)
              ? '#f1f5f9'
              : rawTextColor ?? '#0f172a';
          const fontSize = ann.styleData.font_size ?? 14;
          const pointerClass = activeTool === 'select' ? 'pointer-events-auto cursor-move' : 'pointer-events-none';

          if (ann.annotationType === 'rectangle') {
            return (
              <g
                key={ann.id}
                data-testid={`annotation-${ann.id}`}
                className={pointerClass}
                onPointerDown={(e) => startAnnotationDrag(e, ann, 'move')}
                onDoubleClick={(e) => startAnnotationInlineEdit(e, ann)}
              >
                <rect
                  x={ann.positionX}
                  y={ann.positionY}
                  width={ann.width}
                  height={ann.height}
                  rx={6}
                  fill={fill}
                  fillOpacity={opacity}
                  stroke={isSelected ? '#2563eb' : stroke}
                  strokeWidth={isSelected ? strokeWidth + 1 : strokeWidth}
                />
                {ann.content ? (
                  <text
                    x={ann.positionX + 10}
                    y={ann.positionY + 20}
                    fill={textColor}
                    fontSize={fontSize}
                    className="select-none font-medium"
                  >
                    {ann.content}
                  </text>
                ) : null}
                {isSelected && activeTool === 'select' ? (
                  <rect
                    x={ann.positionX + ann.width - 6}
                    y={ann.positionY + ann.height - 6}
                    width={12}
                    height={12}
                    rx={2}
                    fill="#2563eb"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    className="pointer-events-auto cursor-nwse-resize"
                    onPointerDown={(e) => startAnnotationDrag(e, ann, 'resize')}
                  />
                ) : null}
              </g>
            );
          }

          if (ann.annotationType === 'ellipse') {
            return (
              <g
                key={ann.id}
                data-testid={`annotation-${ann.id}`}
                className={pointerClass}
                onPointerDown={(e) => startAnnotationDrag(e, ann, 'move')}
                onDoubleClick={(e) => startAnnotationInlineEdit(e, ann)}
              >
                <ellipse
                  cx={ann.positionX + ann.width / 2}
                  cy={ann.positionY + ann.height / 2}
                  rx={ann.width / 2}
                  ry={ann.height / 2}
                  fill={fill}
                  fillOpacity={opacity}
                  stroke={isSelected ? '#2563eb' : stroke}
                  strokeWidth={isSelected ? strokeWidth + 1 : strokeWidth}
                />
                {ann.content ? (
                  <text
                    x={ann.positionX + ann.width / 2}
                    y={ann.positionY + ann.height / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={textColor}
                    fontSize={fontSize}
                    className="select-none font-medium"
                  >
                    {ann.content}
                  </text>
                ) : null}
                {isSelected && activeTool === 'select' ? (
                  <rect
                    x={ann.positionX + ann.width - 6}
                    y={ann.positionY + ann.height - 6}
                    width={12}
                    height={12}
                    rx={2}
                    fill="#2563eb"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    className="pointer-events-auto cursor-nwse-resize"
                    onPointerDown={(e) => startAnnotationDrag(e, ann, 'resize')}
                  />
                ) : null}
              </g>
            );
          }

          if (ann.annotationType === 'text') {
            const lines = (ann.content || 'Text').split('\n');
            return (
              <g
                key={ann.id}
                data-testid={`annotation-${ann.id}`}
                className={pointerClass}
                onPointerDown={(e) => startAnnotationDrag(e, ann, 'move')}
                onDoubleClick={(e) => startAnnotationInlineEdit(e, ann)}
              >
                <rect
                  x={ann.positionX}
                  y={ann.positionY}
                  width={ann.width}
                  height={ann.height}
                  rx={4}
                  pointerEvents="all"
                  fill={fill}
                  fillOpacity={fill === 'transparent' ? 0 : opacity}
                  stroke={isSelected ? '#2563eb' : stroke}
                  strokeDasharray={isSelected ? '4 2' : undefined}
                  strokeWidth={isSelected ? 1.5 : stroke === 'transparent' ? 0 : 1}
                />
                <text
                  x={ann.positionX + 8}
                  y={ann.positionY + fontSize + 6}
                  fill={textColor}
                  fontSize={fontSize}
                  className="select-none font-medium"
                >
                  {lines.map((line, index) => (
                    <tspan
                      key={index}
                      x={ann.positionX + 8}
                      dy={index === 0 ? 0 : fontSize * 1.35}
                    >
                      {line}
                    </tspan>
                  ))}
                </text>
                {isSelected && activeTool === 'select' ? (
                  <rect
                    x={ann.positionX + ann.width - 6}
                    y={ann.positionY + ann.height - 6}
                    width={12}
                    height={12}
                    rx={2}
                    fill="#2563eb"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    className="pointer-events-auto cursor-nwse-resize"
                    onPointerDown={(e) => startAnnotationDrag(e, ann, 'resize')}
                  />
                ) : null}
              </g>
            );
          }

          // Freehand path annotation (normalized relative coordinates inside bounding box)
          const pts = parseFreehandPoints(ann.content);
          const d = pointsToSvgPath(pts);
          return (
            <g
              key={ann.id}
              data-testid={`annotation-${ann.id}`}
              transform={`translate(${ann.positionX}, ${ann.positionY})`}
              className={pointerClass}
              onPointerDown={(e) => startAnnotationDrag(e, ann, 'move')}
            >
              {isSelected ? (
                <rect
                  x={-4}
                  y={-4}
                  width={ann.width + 8}
                  height={ann.height + 8}
                  rx={4}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                />
              ) : null}
              {/* Wider transparent hit target for easy selection */}
              <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={opacity}
              />
            </g>
          );
        })}

        {/* Active drawing draft preview */}
        {draft && draft.kind === 'rectangle' ? (
          <rect
            x={Math.min(draft.startX, draft.currentX)}
            y={Math.min(draft.startY, draft.currentY)}
            width={Math.abs(draft.currentX - draft.startX)}
            height={Math.abs(draft.currentY - draft.startY)}
            rx={6}
            fill="#dbeafe"
            fillOpacity={0.35}
            stroke="#2563eb"
            strokeWidth={2}
            strokeDasharray="4 3"
          />
        ) : null}

        {draft && draft.kind === 'ellipse' ? (
          <ellipse
            cx={(draft.startX + draft.currentX) / 2}
            cy={(draft.startY + draft.currentY) / 2}
            rx={Math.abs(draft.currentX - draft.startX) / 2}
            ry={Math.abs(draft.currentY - draft.startY) / 2}
            fill="#dbeafe"
            fillOpacity={0.35}
            stroke="#2563eb"
            strokeWidth={2}
            strokeDasharray="4 3"
          />
        ) : null}

        {draft && draft.kind === 'freehand' ? (
          <path
            d={pointsToSvgPath(draft.points)}
            fill="none"
            stroke="#2563eb"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
      </g>
    </svg>

    {editingAnnotation ? (
      <div
        className="pointer-events-auto absolute z-30"
        style={{
          left: viewport.x + editingAnnotation.positionX * viewport.zoom,
          top: viewport.y + editingAnnotation.positionY * viewport.zoom,
          width: Math.max(120, editingAnnotation.width * viewport.zoom),
          minHeight: Math.max(32, editingAnnotation.height * viewport.zoom),
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {editingAnnotation.annotationType === 'text' ? (
          <textarea
            ref={(el) => {
              inlineEditorRef.current = el;
            }}
            data-testid="inline-annotation-input"
            aria-label="Edit annotation text"
            value={editingContent}
            onChange={(e) => setEditingContent(e.target.value)}
            onBlur={commitAnnotationInlineEdit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                setEditingAnnotationId(null);
              } else if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                commitAnnotationInlineEdit();
              }
            }}
            className="h-full min-h-[36px] w-full resize-none rounded border-2 border-blue-500 bg-card/95 px-2 py-1 text-sm font-medium text-foreground shadow-md outline-none"
          />
        ) : (
          <input
            ref={(el) => {
              inlineEditorRef.current = el;
            }}
            data-testid="inline-annotation-input"
            aria-label="Edit annotation label"
            value={editingContent}
            onChange={(e) => setEditingContent(e.target.value)}
            onBlur={commitAnnotationInlineEdit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                setEditingAnnotationId(null);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                commitAnnotationInlineEdit();
              }
            }}
            className="w-full rounded border-2 border-blue-500 bg-card/95 px-2 py-1 text-xs font-medium text-foreground shadow-md outline-none"
          />
        )}
      </div>
    ) : null}
    </>
  );
}
