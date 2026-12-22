import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  Play,
  RotateCcw,
  Search,
} from 'lucide-react';
import { listConnections } from '@/modules/connections/services/connectionsApi';
import { ENVIRONMENT_OPTIONS } from '@/modules/inventory/constants';
import { listComponents } from '@/modules/inventory/services/componentsApi';
import {
  NetworkTestModal,
  type NetworkTestModalContext,
} from '@/modules/testing/components/NetworkTestModal';
import { TestRecordDetailModal } from '@/modules/testing/components/TestRecordDetailModal';
import {
  APPLICABILITY_META,
  EXECUTION_METHOD_META,
  TEST_RESULT_META,
  formatTestAge,
} from '@/modules/testing/constants';
import {
  getNetworkTestingOverview,
  listNetworkTests,
} from '@/modules/testing/services/networkTestsApi';
import type {
  ExecutionMethod,
  NetworkTestDto,
  NetworkTestType,
  TestResultStatus,
} from '@/modules/testing/types';
import { cn } from '@/utils/cn';

export function NetworkTestingPage() {
  const [search, setSearch] = useState('');
  const [environment, setEnvironment] = useState('');
  const [componentId, setComponentId] = useState('');
  const [connectionId, setConnectionId] = useState('');
  const [testType, setTestType] = useState<NetworkTestType | ''>('');
  const [executionMethod, setExecutionMethod] = useState<ExecutionMethod | ''>('');
  const [resultFilter, setResultFilter] = useState<TestResultStatus | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [modalState, setModalState] = useState<{
    open: boolean;
    context?: NetworkTestModalContext;
  }>({ open: false });
  const [selectedRecord, setSelectedRecord] = useState<NetworkTestDto | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['network-tests', 'overview'],
    queryFn: getNetworkTestingOverview,
  });

  const componentsQuery = useQuery({
    queryKey: ['components', 'testing-filter-options'],
    queryFn: () => listComponents({ status: 'all', page: 1, page_size: 100 }),
  });

  const connectionsQuery = useQuery({
    queryKey: ['connections', 'testing-filter-options'],
    queryFn: () => listConnections({ status: 'all', page: 1, page_size: 100 }),
  });

  const testsQuery = useQuery({
    queryKey: [
      'network-tests',
      'list',
      {
        search,
        environment,
        componentId,
        connectionId,
        testType,
        executionMethod,
        resultFilter,
        dateFrom,
        dateTo,
        page,
      },
    ],
    queryFn: () =>
      listNetworkTests({
        search: search || undefined,
        environment: environment || undefined,
        component_id: componentId || undefined,
        connection_id: connectionId || undefined,
        test_type: testType || undefined,
        execution_method: executionMethod || undefined,
        result: resultFilter || undefined,
        date_from: dateFrom ? new Date(dateFrom).toISOString() : undefined,
        date_to: dateTo ? new Date(`${dateTo}T23:59:59.999Z`).toISOString() : undefined,
        page,
        page_size: 20,
      }),
  });

  const resetFilters = () => {
    setSearch('');
    setEnvironment('');
    setComponentId('');
    setConnectionId('');
    setTestType('');
    setExecutionMethod('');
    setResultFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const overview = overviewQuery.data;
  const pageData = testsQuery.data;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-5 py-3.5">
        <div>
          <h1 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
            Network Connectivity Testing
          </h1>
          <p className="text-xs text-muted-foreground">
            On-demand Local verification ({overview?.defaults.local_origin ?? 'InfraFlow Host'}) and
            manual PAM test evidence. No background monitoring.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModalState({ open: true, context: { initialTab: 'local' } })}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Run Local Test
          </button>
          <button
            type="button"
            onClick={() => setModalState({ open: true, context: { initialTab: 'pam' } })}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Record PAM Test
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {/* Summary Cards */}
        <section
          aria-label="Test summary"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        >
          <div className="rounded-lg border border-border bg-card p-3.5">
            <p className="text-[11px] font-medium text-muted-foreground">Total Recorded Tests</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
              {overview?.total_tests ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
            <p className="text-[11px] font-medium text-emerald-800">Successful Tests</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">
              {overview?.successful_tests ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5">
            <p className="text-[11px] font-medium text-red-800">Failed Tests</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-red-700">
              {overview?.failed_tests ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
            <p className="text-[11px] font-medium text-amber-800">Error Results</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-amber-800">
              {overview?.error_tests ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-3.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              Untested Active Connections
            </p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
              {overview?.untested_active_connections ?? 0}
            </p>
          </div>
        </section>

        {/* Filter Bar */}
        <section
          aria-label="Filter test history"
          className="space-y-2.5 rounded-lg border border-border bg-card p-3.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search test history"
                placeholder="Search target IP, origin, notes..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-border bg-background py-1.5 pl-8 pr-3 text-xs"
              />
            </div>

            <select
              aria-label="Filter by environment"
              value={environment}
              onChange={(e) => {
                setEnvironment(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              <option value="">All Environments</option>
              {ENVIRONMENT_OPTIONS.map((env) => (
                <option key={env.value} value={env.value}>
                  {env.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by test type"
              value={testType}
              onChange={(e) => {
                setTestType(e.target.value as NetworkTestType | '');
                setPage(1);
              }}
              className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              <option value="">All Types</option>
              <option value="tcp">TCP</option>
              <option value="icmp">ICMP</option>
            </select>

            <select
              aria-label="Filter by execution method"
              value={executionMethod}
              onChange={(e) => {
                setExecutionMethod(e.target.value as ExecutionMethod | '');
                setPage(1);
              }}
              className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              <option value="">All Methods</option>
              <option value="local">Local</option>
              <option value="pam">PAM</option>
            </select>

            <select
              aria-label="Filter by result"
              value={resultFilter}
              onChange={(e) => {
                setResultFilter(e.target.value as TestResultStatus | '');
                setPage(1);
              }}
              className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              <option value="">All Results</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
              <option value="error">Error</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by component"
              value={componentId}
              onChange={(e) => {
                setComponentId(e.target.value);
                setPage(1);
              }}
              className="max-w-[220px] rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              <option value="">All Components</option>
              {(componentsQuery.data?.items ?? []).map((comp) => (
                <option key={comp.id} value={comp.id}>
                  {comp.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by connection"
              value={connectionId}
              onChange={(e) => {
                setConnectionId(e.target.value);
                setPage(1);
              }}
              className="max-w-[260px] rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              <option value="">All Connections</option>
              {(connectionsQuery.data?.items ?? []).map((conn) => (
                <option key={conn.id} value={conn.id}>
                  {conn.source_component_name} → {conn.destination_component_name}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              From
              <input
                type="date"
                aria-label="Filter date from"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
              />
            </label>

            <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              To
              <input
                type="date"
                aria-label="Filter date to"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
              />
            </label>

            <button
              type="button"
              onClick={resetFilters}
              className="ml-auto inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          </div>
        </section>

        {/* Recent Test Results Table */}
        <section className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                  <th className="px-3.5 py-2.5">Target / Scope</th>
                  <th className="px-3.5 py-2.5">Execution Origin</th>
                  <th className="px-3.5 py-2.5">Type / Port</th>
                  <th className="px-3.5 py-2.5">Method</th>
                  <th className="px-3.5 py-2.5">Applicability</th>
                  <th className="px-3.5 py-2.5">Result</th>
                  <th className="px-3.5 py-2.5">Tested At</th>
                  <th className="px-3.5 py-2.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {testsQuery.isPending ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                      Loading test history...
                    </td>
                  </tr>
                ) : testsQuery.isError ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-destructive">
                      Failed to load network test history.
                    </td>
                  </tr>
                ) : !pageData || pageData.items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                      No network test records found. Run a Local test or record a PAM test to begin.
                    </td>
                  </tr>
                ) : (
                  pageData.items.map((item) => {
                    const resMeta = TEST_RESULT_META[item.result];
                    const methodMeta = EXECUTION_METHOD_META[item.execution_method];
                    const appMeta = item.applicability
                      ? APPLICABILITY_META[item.applicability]
                      : null;

                    return (
                      <tr key={item.id} className="hover:bg-muted/30">
                        <td className="px-3.5 py-2.5">
                          <div className="font-mono font-semibold text-foreground">
                            {item.destination_ip}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {item.connection_source_name && item.connection_destination_name
                              ? `${item.connection_source_name} → ${item.connection_destination_name}`
                              : item.target_component_name ?? 'Direct IP target'}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-foreground">
                          {item.execution_origin}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono uppercase text-foreground">
                          {item.test_type}
                          {item.destination_port != null ? ` : ${item.destination_port}` : ''}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span
                            className={cn(
                              'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                              methodMeta.badgeClass,
                            )}
                          >
                            {methodMeta.label}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5">
                          {appMeta ? (
                            <span
                              className={cn(
                                'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                                appMeta.badgeClass,
                              )}
                              title={appMeta.description}
                            >
                              {appMeta.label}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">Standalone</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span
                            className={cn(
                              'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                              resMeta.badgeClass,
                            )}
                          >
                            {item.test_type === 'icmp' && item.result === 'failed'
                              ? 'No ICMP Response'
                              : resMeta.label}
                          </span>
                          {item.response_time_ms != null ? (
                            <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">
                              {item.response_time_ms}ms
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-2.5 text-[11px] text-muted-foreground">
                          <div className="text-foreground">{formatTestAge(item.tested_at)}</div>
                          <div className="font-mono text-[10px]">
                            {new Date(item.tested_at).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedRecord(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium hover:bg-muted"
                          >
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pageData && pageData.total > 0 ? (
            <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
              <span>
                Showing {(pageData.page - 1) * pageData.page_size + 1}–
                {Math.min(pageData.page * pageData.page_size, pageData.total)} of {pageData.total}{' '}
                records
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pageData.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Prev
                </button>
                <span className="px-2 tabular-nums">
                  Page {pageData.page} of {pageData.total_pages}
                </span>
                <button
                  type="button"
                  disabled={pageData.page >= pageData.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <NetworkTestModal
        open={modalState.open}
        context={modalState.context}
        onClose={() => setModalState({ open: false })}
      />

      <TestRecordDetailModal record={selectedRecord} onClose={() => setSelectedRecord(null)} />
    </div>
  );
}
