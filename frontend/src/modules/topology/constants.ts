import type { EdgeType, StrokeStyle, VisualNodeType } from '@/modules/topology/types';

export interface VisualNodeTypeMeta {
  type: VisualNodeType;
  label: string;
  shortLabel: string;
  defaultBackground: string;
  defaultBorder: string;
  defaultText: string;
  accentColor: string;
  defaultWidth: number;
  defaultHeight: number;
}

/**
 * Data-driven visual definitions for Phase 1 topology node categories.
 * Visual appearance only — infrastructure classifications belong to Phase 2.
 */
export const VISUAL_NODE_TYPES: Record<VisualNodeType, VisualNodeTypeMeta> = {
  generic_server: {
    type: 'generic_server',
    label: 'Generic Server',
    shortLabel: 'Server',
    defaultBackground: '#ffffff',
    defaultBorder: '#2563eb',
    defaultText: '#0f172a',
    accentColor: '#2563eb',
    defaultWidth: 180,
    defaultHeight: 74,
  },
  generic_device: {
    type: 'generic_device',
    label: 'Generic Device',
    shortLabel: 'Device',
    defaultBackground: '#ffffff',
    defaultBorder: '#0d9488',
    defaultText: '#0f172a',
    accentColor: '#0d9488',
    defaultWidth: 180,
    defaultHeight: 74,
  },
  generic_service: {
    type: 'generic_service',
    label: 'Generic Service',
    shortLabel: 'Service',
    defaultBackground: '#ffffff',
    defaultBorder: '#7c3aed',
    defaultText: '#0f172a',
    accentColor: '#7c3aed',
    defaultWidth: 180,
    defaultHeight: 74,
  },
  generic_external_entity: {
    type: 'generic_external_entity',
    label: 'Generic External Entity',
    shortLabel: 'External',
    defaultBackground: '#f8fafc',
    defaultBorder: '#d97706',
    defaultText: '#0f172a',
    accentColor: '#d97706',
    defaultWidth: 190,
    defaultHeight: 74,
  },
  generic_custom_node: {
    type: 'generic_custom_node',
    label: 'Generic Custom Node',
    shortLabel: 'Custom',
    defaultBackground: '#ffffff',
    defaultBorder: '#475569',
    defaultText: '#0f172a',
    accentColor: '#475569',
    defaultWidth: 180,
    defaultHeight: 74,
  },
};

export const VISUAL_NODE_TYPE_LIST: VisualNodeTypeMeta[] = Object.values(VISUAL_NODE_TYPES);

export const EDGE_TYPE_OPTIONS: { value: EdgeType; label: string }[] = [
  { value: 'smoothstep', label: 'Smooth Step' },
  { value: 'default', label: 'Bezier Curve' },
  { value: 'straight', label: 'Straight' },
  { value: 'step', label: 'Orthogonal Step' },
];

export const STROKE_STYLE_OPTIONS: { value: StrokeStyle; label: string; dashArray?: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed', dashArray: '6 4' },
  { value: 'dotted', label: 'Dotted', dashArray: '2 4' },
];

export const CANVAS_GRID_SIZE = 20;
export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 3.0;
export const MAX_HISTORY_ENTRIES = 100;
