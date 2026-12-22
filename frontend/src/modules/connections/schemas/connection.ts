import { z } from 'zod';
import {
  componentStatusSchema,
  componentTypeSchema,
  environmentTypeSchema,
  ipAddressDtoSchema,
} from '@/modules/inventory/schemas/component';

export const connectionProtocolSchema = z.enum(['tcp', 'udp', 'icmp', 'other']);

export const connectionPortDtoSchema = z.object({
  id: z.string(),
  connection_id: z.string(),
  protocol: connectionProtocolSchema,
  port: z.number().nullable(),
  description: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const connectionEndpointSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  component_type: componentTypeSchema,
  hostname: z.string().nullable(),
  environment: environmentTypeSchema,
  status: componentStatusSchema,
  primary_ip: z.string().nullable(),
  zone_id: z.string().nullable(),
  zone_name: z.string().nullable(),
  ip_addresses: z.array(ipAddressDtoSchema),
});

export const connectionLinkSummarySchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  source_component_id: z.string(),
  source_component_name: z.string(),
  destination_component_id: z.string(),
  destination_component_name: z.string(),
  purpose: z.string().nullable(),
  description: z.string().nullable(),
  status: componentStatusSchema,
  requires_attention: z.boolean(),
  ports: z.array(connectionPortDtoSchema),
});

export const connectionSummaryDtoSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  source_component_id: z.string(),
  source_component_name: z.string(),
  source_component_status: componentStatusSchema,
  destination_component_id: z.string(),
  destination_component_name: z.string(),
  destination_component_status: componentStatusSchema,
  environment: environmentTypeSchema,
  purpose: z.string().nullable(),
  description: z.string().nullable(),
  status: componentStatusSchema,
  requires_attention: z.boolean(),
  ports: z.array(connectionPortDtoSchema),
  diagram_count: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
  archived_at: z.string().nullable(),
});

export const connectionDetailDtoSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  purpose: z.string().nullable(),
  description: z.string().nullable(),
  environment: environmentTypeSchema,
  status: componentStatusSchema,
  requires_attention: z.boolean(),
  source_component: connectionEndpointSummarySchema,
  destination_component: connectionEndpointSummarySchema,
  ports: z.array(connectionPortDtoSchema),
  diagrams: z.array(
    z.object({
      diagram_id: z.string(),
      diagram_name: z.string(),
      edge_id: z.string(),
    }),
  ),
  created_at: z.string(),
  updated_at: z.string(),
  archived_at: z.string().nullable(),
});

export const paginatedConnectionsDtoSchema = z.object({
  items: z.array(connectionSummaryDtoSchema),
  total: z.number(),
  page: z.number(),
  page_size: z.number(),
  total_pages: z.number(),
});

const portRowSchema = z
  .object({
    protocol: connectionProtocolSchema,
    port: z.string().trim().optional().default(''),
    description: z.string().trim().max(300).optional().default(''),
  })
  .superRefine((row, ctx) => {
    if (row.protocol === 'tcp' || row.protocol === 'udp') {
      if (!row.port) {
        ctx.addIssue({
          code: 'custom',
          path: ['port'],
          message: `${row.protocol.toUpperCase()} requires a port (1-65535)`,
        });
        return;
      }
      const num = Number(row.port);
      if (!Number.isInteger(num) || num < 1 || num > 65535) {
        ctx.addIssue({
          code: 'custom',
          path: ['port'],
          message: 'Port must be an integer between 1 and 65535',
        });
      }
    } else if (row.protocol === 'icmp' && row.port) {
      ctx.addIssue({
        code: 'custom',
        path: ['port'],
        message: 'ICMP does not use a port number',
      });
    } else if (row.protocol === 'other' && row.port) {
      const num = Number(row.port);
      if (!Number.isInteger(num) || num < 1 || num > 65535) {
        ctx.addIssue({
          code: 'custom',
          path: ['port'],
          message: 'Port must be an integer between 1 and 65535',
        });
      }
    }
  });

export const connectionFormSchema = z
  .object({
    name: z.string().trim().max(200).optional().default(''),
    source_component_id: z.string().min(1, 'Select a source component'),
    destination_component_id: z.string().min(1, 'Select a destination component'),
    purpose: z.string().trim().max(500).optional().default(''),
    description: z.string().trim().max(4000).optional().default(''),
    ports: z.array(portRowSchema).min(1, 'Add at least one protocol/port definition'),
  })
  .superRefine((data, ctx) => {
    if (
      data.source_component_id &&
      data.destination_component_id &&
      data.source_component_id === data.destination_component_id
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['destination_component_id'],
        message: 'Destination must be different from source component',
      });
    }

    const seen = new Set<string>();
    data.ports.forEach((p, idx) => {
      const key = `${p.protocol}:${p.port || ''}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ports', idx, 'port'],
          message: 'Duplicate protocol/port in this connection',
        });
      }
      seen.add(key);
    });
  });

export type ConnectionFormValues = z.input<typeof connectionFormSchema>;
