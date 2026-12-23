import { z } from 'zod';
import { connectionLinkSummarySchema } from '@/modules/connections/schemas/connection';
import {
  componentLinkSummarySchema,
  environmentTypeSchema,
} from '@/modules/inventory/schemas/component';
import { zoneLinkSummarySchema } from '@/modules/zones/schemas/zone';

export const visualNodeTypeSchema = z.enum([
  'generic_server',
  'generic_device',
  'generic_service',
  'generic_external_entity',
  'generic_custom_node',
]);

export const edgeTypeSchema = z.enum(['default', 'straight', 'step', 'smoothstep']);
export const strokeStyleSchema = z.enum(['solid', 'dashed', 'dotted']);
export const annotationTypeSchema = z.enum(['text', 'rectangle', 'ellipse', 'freehand']);

export const viewportStateSchema = z.object({
  x: z.number(),
  y: z.number(),
  zoom: z.number(),
});

export const nodeStyleDataSchema = z.object({
  background_color: z.string().nullable().optional(),
  border_color: z.string().nullable().optional(),
  text_color: z.string().nullable().optional(),
  border_style: strokeStyleSchema.nullable().optional(),
  group_id: z.string().nullable().optional(),
});

export const edgeStyleDataSchema = z.object({
  stroke_color: z.string().nullable().optional(),
  stroke_width: z.number().nullable().optional(),
  stroke_style: strokeStyleSchema.nullable().optional(),
  curve_offset: z.number().nullable().optional(),
  label_offset_x: z.number().nullable().optional(),
  label_offset_y: z.number().nullable().optional(),
});

export const annotationStyleDataSchema = z.object({
  fill_color: z.string().nullable().optional(),
  stroke_color: z.string().nullable().optional(),
  text_color: z.string().nullable().optional(),
  stroke_width: z.number().nullable().optional(),
  font_size: z.number().nullable().optional(),
  opacity: z.number().nullable().optional(),
  group_id: z.string().nullable().optional(),
});

export const zoneVisualSettingsSchema = z.object({
  border_style: strokeStyleSchema.nullable().optional(),
  opacity: z.number().nullable().optional(),
  collapsed: z.boolean().nullable().optional(),
  group_id: z.string().nullable().optional(),
});

export const diagramZoneSchema = z.object({
  id: z.string(),
  diagram_id: z.string(),
  zone_id: z.string(),
  position_x: z.number(),
  position_y: z.number(),
  width: z.number(),
  height: z.number(),
  visual_settings: zoneVisualSettingsSchema,
  zone: zoneLinkSummarySchema.nullable().optional().default(null),
  created_at: z.string(),
  updated_at: z.string(),
});

export const diagramNodeSchema = z.object({
  id: z.string(),
  diagram_id: z.string(),
  component_id: z.string().nullable(),
  diagram_zone_id: z.string().nullable().optional().default(null),
  label: z.string(),
  custom_label: z.string().nullable().optional().default(null),
  visual_type: visualNodeTypeSchema,
  position_x: z.number(),
  position_y: z.number(),
  width: z.number(),
  height: z.number(),
  style_data: nodeStyleDataSchema,
  component: componentLinkSummarySchema.nullable().optional().default(null),
  created_at: z.string(),
  updated_at: z.string(),
});

export const diagramEdgeSchema = z.object({
  id: z.string(),
  diagram_id: z.string(),
  connection_id: z.string().nullable(),
  source_node_id: z.string(),
  target_node_id: z.string(),
  label: z.string().nullable(),
  edge_type: edgeTypeSchema,
  animated: z.boolean(),
  style_data: edgeStyleDataSchema,
  connection: connectionLinkSummarySchema.nullable().optional().default(null),
  created_at: z.string(),
  updated_at: z.string(),
});

export const diagramAnnotationSchema = z.object({
  id: z.string(),
  diagram_id: z.string(),
  annotation_type: annotationTypeSchema,
  position_x: z.number(),
  position_y: z.number(),
  width: z.number(),
  height: z.number(),
  content: z.string(),
  style_data: annotationStyleDataSchema,
  z_index: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const diagramSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  environment: environmentTypeSchema.optional(),
  environment_review_required: z.boolean().optional(),
  node_count: z.number(),
  edge_count: z.number(),
  annotation_count: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const diagramDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  environment: environmentTypeSchema.optional(),
  environment_review_required: z.boolean().optional(),
  viewport: viewportStateSchema,
  zones: z.array(diagramZoneSchema).optional().default([]),
  nodes: z.array(diagramNodeSchema),
  edges: z.array(diagramEdgeSchema),
  annotations: z.array(diagramAnnotationSchema),
  created_at: z.string(),
  updated_at: z.string(),
});

export type DiagramSummaryDto = z.infer<typeof diagramSummarySchema>;
export type DiagramDetailDto = z.infer<typeof diagramDetailSchema>;
export type DiagramZoneDto = z.infer<typeof diagramZoneSchema>;
export type DiagramNodeDto = z.infer<typeof diagramNodeSchema>;
export type DiagramEdgeDto = z.infer<typeof diagramEdgeSchema>;
export type DiagramAnnotationDto = z.infer<typeof diagramAnnotationSchema>;
