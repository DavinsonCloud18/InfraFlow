import type { ZoneType } from '@/modules/zones/types';

export interface ZoneTypeMeta {
  value: ZoneType;
  label: string;
  defaultColor: string;
}

export const ZONE_TYPES: Record<ZoneType, ZoneTypeMeta> = {
  internet: { value: 'internet', label: 'Internet', defaultColor: '#0284c7' },
  dmz: { value: 'dmz', label: 'DMZ', defaultColor: '#ea580c' },
  web: { value: 'web', label: 'Web', defaultColor: '#2563eb' },
  application: { value: 'application', label: 'Application', defaultColor: '#4f46e5' },
  database: { value: 'database', label: 'Database', defaultColor: '#7c3aed' },
  internal: { value: 'internal', label: 'Internal', defaultColor: '#0d9488' },
  monitoring: { value: 'monitoring', label: 'Monitoring', defaultColor: '#16a34a' },
  external: { value: 'external', label: 'External', defaultColor: '#d97706' },
  custom: { value: 'custom', label: 'Custom', defaultColor: '#475569' },
};

export const ZONE_TYPE_LIST: ZoneTypeMeta[] = Object.values(ZONE_TYPES);

export function getZoneTypeLabel(type: ZoneType): string {
  return ZONE_TYPES[type]?.label ?? type;
}

export function getZoneDefaultColor(type: ZoneType): string {
  return ZONE_TYPES[type]?.defaultColor ?? '#475569';
}
