import type { ComponentType, EnvironmentType } from '@/modules/inventory/types';

export interface ComponentTypeMeta {
  value: ComponentType;
  label: string;
  accentColor: string;
}

export const COMPONENT_TYPES: Record<ComponentType, ComponentTypeMeta> = {
  physical_machine: {
    value: 'physical_machine',
    label: 'Physical Machine',
    accentColor: '#0f172a',
  },
  virtual_machine: {
    value: 'virtual_machine',
    label: 'Virtual Machine',
    accentColor: '#4f46e5',
  },
  application_server: {
    value: 'application_server',
    label: 'Application Server',
    accentColor: '#2563eb',
  },
  web_server: {
    value: 'web_server',
    label: 'Web Server',
    accentColor: '#0284c7',
  },
  database_server: {
    value: 'database_server',
    label: 'Database Server',
    accentColor: '#7c3aed',
  },
  load_balancer: {
    value: 'load_balancer',
    label: 'Load Balancer',
    accentColor: '#0d9488',
  },
  firewall: {
    value: 'firewall',
    label: 'Firewall',
    accentColor: '#dc2626',
  },
  router: {
    value: 'router',
    label: 'Router',
    accentColor: '#0f766e',
  },
  switch: {
    value: 'switch',
    label: 'Switch',
    accentColor: '#0891b2',
  },
  reverse_proxy: {
    value: 'reverse_proxy',
    label: 'Reverse Proxy',
    accentColor: '#4f46e5',
  },
  cache_server: {
    value: 'cache_server',
    label: 'Cache Server',
    accentColor: '#ea580c',
  },
  monitoring_server: {
    value: 'monitoring_server',
    label: 'Monitoring Server',
    accentColor: '#16a34a',
  },
  external_service: {
    value: 'external_service',
    label: 'External Service',
    accentColor: '#d97706',
  },
  custom: {
    value: 'custom',
    label: 'Custom',
    accentColor: '#475569',
  },
};

export const COMPONENT_TYPE_LIST: ComponentTypeMeta[] = Object.values(COMPONENT_TYPES);

export const ENVIRONMENT_OPTIONS: { value: EnvironmentType; label: string }[] = [
  { value: 'production', label: 'Production' },
  { value: 'preproduction', label: 'PreProduction' },
  { value: 'staging', label: 'Staging' },
  { value: 'uat', label: 'UAT' },
  { value: 'development', label: 'Development' },
  { value: 'testing', label: 'Testing' },
  { value: 'dr', label: 'DR' },
  { value: 'other', label: 'Other' },
  { value: 'unspecified', label: 'Unspecified' },
];

export const ENVIRONMENT_LABELS: Record<EnvironmentType, string> = Object.fromEntries(
  ENVIRONMENT_OPTIONS.map((opt) => [opt.value, opt.label]),
) as Record<EnvironmentType, string>;

export function getComponentTypeDisplay(
  type: ComponentType,
  customLabel?: string | null,
): string {
  if (type === 'custom' && customLabel?.trim()) {
    return customLabel.trim();
  }
  return COMPONENT_TYPES[type]?.label ?? type;
}

export function getEnvironmentDisplay(
  env: EnvironmentType,
  customLabel?: string | null,
): string {
  if (env === 'other' && customLabel?.trim()) {
    return customLabel.trim();
  }
  return ENVIRONMENT_LABELS[env] ?? env;
}
