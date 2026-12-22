import { z } from 'zod';
import { isValidIpAddress } from '@/modules/inventory/schemas/component';

export const localTestFormSchema = z
  .object({
    test_type: z.enum(['icmp', 'tcp']),
    destination_ip: z
      .string()
      .trim()
      .min(2, 'Destination IP address is required.')
      .refine((v) => isValidIpAddress(v), 'Enter a valid IPv4 or IPv6 address.'),
    destination_port: z.string().trim().optional(),
    connection_id: z.string().trim().optional(),
    connection_port_id: z.string().trim().optional(),
    target_component_id: z.string().trim().optional(),
    timeout_seconds: z.string().trim().optional(),
    attempts: z.string().trim().optional(),
    notes: z.string().max(2000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.test_type === 'tcp') {
      if (data.connection_id && !data.connection_port_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['connection_port_id'],
          message: 'Select a documented TCP port for this Connection.',
        });
      }
      if (!data.connection_port_id) {
        const parsed = Number(data.destination_port);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['destination_port'],
            message: 'TCP port must be an integer between 1 and 65535.',
          });
        }
      }
    }
  });

export type LocalTestFormValues = z.infer<typeof localTestFormSchema>;

export const pamTestFormSchema = z
  .object({
    test_type: z.enum(['icmp', 'tcp']),
    connection_id: z.string().trim().optional(),
    connection_port_id: z.string().trim().optional(),
    execution_component_id: z.string().trim().optional(),
    execution_origin: z
      .string()
      .trim()
      .min(1, 'Execution origin is required (e.g. APP-SERVER-01).')
      .max(200),
    destination_ip: z
      .string()
      .trim()
      .min(2, 'Destination IP address is required.')
      .refine((v) => isValidIpAddress(v), 'Enter a valid IPv4 or IPv6 address.'),
    destination_port: z.string().trim().optional(),
    result: z.enum(['success', 'failed']),
    tested_at: z.string().trim().min(1, 'Actual test timestamp is required.'),
    response_time_ms: z.string().trim().optional(),
    notes: z.string().max(2000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.test_type === 'tcp') {
      if (data.connection_id && !data.connection_port_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['connection_port_id'],
          message: 'Select a documented TCP port for this Connection.',
        });
      }
      if (!data.connection_port_id) {
        const parsed = Number(data.destination_port);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['destination_port'],
            message: 'TCP port must be an integer between 1 and 65535.',
          });
        }
      }
    }

    if (data.response_time_ms && data.response_time_ms.length > 0) {
      const num = Number(data.response_time_ms);
      if (!Number.isFinite(num) || num < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['response_time_ms'],
          message: 'Response time must be a non-negative number.',
        });
      }
    }
  });

export type PamTestFormValues = z.infer<typeof pamTestFormSchema>;
