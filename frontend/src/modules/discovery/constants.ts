import type {
  DiscoveryHostAvailability,
  DiscoveryImportStatus,
  DiscoveryMatchStatus,
  DiscoveryPortResultStatus,
  DiscoverySessionStatus,
} from '@/modules/discovery/types';

export const COMMON_TCP_PORT_PRESETS: { label: string; port: number }[] = [
  { label: 'HTTP', port: 80 },
  { label: 'HTTPS', port: 443 },
  { label: 'SSH', port: 22 },
  { label: 'FTP', port: 21 },
  { label: 'SMTP', port: 25 },
  { label: 'DNS (TCP)', port: 53 },
  { label: 'MySQL', port: 3306 },
  { label: 'PostgreSQL', port: 5432 },
  { label: 'MSSQL', port: 1433 },
  { label: 'Redis', port: 6379 },
  { label: 'MongoDB', port: 27017 },
];

export const DISCOVERY_SESSION_STATUS_META: Record<
  DiscoverySessionStatus,
  { label: string; badgeClass: string }
> = {
  draft: { label: 'Draft', badgeClass: 'border-slate-200 bg-slate-100 text-slate-700' },
  pending: { label: 'Pending', badgeClass: 'border-sky-200 bg-sky-50 text-sky-700' },
  running: { label: 'Running', badgeClass: 'border-blue-200 bg-blue-50 text-blue-700' },
  completed: { label: 'Completed', badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  completed_with_errors: {
    label: 'Completed w/ Errors',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  failed: { label: 'Failed', badgeClass: 'border-red-200 bg-red-50 text-red-700' },
  cancelled: { label: 'Cancelled', badgeClass: 'border-slate-200 bg-slate-100 text-slate-600' },
};

export const HOST_AVAILABILITY_META: Record<
  DiscoveryHostAvailability,
  { label: string; badgeClass: string }
> = {
  responsive: {
    label: 'Responsive',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  no_response: {
    label: 'No Response',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  error: { label: 'Error', badgeClass: 'border-red-200 bg-red-50 text-red-700' },
  not_tested: { label: 'Not Tested', badgeClass: 'border-slate-200 bg-slate-100 text-slate-600' },
};

export const PORT_RESULT_META: Record<
  DiscoveryPortResultStatus,
  { label: string; badgeClass: string }
> = {
  open: { label: 'Open', badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  closed: { label: 'Closed', badgeClass: 'border-slate-200 bg-slate-100 text-slate-700' },
  filtered_no_response: {
    label: 'Filtered / No Response',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  error: { label: 'Error', badgeClass: 'border-red-200 bg-red-50 text-red-700' },
};

export const MATCH_STATUS_META: Record<
  DiscoveryMatchStatus,
  { label: string; badgeClass: string }
> = {
  no_match: { label: 'No Match', badgeClass: 'border-slate-200 bg-slate-100 text-slate-600' },
  exact_ip_match: {
    label: 'Exact IP Match',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-700',
  },
  multiple_matches: {
    label: 'Multiple Matches',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
};

export const IMPORT_STATUS_META: Record<
  DiscoveryImportStatus,
  { label: string; badgeClass: string }
> = {
  not_imported: {
    label: 'Awaiting Review',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-700',
  },
  imported: { label: 'Imported', badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  excluded: { label: 'Excluded', badgeClass: 'border-slate-200 bg-slate-100 text-slate-500' },
};
