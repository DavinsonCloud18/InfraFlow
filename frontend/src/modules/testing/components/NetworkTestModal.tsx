import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Loader2,
  Play,
  Square,
  X,
} from 'lucide-react';
import { getConnection, listConnections } from '@/modules/connections/services/connectionsApi';
import { getComponent, listComponents } from '@/modules/inventory/services/componentsApi';
import {
  APPLICABILITY_META,
  EXECUTION_METHOD_META,
  TEST_RESULT_META,
  formatDateTimeLocalValue,
} from '@/modules/testing/constants';
import { localTestFormSchema, pamTestFormSchema } from '@/modules/testing/schemas/networkTest';
import {
  cancelLocalNetworkTest,
  executeLocalNetworkTest,
  getNetworkTestingOverview,
  recordPamNetworkTest,
} from '@/modules/testing/services/networkTestsApi';
import type { NetworkTestDto, NetworkTestType, PamResultStatus } from '@/modules/testing/types';
import { createEntityId } from '@/modules/topology/utils/id';
import { cn } from '@/utils/cn';

export interface NetworkTestModalContext {
  initialTab?: 'local' | 'pam';
  initialTestType?: NetworkTestType;
  connectionId?: string | null;
  connectionPortId?: string | null;
  targetComponentId?: string | null;
  defaultDestinationIp?: string | null;
}

interface NetworkTestModalProps {
  open: boolean;
  context?: NetworkTestModalContext;
  onClose: () => void;
  onCompleted?: (record: NetworkTestDto) => void;
}

export function NetworkTestModal({
  open,
  context,
  onClose,
  onCompleted,
}: NetworkTestModalProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'local' | 'pam'>(context?.initialTab ?? 'local');
  const [testType, setTestType] = useState<NetworkTestType>(context?.initialTestType ?? 'tcp');
  const [selectedConnectionId, setSelectedConnectionId] = useState<string>(
    context?.connectionId ?? '',
  );
  const [selectedPortId, setSelectedPortId] = useState<string>(context?.connectionPortId ?? '');
  const [selectedTargetComponentId, setSelectedTargetComponentId] = useState<string>(
    context?.targetComponentId ?? '',
  );
  const [destinationIp, setDestinationIp] = useState<string>(context?.defaultDestinationIp ?? '');
  const [manualPort, setManualPort] = useState<string>('');
  const [timeoutSeconds, setTimeoutSeconds] = useState<string>('');
  const [icmpAttempts, setIcmpAttempts] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // PAM-specific state
  const [pamExecutionComponentId, setPamExecutionComponentId] = useState<string>('');
  const [pamExecutionOrigin, setPamExecutionOrigin] = useState<string>('');
  const [pamResult, setPamResult] = useState<PamResultStatus>('success');
  const [pamTestedAt, setPamTestedAt] = useState<string>(() => formatDateTimeLocalValue());
  const [pamResponseTimeMs, setPamResponseTimeMs] = useState<string>('');

  const [formError, setFormError] = useState<string | null>(null);
  const [completedRecord, setCompletedRecord] = useState<NetworkTestDto | null>(null);
  const activeClientTestIdRef = useRef<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['network-tests', 'overview'],
    queryFn: getNetworkTestingOverview,
    enabled: open,
  });

  const connectionsQuery = useQuery({
    queryKey: ['connections', 'all-for-testing'],
    queryFn: () => listConnections({ status: 'active', page: 1, page_size: 100 }),
    enabled: open,
  });

  const componentsQuery = useQuery({
    queryKey: ['components', 'all-for-testing'],
    queryFn: () => listComponents({ status: 'active', page: 1, page_size: 100 }),
    enabled: open,
  });

  const connectionDetailQuery = useQuery({
    queryKey: ['connections', 'detail', selectedConnectionId],
    queryFn: () => getConnection(selectedConnectionId),
    enabled: open && Boolean(selectedConnectionId),
  });

  const targetComponentDetailQuery = useQuery({
    queryKey: ['components', 'detail', selectedTargetComponentId],
    queryFn: () => getComponent(selectedTargetComponentId),
    enabled: open && Boolean(selectedTargetComponentId) && !selectedConnectionId,
  });

  // Reset form cleanly whenever the modal opens with new context
  useEffect(() => {
    if (!open) return;
    setActiveTab(context?.initialTab ?? 'local');
    setTestType(context?.initialTestType ?? (context?.connectionId ? 'tcp' : 'icmp'));
    setSelectedConnectionId(context?.connectionId ?? '');
    setSelectedPortId(context?.connectionPortId ?? '');
    setSelectedTargetComponentId(context?.targetComponentId ?? '');
    setDestinationIp(context?.defaultDestinationIp ?? '');
    setManualPort('');
    setTimeoutSeconds('');
    setIcmpAttempts('');
    setNotes('');
    setPamExecutionComponentId('');
    setPamExecutionOrigin('');
    setPamResult('success');
    setPamTestedAt(formatDateTimeLocalValue());
    setPamResponseTimeMs('');
    setFormError(null);
    setCompletedRecord(null);
  }, [
    open,
    context?.initialTab,
    context?.initialTestType,
    context?.connectionId,
    context?.connectionPortId,
    context?.targetComponentId,
    context?.defaultDestinationIp,
  ]);

  const activeConnection = connectionDetailQuery.data ?? null;
  const tcpPorts = useMemo(
    () => (activeConnection?.ports ?? []).filter((p) => p.protocol === 'tcp' && p.port != null),
    [activeConnection],
  );

  // Auto-select destination IP, TCP port, and default PAM origin when Connection detail loads
  useEffect(() => {
    if (!open || !activeConnection) return;
    const destIps = activeConnection.destination_component.ip_addresses;
    const primaryDestIp =
      activeConnection.destination_component.primary_ip ?? destIps[0]?.address ?? '';
    if (!destinationIp && primaryDestIp) {
      setDestinationIp(primaryDestIp);
    }

    if (testType === 'tcp' && tcpPorts.length > 0) {
      const currentValid = tcpPorts.some((p) => p.id === selectedPortId);
      if (!currentValid) {
        setSelectedPortId(tcpPorts[0].id);
      }
    }

    if (!pamExecutionOrigin) {
      setPamExecutionComponentId(activeConnection.source_component.id);
      setPamExecutionOrigin(activeConnection.source_component.name);
    }
  }, [
    open,
    activeConnection,
    destinationIp,
    testType,
    tcpPorts,
    selectedPortId,
    pamExecutionOrigin,
  ]);

  // Auto-select destination IP when standalone Component detail loads
  useEffect(() => {
    if (!open || selectedConnectionId || !targetComponentDetailQuery.data) return;
    const comp = targetComponentDetailQuery.data;
    const defaultIp = comp.ip_addresses.find((ip) => ip.is_primary)?.address ?? comp.ip_addresses[0]?.address ?? '';
    if (!destinationIp && defaultIp) {
      setDestinationIp(defaultIp);
    }
  }, [open, selectedConnectionId, targetComponentDetailQuery.data, destinationIp]);

  const invalidateTestingQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['network-tests'] });
    void queryClient.invalidateQueries({ queryKey: ['connections'] });
    void queryClient.invalidateQueries({ queryKey: ['components'] });
  };

  const localTestMutation = useMutation({
    mutationFn: async () => {
      const clientTestId = createEntityId('nt');
      activeClientTestIdRef.current = clientTestId;
      const selectedPortObj = tcpPorts.find((p) => p.id === selectedPortId) ?? null;

      return executeLocalNetworkTest({
        test_type: testType,
        destination_ip: destinationIp.trim(),
        destination_port:
          testType === 'tcp'
            ? selectedPortObj?.port ?? (manualPort.trim() ? Number(manualPort.trim()) : null)
            : null,
        connection_id: selectedConnectionId || null,
        connection_port_id:
          selectedConnectionId && testType === 'tcp' ? selectedPortId || null : null,
        target_component_id: selectedConnectionId
          ? activeConnection?.destination_component.id ?? null
          : selectedTargetComponentId || null,
        timeout_seconds: timeoutSeconds.trim() ? Number(timeoutSeconds.trim()) : null,
        attempts: testType === 'icmp' && icmpAttempts.trim() ? Number(icmpAttempts.trim()) : null,
        notes: notes.trim() || null,
        client_test_id: clientTestId,
      });
    },
    onSuccess: (record) => {
      activeClientTestIdRef.current = null;
      setCompletedRecord(record);
      setFormError(null);
      invalidateTestingQueries();
      onCompleted?.(record);
    },
    onError: (err) => {
      activeClientTestIdRef.current = null;
      setFormError(err instanceof Error ? err.message : 'Failed to execute local network test.');
    },
  });

  const pamTestMutation = useMutation({
    mutationFn: async () => {
      const selectedPortObj = tcpPorts.find((p) => p.id === selectedPortId) ?? null;
      const isoTestedAt = new Date(pamTestedAt).toISOString();

      return recordPamNetworkTest({
        test_type: testType,
        execution_method: 'pam',
        execution_origin: pamExecutionOrigin.trim(),
        execution_component_id: pamExecutionComponentId || null,
        target_component_id: selectedConnectionId
          ? activeConnection?.destination_component.id ?? null
          : selectedTargetComponentId || null,
        connection_id: selectedConnectionId || null,
        connection_port_id:
          selectedConnectionId && testType === 'tcp' ? selectedPortId || null : null,
        destination_ip: destinationIp.trim(),
        destination_port:
          testType === 'tcp'
            ? selectedPortObj?.port ?? (manualPort.trim() ? Number(manualPort.trim()) : null)
            : null,
        result: pamResult,
        response_time_ms: pamResponseTimeMs.trim() ? Number(pamResponseTimeMs.trim()) : null,
        tested_at: isoTestedAt,
        notes: notes.trim() || null,
      });
    },
    onSuccess: (record) => {
      setCompletedRecord(record);
      setFormError(null);
      invalidateTestingQueries();
      onCompleted?.(record);
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Failed to record PAM test result.');
    },
  });

  if (!open) return null;

  const localOrigin = overviewQuery.data?.defaults.local_origin ?? 'InfraFlow Host';
  const defaultTimeout =
    testType === 'icmp'
      ? overviewQuery.data?.defaults.icmp_timeout_seconds ?? 1
      : overviewQuery.data?.defaults.tcp_timeout_seconds ?? 3;
  const defaultAttempts = overviewQuery.data?.defaults.icmp_attempts ?? 4;

  const availableDestinationIps = activeConnection
    ? activeConnection.destination_component.ip_addresses
    : targetComponentDetailQuery.data?.ip_addresses ?? [];

  const selectedPortObj = tcpPorts.find((p) => p.id === selectedPortId) ?? null;

  const pamOriginMatchesSource =
    activeConnection != null &&
    (pamExecutionComponentId === activeConnection.source_component.id ||
      (!pamExecutionComponentId &&
        pamExecutionOrigin.trim().toLowerCase() ===
          activeConnection.source_component.name.trim().toLowerCase()));

  const handleLocalSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setCompletedRecord(null);

    const parsed = localTestFormSchema.safeParse({
      test_type: testType,
      destination_ip: destinationIp,
      destination_port: manualPort,
      connection_id: selectedConnectionId || undefined,
      connection_port_id:
        selectedConnectionId && testType === 'tcp' ? selectedPortId || undefined : undefined,
      target_component_id: selectedTargetComponentId || undefined,
      timeout_seconds: timeoutSeconds || undefined,
      attempts: icmpAttempts || undefined,
      notes: notes || undefined,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check the test parameters.');
      return;
    }

    localTestMutation.mutate();
  };

  const handlePamSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setCompletedRecord(null);

    const parsed = pamTestFormSchema.safeParse({
      test_type: testType,
      connection_id: selectedConnectionId || undefined,
      connection_port_id:
        selectedConnectionId && testType === 'tcp' ? selectedPortId || undefined : undefined,
      execution_component_id: pamExecutionComponentId || undefined,
      execution_origin: pamExecutionOrigin,
      destination_ip: destinationIp,
      destination_port: manualPort,
      result: pamResult,
      tested_at: pamTestedAt,
      response_time_ms: pamResponseTimeMs || undefined,
      notes: notes || undefined,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check the PAM record fields.');
      return;
    }

    pamTestMutation.mutate();
  };

  const handleCancelLocal = () => {
    const id = activeClientTestIdRef.current;
    if (id) {
      void cancelLocalNetworkTest(id);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Network connectivity testing"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              Network Connectivity Verification
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close network test modal"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex border-b border-border bg-muted/40 px-5 pt-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('local');
              setFormError(null);
              setCompletedRecord(null);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors',
              activeTab === 'local'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Run Local Test
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('pam');
              setFormError(null);
              setCompletedRecord(null);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors',
              activeTab === 'pam'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Record PAM Test
          </button>
        </div>

        <form
          onSubmit={activeTab === 'local' ? handleLocalSubmit : handlePamSubmit}
          className="flex-1 space-y-4 overflow-y-auto p-5 text-xs"
        >
          {/* Explicit Execution Origin & Applicability Context */}
          {activeTab === 'local' ? (
            <div
              data-testid="local-execution-context"
              className="rounded-lg border border-sky-200 bg-sky-50/80 p-3 text-sky-900"
            >
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Execution Method: Local • Execution Origin: {localOrigin}
                  </p>
                  <p className="text-[11px] text-sky-800">
                    Tests execute on demand from the machine hosting InfraFlow (
                    <span className="font-mono">{localOrigin}</span>).
                  </p>
                  {activeConnection ? (
                    <p className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                      <strong>Indirect Observation Notice:</strong> Running locally from{' '}
                      <strong>{localOrigin}</strong> does not prove that{' '}
                      <strong>{activeConnection.source_component.name}</strong> can reach{' '}
                      <strong>{activeConnection.destination_component.name}</strong>. This result
                      will be recorded as <strong>Indirect</strong> and will not mark the Connection
                      as Verified.
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div
              data-testid="pam-execution-context"
              className="rounded-lg border border-violet-200 bg-violet-50/80 p-3 text-violet-900"
            >
              <div className="flex items-start gap-2">
                <ClipboardCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-violet-700"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-semibold">Manual PAM Test Recording (External Execution)</p>
                  <p className="text-[11px] text-violet-800">
                    Record the actual outcome of a test you executed manually through PAM. InfraFlow
                    does not connect to PAM or execute remote commands.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Target Scope: Connection or Standalone Component */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="nt-connection" className="block font-medium text-foreground">
                Documented Connection {activeTab === 'pam' ? '(Recommended)' : '(Optional)'}
              </label>
              <select
                id="nt-connection"
                value={selectedConnectionId}
                onChange={(e) => {
                  const nextConnId = e.target.value;
                  setSelectedConnectionId(nextConnId);
                  setSelectedPortId('');
                  setDestinationIp('');
                  setPamExecutionComponentId('');
                  setPamExecutionOrigin('');
                  if (nextConnId) {
                    setSelectedTargetComponentId('');
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
              >
                <option value="">Standalone Target (No Connection)</option>
                {(connectionsQuery.data?.items ?? []).map((conn) => (
                  <option key={conn.id} value={conn.id}>
                    {conn.source_component_name} → {conn.destination_component_name}
                    {conn.name ? ` (${conn.name})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {!selectedConnectionId ? (
              <div>
                <label htmlFor="nt-component" className="block font-medium text-foreground">
                  Target Component (Optional)
                </label>
                <select
                  id="nt-component"
                  value={selectedTargetComponentId}
                  onChange={(e) => {
                    setSelectedTargetComponentId(e.target.value);
                    setDestinationIp('');
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="">Direct IP Only</option>
                  {(componentsQuery.data?.items ?? []).map((comp) => (
                    <option key={comp.id} value={comp.id}>
                      {comp.name} {comp.primary_ip ? `(${comp.primary_ip})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="nt-test-type" className="block font-medium text-foreground">
                  Test Type
                </label>
                <select
                  id="nt-test-type"
                  value={testType}
                  onChange={(e) => {
                    const next = e.target.value as NetworkTestType;
                    setTestType(next);
                    if (next === 'icmp') {
                      setSelectedPortId('');
                      setManualPort('');
                    } else if (tcpPorts.length > 0) {
                      setSelectedPortId(tcpPorts[0].id);
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="tcp">TCP Port Connectivity</option>
                  <option value="icmp">ICMP Ping</option>
                </select>
              </div>
            )}
          </div>

          {!selectedConnectionId ? (
            <div>
              <label htmlFor="nt-test-type-standalone" className="block font-medium text-foreground">
                Test Type
              </label>
              <select
                id="nt-test-type-standalone"
                value={testType}
                onChange={(e) => {
                  const next = e.target.value as NetworkTestType;
                  setTestType(next);
                  if (next === 'icmp') setManualPort('');
                }}
                className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs sm:w-1/2"
              >
                <option value="icmp">ICMP Ping (Server Availability)</option>
                <option value="tcp">TCP Port Connectivity</option>
              </select>
            </div>
          ) : null}

          {/* Destination IP & TCP Port */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="nt-dest-ip" className="block font-medium text-foreground">
                Destination IP Address *
              </label>
              {availableDestinationIps.length > 0 ? (
                <div className="mt-1 space-y-1.5">
                  <select
                    aria-label="Choose documented IP"
                    value={
                      availableDestinationIps.some((ip) => ip.address === destinationIp)
                        ? destinationIp
                        : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        setDestinationIp(e.target.value);
                      }
                    }}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-mono"
                  >
                    {availableDestinationIps.map((ip) => (
                      <option key={ip.id} value={ip.address}>
                        {ip.address}
                        {ip.is_primary ? ' (Primary)' : ''}
                        {ip.label ? ` — ${ip.label}` : ''}
                      </option>
                    ))}
                    <option value="__custom__">Enter custom IP...</option>
                  </select>
                  <input
                    id="nt-dest-ip"
                    type="text"
                    value={destinationIp}
                    onChange={(e) => setDestinationIp(e.target.value)}
                    placeholder="e.g. 10.10.10.20"
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              ) : (
                <input
                  id="nt-dest-ip"
                  type="text"
                  value={destinationIp}
                  onChange={(e) => setDestinationIp(e.target.value)}
                  placeholder="e.g. 10.10.10.20"
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                />
              )}
            </div>

            {testType === 'tcp' ? (
              selectedConnectionId ? (
                <div>
                  <label htmlFor="nt-conn-port" className="block font-medium text-foreground">
                    Documented TCP Port *
                  </label>
                  {tcpPorts.length > 0 ? (
                    <select
                      id="nt-conn-port"
                      value={selectedPortId}
                      onChange={(e) => setSelectedPortId(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                    >
                      {tcpPorts.map((p) => (
                        <option key={p.id} value={p.id}>
                          TCP : {p.port}
                          {p.description ? ` — ${p.description}` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="mt-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                      This Connection has no documented TCP ports. Switch to ICMP or add a TCP port
                      to the Connection first.
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <label htmlFor="nt-port" className="block font-medium text-foreground">
                    TCP Port *
                  </label>
                  <input
                    id="nt-port"
                    type="number"
                    min={1}
                    max={65535}
                    value={manualPort}
                    onChange={(e) => setManualPort(e.target.value)}
                    placeholder="e.g. 5432"
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              )
            ) : (
              <div className="rounded-md border border-border bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
                ICMP Ping checks whether the destination IP responds to ICMP Echo Requests. No port
                is required.
              </div>
            )}
          </div>

          {/* Local-only configuration OR PAM-only fields */}
          {activeTab === 'local' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="nt-timeout" className="block font-medium text-foreground">
                  Timeout (seconds)
                </label>
                <input
                  id="nt-timeout"
                  type="number"
                  step="0.5"
                  min={0.2}
                  max={15}
                  value={timeoutSeconds}
                  onChange={(e) => setTimeoutSeconds(e.target.value)}
                  placeholder={`Default: ${defaultTimeout}s`}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>
              {testType === 'icmp' ? (
                <div>
                  <label htmlFor="nt-attempts" className="block font-medium text-foreground">
                    ICMP Attempts
                  </label>
                  <input
                    id="nt-attempts"
                    type="number"
                    min={1}
                    max={10}
                    value={icmpAttempts}
                    onChange={(e) => setIcmpAttempts(e.target.value)}
                    placeholder={`Default: ${defaultAttempts}`}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
              ) : (
                <div className="flex items-end">
                  <p className="text-[11px] text-muted-foreground">
                    Target summary:{' '}
                    <span className="font-mono font-medium text-foreground">
                      {destinationIp || '—'}:{selectedPortObj?.port ?? (manualPort || '—')}
                    </span>
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-border bg-background p-3.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                PAM Execution Origin &amp; Observed Result
              </h3>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="pam-exec-comp" className="block font-medium text-foreground">
                    Execution Component (Optional)
                  </label>
                  <select
                    id="pam-exec-comp"
                    value={pamExecutionComponentId}
                    onChange={(e) => {
                      const compId = e.target.value;
                      setPamExecutionComponentId(compId);
                      const found = (componentsQuery.data?.items ?? []).find(
                        (c) => c.id === compId,
                      );
                      if (found) {
                        setPamExecutionOrigin(found.name);
                      }
                    }}
                    className="mt-1 w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Custom / Other Execution Host</option>
                    {(componentsQuery.data?.items ?? []).map((comp) => (
                      <option key={comp.id} value={comp.id}>
                        {comp.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pam-origin" className="block font-medium text-foreground">
                    Execution Origin *
                  </label>
                  <input
                    id="pam-origin"
                    type="text"
                    value={pamExecutionOrigin}
                    onChange={(e) => {
                      setPamExecutionOrigin(e.target.value);
                      if (pamExecutionComponentId) {
                        const found = (componentsQuery.data?.items ?? []).find(
                          (c) => c.id === pamExecutionComponentId,
                        );
                        if (found && found.name !== e.target.value) {
                          setPamExecutionComponentId('');
                        }
                      }
                    }}
                    placeholder="e.g. APP-SERVER-01"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              {activeConnection && pamExecutionOrigin.trim() && !pamOriginMatchesSource ? (
                <div
                  data-testid="pam-origin-mismatch-warning"
                  className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Origin Mismatch Warning:</strong> Selected execution origin (
                    <strong>{pamExecutionOrigin}</strong>) does not match the documented source (
                    <strong>{activeConnection.source_component.name}</strong>). This record will not
                    be treated as Direct proof of the documented direction.
                  </span>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="pam-result" className="block font-medium text-foreground">
                    Observed Result *
                  </label>
                  <select
                    id="pam-result"
                    value={pamResult}
                    onChange={(e) => setPamResult(e.target.value as PamResultStatus)}
                    className="mt-1 w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                  >
                    <option value="success">Success</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="pam-tested-at" className="block font-medium text-foreground">
                    Actual Tested At *
                  </label>
                  <input
                    id="pam-tested-at"
                    type="datetime-local"
                    value={pamTestedAt}
                    onChange={(e) => setPamTestedAt(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="pam-latency" className="block font-medium text-foreground">
                    Response Time (ms)
                  </label>
                  <input
                    id="pam-latency"
                    type="number"
                    step="0.1"
                    min={0}
                    value={pamResponseTimeMs}
                    onChange={(e) => setPamResponseTimeMs(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Optional Notes */}
          <div>
            <label htmlFor="nt-notes" className="block font-medium text-foreground">
              Notes (Optional)
            </label>
            <textarea
              id="nt-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                activeTab === 'pam'
                  ? 'e.g. Executed telnet / nc from APP-SERVER-01 via PAM session.'
                  : 'Optional context for this test run.'
              }
              className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            />
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {formError}
            </div>
          ) : null}

          {/* Post-test Result Card */}
          {completedRecord ? (
            <div
              data-testid="completed-test-result"
              className="space-y-2 rounded-lg border border-border bg-background p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span className="font-semibold text-foreground">Test Recorded</span>
                  <span
                    className={cn(
                      'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                      TEST_RESULT_META[completedRecord.result].badgeClass,
                    )}
                  >
                    {TEST_RESULT_META[completedRecord.result].label}
                  </span>
                  <span
                    className={cn(
                      'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                      EXECUTION_METHOD_META[completedRecord.execution_method].badgeClass,
                    )}
                  >
                    {EXECUTION_METHOD_META[completedRecord.execution_method].label}
                  </span>
                  {completedRecord.applicability ? (
                    <span
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                        APPLICABILITY_META[completedRecord.applicability].badgeClass,
                      )}
                    >
                      {APPLICABILITY_META[completedRecord.applicability].label}
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {new Date(completedRecord.tested_at).toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
                <div>
                  <span className="text-muted-foreground">Destination: </span>
                  <span className="font-mono font-semibold text-foreground">
                    {completedRecord.destination_ip}
                    {completedRecord.destination_port != null
                      ? `:${completedRecord.destination_port}`
                      : ''}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Origin: </span>
                  <span className="font-semibold text-foreground">
                    {completedRecord.execution_origin}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Response: </span>
                  <span className="font-mono text-foreground">
                    {completedRecord.response_time_ms != null
                      ? `${completedRecord.response_time_ms} ms`
                      : '—'}
                  </span>
                </div>
              </div>

              {completedRecord.error_message ? (
                <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  {completedRecord.error_message}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              Close
            </button>

            {activeTab === 'local' && localTestMutation.isPending ? (
              <button
                type="button"
                onClick={handleCancelLocal}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel Test
              </button>
            ) : null}

            {activeTab === 'local' ? (
              <button
                type="submit"
                disabled={localTestMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {localTestMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Testing...
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Run Local {testType.toUpperCase()} Test
                  </>
                )}
              </button>
            ) : (
              <button
                type="submit"
                disabled={pamTestMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {pamTestMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Saving...
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Save PAM Record
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
