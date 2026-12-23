import { z } from 'zod';

export const componentTypeSchema = z.enum([
  'physical_machine',
  'virtual_machine',
  'application_server',
  'web_server',
  'database_server',
  'load_balancer',
  'firewall',
  'router',
  'switch',
  'reverse_proxy',
  'cache_server',
  'monitoring_server',
  'external_service',
  'custom',
]);

export const environmentTypeSchema = z.enum([
  'production',
  'preproduction',
  'staging',
  'uat',
  'development',
  'testing',
  'dr',
  'other',
  'unspecified',
]);

export const componentStatusSchema = z.enum(['active', 'archived']);
export const ipAddressTypeSchema = z.enum(['ipv4', 'ipv6']);

export const ipAddressDtoSchema = z.object({
  id: z.string(),
  component_id: z.string(),
  environment_assignment_id: z.string().nullable().optional().default(null),
  address: z.string(),
  address_type: ipAddressTypeSchema,
  label: z.string().nullable(),
  is_primary: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const linkedDiagramRefSchema = z.object({
  diagram_id: z.string(),
  diagram_name: z.string(),
  node_id: z.string(),
});

export const componentLinkSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  component_type: componentTypeSchema,
  custom_type_label: z.string().nullable(),
  hostname: z.string().nullable(),
  environment: environmentTypeSchema,
  custom_environment_label: z.string().nullable(),
  zone_id: z.string().nullable().optional().default(null),
  zone_name: z.string().nullable().optional().default(null),
  operating_system: z.string().nullable(),
  owner: z.string().nullable(),
  status: componentStatusSchema,
  primary_ip: z.string().nullable(),
  ip_addresses: z.array(ipAddressDtoSchema),
  assigned_environments: z.array(environmentTypeSchema).optional().default([]),
  hosted_on_name: z.string().nullable().optional().default(null),
  shared_infrastructure: z.boolean().optional().default(false),
});

export const componentSummaryDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  component_type: componentTypeSchema,
  custom_type_label: z.string().nullable(),
  hostname: z.string().nullable(),
  environment: environmentTypeSchema,
  custom_environment_label: z.string().nullable(),
  zone_id: z.string().nullable().optional().default(null),
  zone_name: z.string().nullable().optional().default(null),
  owner: z.string().nullable(),
  status: componentStatusSchema,
  primary_ip: z.string().nullable(),
  ip_count: z.number(),
  diagram_count: z.number(),
  assigned_environments: z.array(environmentTypeSchema).optional().default([]),
  hosted_on_name: z.string().nullable().optional().default(null),
  shared_infrastructure: z.boolean().optional().default(false),
  created_at: z.string(),
  updated_at: z.string(),
  archived_at: z.string().nullable(),
});

export const componentDetailDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  component_type: componentTypeSchema,
  custom_type_label: z.string().nullable(),
  hostname: z.string().nullable(),
  description: z.string().nullable(),
  purpose: z.string().nullable(),
  environment: environmentTypeSchema,
  custom_environment_label: z.string().nullable(),
  zone_id: z.string().nullable().optional().default(null),
  zone_name: z.string().nullable().optional().default(null),
  operating_system: z.string().nullable(),
  cpu_cores: z.number().nullable(),
  memory_gb: z.number().nullable(),
  storage_gb: z.number().nullable(),
  additional_specs: z.string().nullable(),
  owner: z.string().nullable(),
  status: componentStatusSchema,
  ip_addresses: z.array(ipAddressDtoSchema),
  diagrams: z.array(linkedDiagramRefSchema),
  created_at: z.string(),
  updated_at: z.string(),
  archived_at: z.string().nullable(),
});

export const paginatedComponentsDtoSchema = z.object({
  items: z.array(componentSummaryDtoSchema),
  total: z.number(),
  page: z.number(),
  page_size: z.number(),
  total_pages: z.number(),
});

const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_REGEX = /^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/;

export function isValidIpAddress(value: string): boolean {
  const trimmed = value.trim();
  return IPV4_REGEX.test(trimmed) || (trimmed.includes(':') && IPV6_REGEX.test(trimmed));
}

export const ipInputRowSchema = z.object({
  ip_id: z.string().optional(),
  address: z
    .string()
    .trim()
    .min(2, 'IP address is required')
    .refine(isValidIpAddress, 'Enter a valid IPv4 or IPv6 address'),
  label: z.string().trim().max(100, 'Label is too long').optional().default(''),
  is_primary: z.boolean().default(false),
});

export const componentFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Component name is required').max(200),
    component_type: componentTypeSchema,
    custom_type_label: z.string().trim().max(100).optional().default(''),
    hostname: z.string().trim().max(255).optional().default(''),
    description: z.string().trim().max(4000).optional().default(''),
    purpose: z.string().trim().max(500).optional().default(''),
    environment: environmentTypeSchema.default('unspecified'),
    custom_environment_label: z.string().trim().max(100).optional().default(''),
    zone_id: z.string().optional().default(''),
    owner: z.string().trim().max(200).optional().default(''),
    operating_system: z.string().trim().max(200).optional().default(''),
    cpu_cores: z.string().trim().optional().default(''),
    memory_gb: z.string().trim().optional().default(''),
    storage_gb: z.string().trim().optional().default(''),
    additional_specs: z.string().trim().max(4000).optional().default(''),
    ip_addresses: z.array(ipInputRowSchema).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.cpu_cores) {
      const n = Number(data.cpu_cores);
      if (!Number.isInteger(n) || n < 1 || n > 4096) {
        ctx.addIssue({
          code: 'custom',
          path: ['cpu_cores'],
          message: 'CPU cores must be a whole number between 1 and 4096',
        });
      }
    }
    if (data.memory_gb) {
      const n = Number(data.memory_gb);
      if (!Number.isFinite(n) || n <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['memory_gb'],
          message: 'Memory (GB) must be a positive number',
        });
      }
    }
    if (data.storage_gb) {
      const n = Number(data.storage_gb);
      if (!Number.isFinite(n) || n <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['storage_gb'],
          message: 'Storage (GB) must be a positive number',
        });
      }
    }

    const primaryCount = data.ip_addresses.filter((ip) => ip.is_primary).length;
    if (primaryCount > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['ip_addresses'],
        message: 'Only one IP address may be marked as primary',
      });
    }

    const seen = new Set<string>();
    data.ip_addresses.forEach((ip, idx) => {
      const addr = ip.address.trim().toLowerCase();
      if (seen.has(addr)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ip_addresses', idx, 'address'],
          message: 'Duplicate IP address on the same component',
        });
      }
      seen.add(addr);
    });
  });

export type ComponentFormValues = z.input<typeof componentFormSchema>;
