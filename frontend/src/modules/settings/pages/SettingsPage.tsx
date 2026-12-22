import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw, Settings as SettingsIcon } from 'lucide-react';
import { PageHeader } from '@/components/ui/StateViews';
import { PAPER_SIZES_MM } from '@/modules/export/presets';
import type { ExportFormat, PdfPaperSize } from '@/modules/export/types';
import { getNetworkTestingOverview } from '@/modules/testing/services/networkTestsApi';
import type { VisualizationMode } from '@/modules/topology/types';
import {
  usePreferencesStore,
  type DateDisplayPreference,
  type LandingPagePreference,
  type ThemePreference,
} from '@/stores/usePreferencesStore';
import { useToastStore } from '@/stores/useToastStore';

export function SettingsPage() {
  const prefs = usePreferencesStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const [confirmReset, setConfirmReset] = useState(false);

  const testingOverviewQuery = useQuery({
    queryKey: ['network-tests', 'overview'],
    queryFn: getNetworkTestingOverview,
  });

  const handleUpdate = (patch: Parameters<typeof prefs.updatePreferences>[0], label: string) => {
    prefs.updatePreferences(patch);
    pushToast('success', `${label} saved.`);
  };

  const handleResetAll = () => {
    prefs.resetPreferences();
    setConfirmReset(false);
    pushToast('info', 'Application preferences reset to defaults.');
  };

  const defaults = testingOverviewQuery.data?.defaults;

  return (
    <div data-testid="settings-page" className="flex h-full flex-col overflow-hidden bg-background">
      <PageHeader
        title="Application Settings"
        subtitle="Local desktop workbench preferences persisted in your browser. No authentication or cloud sync."
        icon={<SettingsIcon className="h-4 w-4 text-primary" aria-hidden="true" />}
        actions={
          confirmReset ? (
            <div className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs">
              <span className="text-amber-900">Reset all preferences?</span>
              <button
                type="button"
                onClick={handleResetAll}
                className="rounded bg-amber-600 px-2 py-0.5 font-medium text-white hover:bg-amber-700"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded border border-border bg-card px-2 py-0.5"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset to Defaults
            </button>
          )
        }
      />

      <div className="flex-1 overflow-y-auto p-5">
        <div className="mx-auto max-w-3xl space-y-5 text-xs">
          {/* Appearance & General */}
          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Appearance &amp; General
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pref-theme" className="block font-medium text-foreground">
                  Theme
                </label>
                <select
                  id="pref-theme"
                  value={prefs.theme}
                  onChange={(e) =>
                    handleUpdate({ theme: e.target.value as ThemePreference }, 'Theme preference')
                  }
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="system">System Preference</option>
                </select>
              </div>

              <div>
                <label htmlFor="pref-landing" className="block font-medium text-foreground">
                  Default Landing Page
                </label>
                <select
                  id="pref-landing"
                  value={prefs.defaultLandingPage}
                  onChange={(e) =>
                    handleUpdate(
                      { defaultLandingPage: e.target.value as LandingPagePreference },
                      'Default landing page',
                    )
                  }
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="dashboard">Dashboard</option>
                  <option value="topology">Topology Designer</option>
                  <option value="inventory">Inventory</option>
                  <option value="zones">Zones</option>
                  <option value="connections">Connections</option>
                  <option value="testing">Network Testing</option>
                </select>
              </div>

              <div>
                <label htmlFor="pref-date-format" className="block font-medium text-foreground">
                  Date &amp; Time Display
                </label>
                <select
                  id="pref-date-format"
                  value={prefs.dateFormat}
                  onChange={(e) =>
                    handleUpdate(
                      { dateFormat: e.target.value as DateDisplayPreference },
                      'Date display format',
                    )
                  }
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="relative_and_local">Relative &amp; Local Time</option>
                  <option value="iso_utc">ISO 8601 (UTC)</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={prefs.sidebarCollapsed}
                    onChange={(e) =>
                      handleUpdate({ sidebarCollapsed: e.target.checked }, 'Sidebar layout')
                    }
                  />
                  <span>Collapse left sidebar by default</span>
                </label>
              </div>
            </div>
          </section>

          {/* Topology Designer Defaults */}
          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Topology Designer Defaults
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pref-vis-mode" className="block font-medium text-foreground">
                  Default Visualization Mode
                </label>
                <select
                  id="pref-vis-mode"
                  value={prefs.defaultVisualizationMode}
                  onChange={(e) =>
                    handleUpdate(
                      { defaultVisualizationMode: e.target.value as VisualizationMode },
                      'Default visualization mode',
                    )
                  }
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="infrastructure">Infrastructure View</option>
                  <option value="network_flow">Network Flow View</option>
                  <option value="testing">Testing View</option>
                </select>
              </div>

              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="flex items-center gap-2 font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={prefs.defaultShowGrid}
                    onChange={(e) =>
                      handleUpdate({ defaultShowGrid: e.target.checked }, 'Grid visibility default')
                    }
                  />
                  <span>Show canvas grid by default</span>
                </label>
                <label className="flex items-center gap-2 font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={prefs.defaultShowMinimap}
                    onChange={(e) =>
                      handleUpdate(
                        { defaultShowMinimap: e.target.checked },
                        'Minimap visibility default',
                      )
                    }
                  />
                  <span>Show canvas minimap by default</span>
                </label>
              </div>
            </div>
          </section>

          {/* Export Defaults */}
          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Export &amp; Privacy Defaults
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pref-export-format" className="block font-medium text-foreground">
                  Default Export Format
                </label>
                <select
                  id="pref-export-format"
                  value={prefs.defaultExportFormat}
                  onChange={(e) =>
                    handleUpdate(
                      { defaultExportFormat: e.target.value as ExportFormat },
                      'Default export format',
                    )
                  }
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="png">PNG (Lossless)</option>
                  <option value="jpeg">JPEG</option>
                  <option value="pdf">PDF</option>
                </select>
              </div>

              <div>
                <label htmlFor="pref-paper-size" className="block font-medium text-foreground">
                  Default PDF Paper Size
                </label>
                <select
                  id="pref-paper-size"
                  value={prefs.defaultExportPaperSize}
                  onChange={(e) =>
                    handleUpdate(
                      { defaultExportPaperSize: e.target.value as PdfPaperSize },
                      'Default PDF paper size',
                    )
                  }
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  {Object.entries(PAPER_SIZES_MM).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={prefs.defaultHideIpsOnExport}
                  onChange={(e) =>
                    handleUpdate(
                      { defaultHideIpsOnExport: e.target.checked },
                      'Default IP masking on export',
                    )
                  }
                />
                <span>Hide IP addresses by default on export</span>
              </label>

              <label className="flex items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={prefs.defaultHideHostnamesOnExport}
                  onChange={(e) =>
                    handleUpdate(
                      { defaultHideHostnamesOnExport: e.target.checked },
                      'Default hostname masking on export',
                    )
                  }
                />
                <span>Hide hostnames by default on export</span>
              </label>
            </div>
          </section>

          {/* Backend Network Testing Policy (Authoritative Read-Only) */}
          <section className="space-y-2 rounded-lg border border-border bg-card p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Backend Network Testing Policy (Read-Only)
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Active backend execution bounds loaded from local environment configuration (
              <code className="font-mono">backend/.env</code>).
            </p>
            {defaults ? (
              <dl className="mt-2 grid grid-cols-2 gap-3 rounded-md border border-border bg-background p-3 sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] text-muted-foreground">Local Origin</dt>
                  <dd className="font-semibold text-foreground">{defaults.local_origin}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">ICMP Attempts</dt>
                  <dd className="font-mono text-foreground">{defaults.icmp_attempts}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">ICMP Timeout</dt>
                  <dd className="font-mono text-foreground">{defaults.icmp_timeout_seconds}s</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">TCP Timeout</dt>
                  <dd className="font-mono text-foreground">{defaults.tcp_timeout_seconds}s</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Max Concurrency</dt>
                  <dd className="font-mono text-foreground">{defaults.max_concurrency} tests</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Public IP Targets</dt>
                  <dd className="font-semibold text-foreground">
                    {defaults.allow_public_ips ? 'Allowed' : 'Restricted (Private Only)'}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Backend testing policy unavailable while disconnected.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
