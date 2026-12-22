import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Loader2, Play, Radar, ShieldAlert, X } from 'lucide-react';
import { COMMON_TCP_PORT_PRESETS } from '@/modules/discovery/constants';
import {
  createDiscoverySession,
  startDiscoverySession,
  validateDiscoverySession,
} from '@/modules/discovery/services/discoveryApi';
import type {
  DiscoveryLimitsDto,
  DiscoveryMethod,
  DiscoveryScopeValidationDto,
  DiscoverySessionDto,
} from '@/modules/discovery/types';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

interface NewDiscoverySessionModalProps {
  open: boolean;
  limits?: DiscoveryLimitsDto;
  onClose: () => void;
  onSessionStarted: (session: DiscoverySessionDto) => void;
}

export function NewDiscoverySessionModal({
  open,
  limits,
  onClose,
  onSessionStarted,
}: NewDiscoverySessionModalProps) {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetScope, setTargetScope] = useState('127.0.0.1');
  const [useIcmp, setUseIcmp] = useState(true);
  const [useTcp, setUseTcp] = useState(true);
  const [selectedPorts, setSelectedPorts] = useState<number[]>([80, 443, 5432]);
  const [customPortInput, setCustomPortInput] = useState('');
  const [draftSession, setDraftSession] = useState<DiscoverySessionDto | null>(null);
  const [validation, setValidation] = useState<DiscoveryScopeValidationDto | null>(null);
  const [authConfirmed, setAuthConfirmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const validateAndCreateMutation = useMutation({
    mutationFn: async () => {
      const methods: DiscoveryMethod[] = [];
      if (useIcmp) methods.push('icmp');
      if (useTcp) methods.push('tcp');

      const created = await createDiscoverySession({
        name: name.trim(),
        description: description.trim() || null,
        target_scope: targetScope.trim(),
        discovery_methods: methods,
        selected_ports: useTcp ? selectedPorts : [],
      });
      const val = await validateDiscoverySession(created.id);
      return { created, val };
    },
    onSuccess: ({ created, val }) => {
      setDraftSession(created);
      setValidation(val);
      setErrorMsg(null);
      setStep(3);
      void queryClient.invalidateQueries({ queryKey: ['discovery'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to validate discovery scope.');
    },
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      if (!draftSession) throw new Error('No validated discovery session.');
      return startDiscoverySession(draftSession.id, authConfirmed);
    },
    onSuccess: (started) => {
      void queryClient.invalidateQueries({ queryKey: ['discovery'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      pushToast('success', `Discovery session "${started.name}" started.`);
      onSessionStarted(started);
      handleResetAndClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start discovery session.');
    },
  });

  if (!open) return null;

  const handleResetAndClose = () => {
    setStep(1);
    setName('');
    setDescription('');
    setTargetScope('127.0.0.1');
    setUseIcmp(true);
    setUseTcp(true);
    setSelectedPorts([80, 443, 5432]);
    setCustomPortInput('');
    setDraftSession(null);
    setValidation(null);
    setAuthConfirmed(false);
    setErrorMsg(null);
    onClose();
  };

  const togglePort = (port: number) => {
    setSelectedPorts((prev) =>
      prev.includes(port) ? prev.filter((p) => p !== port) : [...prev, port].sort((a, b) => a - b),
    );
  };

  const handleAddCustomPort = () => {
    const parsed = Number(customPortInput.trim());
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      setErrorMsg('Enter a valid TCP port between 1 and 65535.');
      return;
    }
    setErrorMsg(null);
    if (!selectedPorts.includes(parsed)) {
      setSelectedPorts((prev) => [...prev, parsed].sort((a, b) => a - b));
    }
    setCustomPortInput('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New discovery session"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Radar className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              New On-Demand Discovery Session
            </h2>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close new discovery modal"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-3 border-b border-border bg-muted/40 text-center text-[11px] font-medium">
          {[
            { num: 1, label: '1. Define Scope' },
            { num: 2, label: '2. Select Methods & Ports' },
            { num: 3, label: '3. Confirm Authorization' },
          ].map((s) => (
            <div
              key={s.num}
              className={cn(
                'border-b-2 px-3 py-2',
                step === s.num
                  ? 'border-primary text-primary'
                  : step > s.num
                    ? 'border-emerald-500 text-emerald-700'
                    : 'border-transparent text-muted-foreground',
              )}
            >
              {s.label}
            </div>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Execution Origin Banner */}
          <div className="rounded-lg border border-sky-200 bg-sky-50/80 p-3 text-sky-900">
            <p className="font-semibold">
              Execution Origin: {limits?.execution_origin ?? 'InfraFlow Host'}
            </p>
            <p className="mt-0.5 text-[11px] text-sky-800">
              Discovery runs strictly on demand from the InfraFlow host within your defined scope.
              Limits: max {limits?.max_targets_per_session ?? 64} targets, max{' '}
              {limits?.max_ports_per_target ?? 15} TCP ports per target.
            </p>
          </div>

          {step === 1 ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="disc-name" className="block font-medium text-foreground">
                  Session Name *
                </label>
                <input
                  id="disc-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. App Subnet Verification"
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label htmlFor="disc-desc" className="block font-medium text-foreground">
                  Description (Optional)
                </label>
                <input
                  id="disc-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Purpose of this discovery check"
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label htmlFor="disc-scope" className="block font-medium text-foreground">
                  Target IPs or Explicit CIDR Ranges *
                </label>
                <textarea
                  id="disc-scope"
                  rows={3}
                  value={targetScope}
                  onChange={(e) => setTargetScope(e.target.value)}
                  placeholder="e.g. 10.10.1.10, 10.10.1.20 or 192.168.1.0/28"
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Separate multiple IPs or CIDR ranges with commas or newlines. Public IP scanning
                  is {limits?.allow_public_ips ? 'enabled' : 'disabled by policy'}.
                </p>
              </div>
            </div>
          ) : step === 2 ? (
            <div className="space-y-4">
              <fieldset className="space-y-2">
                <legend className="font-semibold text-foreground">Discovery Methods</legend>
                <label className="flex items-start gap-2 rounded-md border border-border bg-background p-2.5">
                  <input
                    type="checkbox"
                    checked={useIcmp}
                    onChange={(e) => setUseIcmp(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-medium text-foreground">ICMP Host Availability</span>
                    <p className="text-[11px] text-muted-foreground">
                      Sends bounded ICMP Echo probe. No response does not automatically mean a host
                      is offline.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2 rounded-md border border-border bg-background p-2.5">
                  <input
                    type="checkbox"
                    checked={useTcp}
                    onChange={(e) => setUseTcp(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-medium text-foreground">TCP Port Discovery</span>
                    <p className="text-[11px] text-muted-foreground">
                      Attempts TCP handshake against explicitly selected ports only (no full range
                      scans).
                    </p>
                  </div>
                </label>
              </fieldset>

              {useTcp ? (
                <div className="space-y-2.5 rounded-lg border border-border bg-background p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">
                      Selected TCP Ports ({selectedPorts.length}/
                      {limits?.max_ports_per_target ?? 15})
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      Labels are suggestions only
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_TCP_PORT_PRESETS.map((preset) => {
                      const active = selectedPorts.includes(preset.port);
                      return (
                        <button
                          key={preset.port}
                          type="button"
                          onClick={() => togglePort(preset.port)}
                          className={cn(
                            'rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-card text-foreground hover:bg-muted',
                          )}
                        >
                          {preset.label} ({preset.port})
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      aria-label="Custom TCP port"
                      placeholder="Custom port (e.g. 8080)"
                      value={customPortInput}
                      onChange={(e) => setCustomPortInput(e.target.value)}
                      className="w-44 rounded-md border border-border bg-card px-2 py-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomPort}
                      className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium hover:bg-muted"
                    >
                      Add Port
                    </button>
                  </div>

                  {selectedPorts.length > 0 ? (
                    <p className="font-mono text-[11px] text-muted-foreground">
                      Active ports: {selectedPorts.join(', ')}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : validation ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-background p-3.5">
                <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Validated Discovery Summary
                </h3>
                <dl className="mt-2 grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Target Scope</dt>
                    <dd className="font-mono font-medium text-foreground">{targetScope}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Resolved Target Count</dt>
                    <dd className="font-semibold text-foreground">{validation.target_count} IP(s)</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Methods</dt>
                    <dd className="uppercase font-medium text-foreground">
                      {validation.discovery_methods.join(', ')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Selected TCP Ports</dt>
                    <dd className="font-mono text-foreground">
                      {validation.selected_ports.length > 0
                        ? validation.selected_ports.join(', ')
                        : 'None'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Estimated Max Operations</dt>
                    <dd className="font-mono font-semibold text-foreground">
                      {validation.estimated_max_operations} probes
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Execution Origin</dt>
                    <dd className="font-semibold text-foreground">{validation.execution_origin}</dd>
                  </div>
                </dl>
              </div>

              {validation.warnings.map((w, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{w}</span>
                </div>
              ))}

              <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3 text-amber-950">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div className="space-y-2">
                    <p className="text-[11px]">
                      <strong>Network Impact &amp; Authorization Notice:</strong> Only scan network
                      segments you are explicitly authorized to assess. Discovered hosts will NOT be
                      automatically imported into Inventory.
                    </p>
                    <label className="flex items-start gap-2 font-semibold text-xs">
                      <input
                        type="checkbox"
                        checked={authConfirmed}
                        onChange={(e) => setAuthConfirmed(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I confirm that I am authorized to perform discovery against the selected
                        network targets.
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {errorMsg}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              if (step === 1) handleResetAndClose();
              else setStep((prev) => (prev === 3 ? 2 : 1));
            }}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            {step === 1 ? 'Cancel' : 'Back'}
          </button>

          {step === 1 ? (
            <button
              type="button"
              onClick={() => {
                if (!name.trim() || !targetScope.trim()) {
                  setErrorMsg('Session name and target scope are required.');
                  return;
                }
                setErrorMsg(null);
                setStep(2);
              }}
              className="rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              Next: Methods &amp; Ports
            </button>
          ) : step === 2 ? (
            <button
              type="button"
              disabled={validateAndCreateMutation.isPending}
              onClick={() => {
                if (!useIcmp && !useTcp) {
                  setErrorMsg('Select at least one discovery method (ICMP or TCP).');
                  return;
                }
                setErrorMsg(null);
                validateAndCreateMutation.mutate();
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {validateAndCreateMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              Validate Scope &amp; Review
            </button>
          ) : (
            <button
              type="button"
              disabled={!authConfirmed || startMutation.isPending}
              onClick={() => startMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {startMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Start Discovery
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
