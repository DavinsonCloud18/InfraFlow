import { z } from 'zod';

export const databaseHealthSchema = z.object({
  status: z.enum(['ok', 'error']),
  dialect: z.string(),
  foreign_keys_enabled: z.boolean().nullable().optional(),
  journal_mode: z.string().nullable().optional(),
});

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  application: z.string(),
  version: z.string(),
  environment: z.string(),
  timestamp: z.string(),
  database: databaseHealthSchema,
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
