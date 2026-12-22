import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { COMPONENT_TYPE_LIST, ENVIRONMENT_OPTIONS } from '@/modules/inventory/constants';
import {
  smartAddComponents,
  type SmartAddComponentsPayload,
} from '@/modules/inventory/services/componentsApi';
import type { ComponentType, EnvironmentType } from '@/modules/inventory/types';
import { listZones } from '@/modules/zones/services/zonesApi';
import { useToastStore } from '@/stores/useToastStore';

interface SmartAddComponentsModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (count: number) => void;
}

interface PreviewRow {
  key: string;
  name: string;
  hostname: string;
  ipAddress: string;
}

function incrementIpv4(startIp: string, count: number): string[] | null {
  const parts = startIp.trim().split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;

  let base =
    ((nums[0] << 24) >>> 0) + ((nums[1] << 16) >>> 0) + ((nums[2] << 8) >>> 0) + (nums[3] >>> 0);
  const results: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const cur = base + i;
    if (cur > 0xffffffff) return null;
    results.push(
      `${(cur >>> 24) & 255}.${(cur >>> 16) & 255}.${(cur >>> 8) & 255}.${cur & 255}`,
    );
  }
  return results;
}

function formatName(prefix: string, index: number, padWidth: number): string {
  const numStr = String(index).padStart(padWidth, '0');
  return `${prefix}${numStr}`;
}

function makeHostname(name: string, suffix: string): string {
  const cleanSuffix = suffix.trim();
  if (!cleanSuffix) return '';
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return '';
  return cleanSuffix.startsWith('.') ? `${slug}${cleanSuffix}` : `${slug}.${cleanSuffix}`;
}

export function SmartAddComponentsModal({
  open,
  onClose,
  onCreated,
}: SmartAddComponentsModalProps) {
  const pushToast = useToastStore((s) => s.pushToast);

  // Shared template specs
  const [namePrefix, setNamePrefix] = useState('APP-PREPROD-');
  const [startIndex, setStartIndex] = useState(1);
  const [padWidth, setPadWidth] = useState(2);
  const [hostnameSuffix, setHostnameSuffix] = useState('');
  const [componentType, setComponentType] = useState<ComponentType>('application_server');
  const [environment, setEnvironment] = useState<EnvironmentType>('preproduction');
  const [zoneId, setZoneId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [operatingSystem, setOperatingSystem] = useState('');
  const [cpuCores, setCpuCores] = useState('');
  const [memoryGb, setMemoryGb] = useState('');
  const [storageGb, setStorageGb] = useState('');
  const [owner, setOwner] = useState('');
  const [description, setDescription] = useState('');

  // IP generation controls
  const [ipMode, setIpMode] = useState<'list' | 'sequence'>('list');
  const [ipListText, setIpListText] = useState('10.20.1.11\n10.20.1.12\n10.20.1.13');
  const [sequenceStartIp, setSequenceStartIp] = useState('10.20.1.11');
  const [sequenceCount, setSequenceCount] = useState(3);

  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const zonesQuery = useQuery({
    queryKey: ['zones', 'smart-add-picker'],
    queryFn: () => listZones({ status: 'active', page: 1, page_size: 100 }),
    enabled: open,
  });

  const matchingZones = (zonesQuery.data?.items ?? []).filter(
    (z) => z.environment === environment,
  );

  const createMutation = useMutation({
    mutationFn: (payload: SmartAddComponentsPayload) => smartAddComponents(payload),
    onSuccess: (res) => {
      pushToast('success', `Created ${res.created_count} component(s) via Smart Add.`);
      onCreated(res.created_count);
      handleResetAndClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create components.');
    },
  });

  if (!open) return null;

  const handleResetAndClose = () => {
    setRows([]);
    setErrorMsg(null);
    onClose();
  };

  const handleGenerateRows = () => {
    setErrorMsg(null);
    const prefix = namePrefix.trim() || 'SRV-';
    let ips: string[] = [];

    if (ipMode === 'list') {
      ips = ipListText
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (ips.length === 0) {
        setErrorMsg('Enter at least one IP address (separated by newline, comma, or space).');
        return;
      }
      if (ips.length > 100) {
        setErrorMsg('Maximum 100 servers can be created per Smart Add batch.');
        return;
      }
    } else {
      const count = Math.max(1, Math.min(100, Number(sequenceCount) || 1));
      const generated = incrementIpv4(sequenceStartIp, count);
      if (!generated) {
        setErrorMsg('Enter a valid starting IPv4 address (e.g. 10.20.1.11).');
        return;
      }
      ips = generated;
    }

    const nextRows: PreviewRow[] = ips.map((ip, idx) => {
      const n = formatName(prefix, startIndex + idx, padWidth);
      return {
        key: `row_${idx}_${Date.now()}`,
        name: n,
        hostname: makeHostname(n, hostnameSuffix),
        ipAddress: ip,
      };
    });
    setRows(nextRows);
  };

  const handleAddEmptyRow = () => {
    const idx = startIndex + rows.length;
    const n = formatName(namePrefix.trim() || 'SRV-', idx, padWidth);
    setRows((prev) => [
      ...prev,
      {
        key: `row_${Date.now()}_${prev.length}`,
        name: n,
        hostname: makeHostname(n, hostnameSuffix),
        ipAddress: '',
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (rows.length === 0) {
      setErrorMsg('Generate or add at least one server row first.');
      return;
    }
    if (rows.some((r) => !r.name.trim())) {
      setErrorMsg('Every server row must have a component name.');
      return;
    }

    const parsedCpu = cpuCores.trim() ? Number(cpuCores) : null;
    const parsedMem = memoryGb.trim() ? Number(memoryGb) : null;
    const parsedStorage = storageGb.trim() ? Number(storageGb) : null;

    createMutation.mutate({
      component_type: componentType,
      environment,
      zone_id: zoneId || null,
      purpose: purpose.trim() || null,
      description: description.trim() || null,
      operating_system: operatingSystem.trim() || null,
      cpu_cores: parsedCpu && Number.isFinite(parsedCpu) ? parsedCpu : null,
      memory_gb: parsedMem && Number.isFinite(parsedMem) ? parsedMem : null,
      storage_gb: parsedStorage && Number.isFinite(parsedStorage) ? parsedStorage : null,
      owner: owner.trim() || null,
      items: rows.map((r) => ({
        name: r.name.trim(),
        hostname: r.hostname.trim() || null,
        ip_address: r.ipAddress.trim() || null,
      })),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Smart Add similar components"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Smart Add — Multiple Similar Servers
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Define shared specifications once, then generate multiple servers with distinct IPs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close Smart Add modal"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
            {/* Section 1: Shared Specs & Purpose */}
            <fieldset className="space-y-3 rounded-lg border border-border bg-background p-3.5">
              <legend className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                1. Shared Specifications &amp; Purpose
              </legend>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="smart-type" className="block font-medium text-foreground">
                    Component Type
                  </label>
                  <select
                    id="smart-type"
                    value={componentType}
                    onChange={(e) => setComponentType(e.target.value as ComponentType)}
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  >
                    {COMPONENT_TYPE_LIST.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="smart-env" className="block font-medium text-foreground">
                    Environment
                  </label>
                  <select
                    id="smart-env"
                    value={environment}
                    onChange={(e) => {
                      setEnvironment(e.target.value as EnvironmentType);
                      setZoneId('');
                    }}
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  >
                    {ENVIRONMENT_OPTIONS.map((env) => (
                      <option key={env.value} value={env.value}>
                        {env.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="smart-zone" className="block font-medium text-foreground">
                    Zone (Optional)
                  </label>
                  <select
                    id="smart-zone"
                    value={zoneId}
                    onChange={(e) => setZoneId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {matchingZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="smart-os" className="block font-medium text-foreground">
                    Operating System
                  </label>
                  <input
                    id="smart-os"
                    type="text"
                    value={operatingSystem}
                    onChange={(e) => setOperatingSystem(e.target.value)}
                    placeholder="e.g. RHEL 9.4"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="smart-owner" className="block font-medium text-foreground">
                    Owner / Team
                  </label>
                  <input
                    id="smart-owner"
                    type="text"
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    placeholder="e.g. Platform Ops"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="smart-purpose" className="block font-medium text-foreground">
                    Purpose
                  </label>
                  <input
                    id="smart-purpose"
                    type="text"
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    placeholder="e.g. API Worker Pool"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="smart-cpu" className="block font-medium text-foreground">
                    CPU Cores
                  </label>
                  <input
                    id="smart-cpu"
                    type="number"
                    min={1}
                    value={cpuCores}
                    onChange={(e) => setCpuCores(e.target.value)}
                    placeholder="e.g. 8"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="smart-mem" className="block font-medium text-foreground">
                    Memory (GB)
                  </label>
                  <input
                    id="smart-mem"
                    type="number"
                    min={0.5}
                    step="0.5"
                    value={memoryGb}
                    onChange={(e) => setMemoryGb(e.target.value)}
                    placeholder="e.g. 32"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="smart-storage" className="block font-medium text-foreground">
                    Storage (GB)
                  </label>
                  <input
                    id="smart-storage"
                    type="number"
                    min={1}
                    value={storageGb}
                    onChange={(e) => setStorageGb(e.target.value)}
                    placeholder="e.g. 500"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="smart-desc" className="block font-medium text-foreground">
                  Description (Optional)
                </label>
                <input
                  id="smart-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Shared notes applied to every generated server"
                  className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                />
              </div>
            </fieldset>

            {/* Section 2: Naming Pattern & IP Generator */}
            <fieldset className="space-y-3 rounded-lg border border-border bg-background p-3.5">
              <legend className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                2. Naming Pattern &amp; IP Addresses
              </legend>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="smart-prefix" className="block font-medium text-foreground">
                    Name Prefix
                  </label>
                  <input
                    id="smart-prefix"
                    type="text"
                    value={namePrefix}
                    onChange={(e) => setNamePrefix(e.target.value)}
                    placeholder="e.g. APP-PREPROD-"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 font-mono text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="smart-start-idx" className="block font-medium text-foreground">
                    Start #
                  </label>
                  <input
                    id="smart-start-idx"
                    type="number"
                    min={0}
                    value={startIndex}
                    onChange={(e) => setStartIndex(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="smart-pad" className="block font-medium text-foreground">
                    Zero-Pad Digits
                  </label>
                  <select
                    id="smart-pad"
                    value={padWidth}
                    onChange={(e) => setPadWidth(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                  >
                    <option value={1}>None (1, 2)</option>
                    <option value={2}>2 digits (01, 02)</option>
                    <option value={3}>3 digits (001, 002)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="smart-host-suffix" className="block font-medium text-foreground">
                    Hostname Suffix (Optional)
                  </label>
                  <input
                    id="smart-host-suffix"
                    type="text"
                    value={hostnameSuffix}
                    onChange={(e) => setHostnameSuffix(e.target.value)}
                    placeholder="e.g. .corp.local"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 font-mono text-xs"
                  />
                </div>

                <div className="flex items-end gap-2 sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => setIpMode('list')}
                    className={`flex-1 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      ipMode === 'list'
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    Paste IP List
                  </button>
                  <button
                    type="button"
                    onClick={() => setIpMode('sequence')}
                    className={`flex-1 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      ipMode === 'sequence'
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    IPv4 Sequence
                  </button>
                </div>
              </div>

              {ipMode === 'list' ? (
                <div>
                  <label htmlFor="smart-ip-list" className="block font-medium text-foreground">
                    IP Addresses (newline, comma, or space separated)
                  </label>
                  <textarea
                    id="smart-ip-list"
                    rows={3}
                    value={ipListText}
                    onChange={(e) => setIpListText(e.target.value)}
                    placeholder="10.20.1.11&#10;10.20.1.12&#10;10.20.1.13"
                    className="mt-1 w-full rounded-md border border-border bg-card px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="smart-seq-ip" className="block font-medium text-foreground">
                      Starting IPv4
                    </label>
                    <input
                      id="smart-seq-ip"
                      type="text"
                      value={sequenceStartIp}
                      onChange={(e) => setSequenceStartIp(e.target.value)}
                      placeholder="10.20.1.11"
                      className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="smart-seq-count" className="block font-medium text-foreground">
                      Server Count (1–100)
                    </label>
                    <input
                      id="smart-seq-count"
                      type="number"
                      min={1}
                      max={100}
                      value={sequenceCount}
                      onChange={(e) => setSequenceCount(Number(e.target.value) || 1)}
                      className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <p className="text-[11px] text-muted-foreground">
                  Preview: <code className="font-mono">{formatName(namePrefix || 'SRV-', startIndex, padWidth)}</code>
                </p>
                <button
                  type="button"
                  onClick={handleGenerateRows}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate Preview
                </button>
              </div>
            </fieldset>

            {/* Section 3: Editable Preview Table */}
            <div className="space-y-2 rounded-lg border border-border bg-background p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  3. Servers to Create ({rows.length})
                </h3>
                <button
                  type="button"
                  onClick={handleAddEmptyRow}
                  className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Add Row
                </button>
              </div>

              {rows.length === 0 ? (
                <p className="py-4 text-center text-muted-foreground">
                  Click <strong>Generate Preview</strong> above to populate servers from your IP
                  list or IPv4 sequence.
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto rounded border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-[11px] text-muted-foreground">
                        <th className="px-2.5 py-1.5">Name *</th>
                        <th className="px-2.5 py-1.5">Hostname</th>
                        <th className="px-2.5 py-1.5">Primary IP</th>
                        <th className="w-8 px-2 py-1.5" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {rows.map((row, index) => (
                        <tr key={row.key}>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              aria-label={`Server ${index + 1} name`}
                              value={row.name}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.key === row.key ? { ...r, name: e.target.value } : r,
                                  ),
                                )
                              }
                              className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-[11px]"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              aria-label={`Server ${index + 1} hostname`}
                              value={row.hostname}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.key === row.key ? { ...r, hostname: e.target.value } : r,
                                  ),
                                )
                              }
                              placeholder="Optional"
                              className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-[11px]"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              aria-label={`Server ${index + 1} IP`}
                              value={row.ipAddress}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.key === row.key ? { ...r, ipAddress: e.target.value } : r,
                                  ),
                                )
                              }
                              placeholder="e.g. 10.20.1.11"
                              className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-[11px]"
                            />
                          </td>
                          <td className="px-2 py-1 text-right">
                            <button
                              type="button"
                              aria-label={`Remove row ${index + 1}`}
                              onClick={() =>
                                setRows((prev) => prev.filter((r) => r.key !== row.key))
                              }
                              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {errorMsg ? (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {errorMsg}
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
            <button
              type="button"
              onClick={handleResetAndClose}
              className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rows.length === 0 || createMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {createMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Create {rows.length > 0 ? `${rows.length} Component${rows.length === 1 ? '' : 's'}` : 'Components'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
