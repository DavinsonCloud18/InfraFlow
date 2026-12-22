import type {
  ConnectionOverallTestStatus,
  ExecutionMethod,
  PortTestStatus,
  ServerIcmpStatus,
  TestApplicability,
  TestResultStatus,
} from '@/modules/testing/types';

export const TEST_RESULT_META: Record<
  TestResultStatus,
  { label: string; badgeClass: string }
> = {
  success: {
    label: 'Success',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  failed: {
    label: 'Failed',
    badgeClass: 'border-red-200 bg-red-50 text-red-700',
  },
  error: {
    label: 'Error',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
  },
};

export const PORT_STATUS_META: Record<
  PortTestStatus,
  { label: string; badgeClass: string; dotColor: string }
> = {
  verified: {
    label: 'Verified',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    dotColor: '#16a34a',
  },
  failed: {
    label: 'Failed',
    badgeClass: 'border-red-200 bg-red-50 text-red-700',
    dotColor: '#dc2626',
  },
  error: {
    label: 'Error',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotColor: '#d97706',
  },
  unknown: {
    label: 'Unknown',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotColor: '#d97706',
  },
  untested: {
    label: 'Untested',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
    dotColor: '#94a3b8',
  },
};

export const CONNECTION_OVERALL_STATUS_META: Record<
  ConnectionOverallTestStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    edgeColor: string;
    edgeDashed: boolean;
  }
> = {
  all_verified: {
    label: 'All Verified',
    shortLabel: 'Verified',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    edgeColor: '#16a34a',
    edgeDashed: false,
  },
  partially_verified: {
    label: 'Partially Verified',
    shortLabel: 'Partial',
    badgeClass: 'border-teal-200 bg-teal-50 text-teal-700',
    edgeColor: '#0d9488',
    edgeDashed: false,
  },
  failed: {
    label: 'Failed',
    shortLabel: 'Failed',
    badgeClass: 'border-red-200 bg-red-50 text-red-700',
    edgeColor: '#dc2626',
    edgeDashed: true,
  },
  error_or_unknown: {
    label: 'Error / Unknown',
    shortLabel: 'Error',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    edgeColor: '#d97706',
    edgeDashed: true,
  },
  untested: {
    label: 'Untested',
    shortLabel: 'Untested',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
    edgeColor: '#94a3b8',
    edgeDashed: true,
  },
};

export const SERVER_ICMP_STATUS_META: Record<
  ServerIcmpStatus,
  { label: string; badgeClass: string; description: string }
> = {
  icmp_responding: {
    label: 'ICMP Responding',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    description: 'Latest ICMP ping received a response. Does not confirm application port health.',
  },
  no_icmp_response: {
    label: 'No ICMP Response',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    description:
      'No ICMP response was received. ICMP may be blocked by firewall or disabled; this does not prove the server is offline.',
  },
  not_tested: {
    label: 'Not Tested',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
    description: 'No ICMP availability check has been recorded for this component yet.',
  },
};

export const APPLICABILITY_META: Record<
  TestApplicability,
  { label: string; badgeClass: string; description: string }
> = {
  direct: {
    label: 'Direct',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    description: 'Execution origin matches the documented source component.',
  },
  indirect: {
    label: 'Indirect',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-700',
    description:
      'Execution origin differs from the documented source. Observation is recorded but does not mark the Connection as Verified.',
  },
  unknown: {
    label: 'Unknown Origin',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    description:
      'Execution origin could not be matched to a known component. Not counted as Direct proof.',
  },
};

export const EXECUTION_METHOD_META: Record<
  ExecutionMethod,
  { label: string; badgeClass: string }
> = {
  local: {
    label: 'Local',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-700',
  },
  pam: {
    label: 'PAM (Manual)',
    badgeClass: 'border-violet-200 bg-violet-50 text-violet-700',
  },
};

export function formatTestAge(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 60) return 'Tested just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `Tested ${diffMinutes} minute${diffMinutes === 1 ? '' : 's'} ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `Tested ${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `Tested ${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

export function formatDateTimeLocalValue(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
