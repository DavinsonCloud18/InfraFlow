import { z } from 'zod';
import {
  componentStatusSchema,
  componentSummaryDtoSchema,
  environmentTypeSchema,
} from '@/modules/inventory/schemas/component';

export const zoneTypeSchema = z.enum([
  'internet',
  'dmz',
  'web',
  'application',
  'database',
  'internal',
  'monitoring',
  'external',
  'custom',
]);

export const zoneLinkSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  zone_type: zoneTypeSchema,
  environment: environmentTypeSchema,
  description: z.string().nullable(),
  color: z.string().nullable(),
  status: componentStatusSchema,
  component_count: z.number(),
});

export const zoneSummaryDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  zone_type: zoneTypeSchema,
  environment: environmentTypeSchema,
  description: z.string().nullable(),
  color: z.string().nullable(),
  status: componentStatusSchema,
  component_count: z.number(),
  diagram_count: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
  archived_at: z.string().nullable(),
});

export const zoneDetailDtoSchema = zoneSummaryDtoSchema.extend({
  components: z.array(componentSummaryDtoSchema),
});

export const paginatedZonesDtoSchema = z.object({
  items: z.array(zoneSummaryDtoSchema),
  total: z.number(),
  page: z.number(),
  page_size: z.number(),
  total_pages: z.number(),
});

export const zoneFormSchema = z.object({
  name: z.string().trim().min(1, 'Zone name is required').max(200),
  zone_type: zoneTypeSchema,
  environment: environmentTypeSchema.default('unspecified'),
  description: z.string().trim().max(4000).optional().default(''),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Use a valid hex color (e.g. #2563eb)')
    .optional()
    .default('#2563eb'),
});

export type ZoneFormValues = z.input<typeof zoneFormSchema>;
