import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  Loader2,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ConnectionTestingSummaryDto } from '@/modules/testing/types';
import { usePreferencesStore, useToastStore, useTopologyStore } from '@/stores';
import { cn } from '@/utils/cn';
import { ExportDiagramSvg } from '@/modules/export/ExportDiagramSvg';
import {
  generateExportArtifact,
  triggerBrowserDownload,
} from '@/modules/export/exportGenerators';
import {
  EXPORT_PRESETS,
  PAPER_SIZES_MM,
  createDefaultExportConfig,
} from '@/modules/export/presets';
import {
  assessExportDimensions,
  buildExportScene,
  calculatePdfLayoutPlan,
} from '@/modules/export/sceneBuilder';
import type {
  ExportBackground,
  ExportConfig,
  ExportFormat,
  ExportScope,
  ExternalEndpointBehavior,
  PdfLayoutMode,
  PdfOrientation,
  PdfPaperSize,
} from '@/modules/export/types';
import type { VisualizationMode } from '@/modules/topology/types';

interface ExportModalProps {
  open: boolean;
  canvasSize: { width: number; height: number };
  connectionTestingSummaries?: Record<string, ConnectionTestingSummaryDto>;
  onClose: () => void;
}

type ConfigSectionTab = 'scope' | 'content' | 'privacy' | 'output';

export function ExportModal({
  open,
  canvasSize,
  connectionTestingSummaries,
  onClose,
}: ExportModalProps) {
  const diagramName = useTopologyStore((s) => s.diagramName);
  const diagramDescription = useTopologyStore((s) => s.diagramDescription);
  const diagramZones = useTopologyStore((s) => s.diagramZones);
  const nodes = useTopologyStore((s) => s.nodes);
  const edges = useTopologyStore((s) => s.edges);
  const annotations = useTopologyStore((s) => s.annotations);
  const viewport = useTopologyStore((s) => s.viewport);
  const activeMode = useTopologyStore((s) => s.visualizationMode);
  const activeFilters = useTopologyStore((s) => s.visualizationFilters);
  const selectedZoneId = useTopologyStore((s) => s.selectedZoneId);
  const selectedNodeIds = useTopologyStore((s) => s.selectedNodeIds);
  const defaultExportFormat = usePreferencesStore((s) => s.defaultExportFormat);
  const defaultExportPaperSize = usePreferencesStore((s) => s.defaultExportPaperSize);
  const defaultHideIpsOnExport = usePreferencesStore((s) => s.defaultHideIpsOnExport);
  const defaultHideHostnamesOnExport = usePreferencesStore((s) => s.defaultHideHostnamesOnExport);
  const pushToast = useToastStore((s) => s.pushToast);

  const [sectionTab, setSectionTab] = useState<ConfigSectionTab>('scope');
  const [config, setConfig] = useState<ExportConfig>(() => {
    const base = createDefaultExportConfig({
      diagramName,
      diagramDescription,
      activeMode,
      selectedZoneIds: selectedZoneId ? [selectedZoneId] : [],
      selectedNodeIds,
    });
    return {
      ...base,
      format: defaultExportFormat,
      pdf: { ...base.pdf, paperSize: defaultExportPaperSize },
      privacy: {
        ...base.privacy,
        hideIpAddresses: defaultHideIpsOnExport,
        hideHostnames: defaultHideHostnamesOnExport,
      },
    };
  });
  const [exportState, setExportState] = useState<
    | { status: 'idle' }
    | { status: 'rendering' }
    | { status: 'success'; message: string }
    | { status: 'error'; message: string }
  >({ status: 'idle' });

  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const base = createDefaultExportConfig({
      diagramName,
      diagramDescription,
      activeMode,
      selectedZoneIds: selectedZoneId
        ? [selectedZoneId]
        : diagramZones.slice(0, 1).map((z) => z.id),
      selectedNodeIds: selectedNodeIds.length > 0 ? selectedNodeIds : [],
    });
    setConfig({
      ...base,
      format: defaultExportFormat,
      pdf: { ...base.pdf, paperSize: defaultExportPaperSize },
      privacy: {
        ...base.privacy,
        hideIpAddresses: defaultHideIpsOnExport,
        hideHostnames: defaultHideHostnamesOnExport,
      },
    });
    setSectionTab('scope');
    setExportState({ status: 'idle' });
  }, [
    open,
    diagramName,
    diagramDescription,
    activeMode,
    selectedZoneId,
    selectedNodeIds,
    diagramZones,
    defaultExportFormat,
    defaultExportPaperSize,
    defaultHideIpsOnExport,
    defaultHideHostnamesOnExport,
  ]);

  const scene = useMemo(
    () =>
      buildExportScene({
        diagramName,
        diagramZones,
        nodes,
        edges,
        annotations,
        viewport,
        canvasSize,
        activeFilters,
        connectionTestingSummaries,
        config,
      }),
    [
      diagramName,
      diagramZones,
      nodes,
      edges,
      annotations,
      viewport,
      canvasSize,
      activeFilters,
      connectionTestingSummaries,
      config,
    ],
  );

  const dimensionAssessment = useMemo(
    () => assessExportDimensions(scene.totalWidth, scene.totalHeight, config.scale),
    [scene.totalWidth, scene.totalHeight, config.scale],
  );

  const pdfPlan = useMemo(
    () =>
      config.format === 'pdf'
        ? calculatePdfLayoutPlan(scene.totalWidth, scene.totalHeight, config.pdf)
        : null,
    [config.format, config.pdf, scene.totalWidth, scene.totalHeight],
  );

  if (!open) return null;

  const canExport =
    !scene.isEmpty && !dimensionAssessment.error && exportState.status !== 'rendering';

  const handleExport = async () => {
    if (!svgRef.current || !canExport) return;
    setExportState({ status: 'rendering' });
    try {
      const artifact = await generateExportArtifact(svgRef.current, scene, config);
      triggerBrowserDownload(artifact.blob, artifact.filename);
      const summaryText =
        artifact.format === 'pdf'
          ? `Exported ${artifact.filename} (${artifact.pageCount} page${artifact.pageCount === 1 ? '' : 's'})`
          : `Exported ${artifact.filename} (${artifact.pixelWidth} × ${artifact.pixelHeight}px)`;
      setExportState({ status: 'success', message: summaryText });
      pushToast('success', summaryText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate export file.';
      setExportState({ status: 'error', message: msg });
      pushToast('error', msg);
    }
  };

  const toggleSelectedZone = (dzId: string) => {
    setConfig((prev) => ({
      ...prev,
      selectedZoneIds: prev.selectedZoneIds.includes(dzId)
        ? prev.selectedZoneIds.filter((id) => id !== dzId)
        : [...prev.selectedZoneIds, dzId],
    }));
  };

  const toggleSelectedNode = (nodeId: string) => {
    setConfig((prev) => ({
      ...prev,
      selectedNodeIds: prev.selectedNodeIds.includes(nodeId)
        ? prev.selectedNodeIds.filter((id) => id !== nodeId)
        : [...prev.selectedNodeIds, nodeId],
    }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export and print diagram"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            {config.format === 'pdf' ? (
              <Printer className="h-4 w-4 text-primary" aria-hidden="true" />
            ) : (
              <FileImage className="h-4 w-4 text-primary" aria-hidden="true" />
            )}
            <h2 className="text-sm font-semibold text-foreground">
              Export &amp; Print Infrastructure Diagram
            </h2>
            <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              Diagram-First Renderer • Local Only
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Presets Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-5 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Presets:
          </span>
          {EXPORT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setConfig((prev) => preset.apply(prev));
                setExportState({ status: 'idle' });
              }}
              title={preset.description}
              className="rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-blue-300 hover:bg-blue-50/50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Body: Left Configuration + Right Live / Print Preview */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Left Panel */}
          <div className="flex w-full shrink-0 flex-col border-b border-border bg-background lg:w-[380px] lg:border-r lg:border-b-0">
            <div className="grid grid-cols-4 border-b border-border bg-card text-[11px] font-medium">
              {(
                [
                  ['scope', '1. Scope & Mode'],
                  ['content', '2. Content'],
                  ['privacy', '3. Privacy'],
                  ['output', '4. Output'],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setSectionTab(tabId)}
                  className={cn(
                    'border-b-2 px-2 py-2 text-center transition-colors',
                    sectionTab === tabId
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {sectionTab === 'scope' ? (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="export-scope" className="block font-semibold text-foreground">
                      Export Scope
                    </label>
                    <select
                      id="export-scope"
                      value={config.scope}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          scope: e.target.value as ExportScope,
                        }))
                      }
                      className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                    >
                      <option value="entire_diagram">Entire Diagram</option>
                      <option value="current_viewport">Current Viewport Area</option>
                      <option value="selected_zones">Selected Zones</option>
                      <option value="selected_components">Selected Components</option>
                    </select>
                  </div>

                  {config.scope === 'selected_zones' ? (
                    <div className="space-y-2 rounded-lg border border-border bg-card p-3">
                      <p className="text-[11px] font-semibold text-foreground">
                        Select Zones ({config.selectedZoneIds.length})
                      </p>
                      {diagramZones.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground">
                          No zones are placed on this diagram.
                        </p>
                      ) : (
                        <div className="max-h-32 space-y-1 overflow-y-auto">
                          {diagramZones.map((dz) => (
                            <label key={dz.id} className="flex items-center gap-2 text-xs">
                              <input
                                type="checkbox"
                                checked={config.selectedZoneIds.includes(dz.id)}
                                onChange={() => toggleSelectedZone(dz.id)}
                              />
                              <span className="truncate">
                                {dz.linkedZone?.name ?? dz.zoneId}
                              </span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {config.scope === 'selected_components' ? (
                    <div className="space-y-2 rounded-lg border border-border bg-card p-3">
                      <p className="text-[11px] font-semibold text-foreground">
                        Select Components ({config.selectedNodeIds.length})
                      </p>
                      {nodes.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground">
                          No components exist on this diagram.
                        </p>
                      ) : (
                        <div className="max-h-32 space-y-1 overflow-y-auto">
                          {nodes.map((n) => (
                            <label key={n.id} className="flex items-center gap-2 text-xs">
                              <input
                                type="checkbox"
                                checked={config.selectedNodeIds.includes(n.id)}
                                onChange={() => toggleSelectedNode(n.id)}
                              />
                              <span className="truncate">
                                {n.linkedComponent?.name ?? n.label}
                              </span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {config.scope === 'selected_zones' ||
                  config.scope === 'selected_components' ? (
                    <div className="space-y-1">
                      <label
                        htmlFor="export-external-endpoints"
                        className="block font-medium text-foreground"
                      >
                        Boundary Connections (External Endpoints)
                      </label>
                      <select
                        id="export-external-endpoints"
                        value={config.externalEndpointBehavior}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            externalEndpointBehavior: e.target
                              .value as ExternalEndpointBehavior,
                          }))
                        }
                        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                      >
                        <option value="include_as_external">
                          Include with clearly labeled External Endpoint
                        </option>
                        <option value="exclude">Exclude partial connections</option>
                      </select>
                    </div>
                  ) : null}

                  <div className="space-y-1.5 border-t border-border pt-3">
                    <label htmlFor="export-mode" className="block font-semibold text-foreground">
                      Visualization Mode (Export Only)
                    </label>
                    <select
                      id="export-mode"
                      value={config.mode}
                      onChange={(e) => {
                        const nextMode = e.target.value as VisualizationMode;
                        setConfig((prev) => ({
                          ...prev,
                          mode: nextMode,
                          connectionFields: {
                            ...prev.connectionFields,
                            showTestingStatus: nextMode === 'testing',
                            showLatestTestMeta: nextMode === 'testing',
                          },
                        }));
                      }}
                      className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                    >
                      <option value="infrastructure">Infrastructure View</option>
                      <option value="network_flow">Network Flow View</option>
                      <option value="testing">Testing View (Authoritative Status)</option>
                    </select>
                    <p className="text-[10px] text-muted-foreground">
                      Changing export mode does not alter the interactive workspace mode.
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={config.respectActiveFilters}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          respectActiveFilters: e.target.checked,
                        }))
                      }
                    />
                    <span>Apply current workspace mode filters to export</span>
                  </label>
                </>
              ) : sectionTab === 'content' ? (
                <>
                  <fieldset className="space-y-1.5">
                    <legend className="font-semibold text-foreground">
                      Component Information
                    </legend>
                    {(
                      [
                        ['showName', 'Component Name'],
                        ['showComponentType', 'Component Type'],
                        ['showIpAddress', 'IP Address'],
                        ['showHostname', 'Hostname'],
                        ['showEnvironment', 'Environment'],
                        ['showZone', 'Assigned Zone'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={config.componentFields[key]}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              componentFields: {
                                ...prev.componentFields,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </fieldset>

                  <fieldset className="space-y-1.5 border-t border-border pt-3">
                    <legend className="font-semibold text-foreground">
                      Connection Information
                    </legend>
                    {(
                      [
                        ['showName', 'Connection Name'],
                        ['showEndpoints', 'Source → Destination Names'],
                        ['showProtocol', 'Protocol'],
                        ['showPort', 'Port'],
                        ['showTestingStatus', 'Testing Status Badge'],
                        ['showLatestTestMeta', 'Latest Test Origin & Tested At'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={config.connectionFields[key]}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              connectionFields: {
                                ...prev.connectionFields,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </fieldset>

                  <fieldset className="space-y-1.5 border-t border-border pt-3">
                    <legend className="font-semibold text-foreground">Zones &amp; Legend</legend>
                    {(
                      [
                        ['showName', 'Zone Name'],
                        ['showZoneType', 'Zone Type'],
                        ['showEnvironment', 'Zone Environment'],
                        ['showBoundaries', 'Zone Boundaries'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={config.zoneFields[key]}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              zoneFields: {
                                ...prev.zoneFields,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                    <label className="flex items-center gap-2 pt-1 font-medium">
                      <input
                        type="checkbox"
                        checked={config.includeLegend}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            includeLegend: e.target.checked,
                          }))
                        }
                      />
                      <span>Include Mode-Specific Legend</span>
                    </label>
                  </fieldset>

                  <fieldset className="space-y-2 border-t border-border pt-3">
                    <legend className="font-semibold text-foreground">
                      Document Header &amp; Metadata
                    </legend>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={config.metadata.includeHeader}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            metadata: { ...prev.metadata, includeHeader: e.target.checked },
                          }))
                        }
                      />
                      <span>Show document header bar</span>
                    </label>
                    <input
                      type="text"
                      aria-label="Document title"
                      placeholder="Diagram Title"
                      value={config.metadata.title}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          metadata: { ...prev.metadata, title: e.target.value },
                        }))
                      }
                      className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        aria-label="Project or system name"
                        placeholder="Project / System"
                        value={config.metadata.projectName}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            metadata: { ...prev.metadata, projectName: e.target.value },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-card px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        aria-label="Document environment"
                        placeholder="Environment"
                        value={config.metadata.environment}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            metadata: { ...prev.metadata, environment: e.target.value },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-card px-2 py-1 text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      aria-label="Prepared by"
                      placeholder="Prepared by (optional)"
                      value={config.metadata.preparedBy}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          metadata: { ...prev.metadata, preparedBy: e.target.value },
                        }))
                      }
                      className="w-full rounded-md border border-border bg-card px-2.5 py-1 text-xs"
                    />
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={config.metadata.includeExportDate}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            metadata: { ...prev.metadata, includeExportDate: e.target.checked },
                          }))
                        }
                      />
                      <span>Include Export Date</span>
                    </label>
                  </fieldset>
                </>
              ) : sectionTab === 'privacy' ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-900">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Sensitive information masking runs in the <strong>export data layer</strong>{' '}
                      before rendering. Masked values are stripped from the diagram, SVG text, and
                      PDF metadata while keeping original inventory records untouched.
                    </span>
                  </div>

                  <fieldset className="space-y-2">
                    <legend className="font-semibold text-foreground">
                      Hide Sensitive Fields
                    </legend>
                    {(
                      [
                        ['hideIpAddresses', 'Hide IP Addresses'],
                        ['hideHostnames', 'Hide Hostnames'],
                        ['hideInternalIds', 'Hide Internal Component / Zone IDs'],
                        ['hideOwner', 'Hide Owner & Prepared-By Metadata'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={config.privacy[key]}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              privacy: { ...prev.privacy, [key]: e.target.checked },
                            }))
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </fieldset>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="export-format" className="block font-semibold text-foreground">
                      Output Format
                    </label>
                    <select
                      id="export-format"
                      value={config.format}
                      onChange={(e) => {
                        const fmt = e.target.value as ExportFormat;
                        setConfig((prev) => ({
                          ...prev,
                          format: fmt,
                          background:
                            fmt === 'jpeg' && prev.background === 'transparent'
                              ? 'white'
                              : prev.background,
                        }));
                        setExportState({ status: 'idle' });
                      }}
                      className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                    >
                      <option value="png">PNG (Lossless Image — Default)</option>
                      <option value="jpeg">JPEG / JPG (Compact Image)</option>
                      <option value="pdf">PDF (Documentation &amp; Printing)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="export-background"
                        className="block font-medium text-foreground"
                      >
                        Background
                      </label>
                      <select
                        id="export-background"
                        value={config.background}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            background: e.target.value as ExportBackground,
                          }))
                        }
                        className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                      >
                        <option value="white">Solid White</option>
                        <option value="light_slate">Light Slate</option>
                        {config.format === 'png' ? (
                          <option value="transparent">Transparent</option>
                        ) : null}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="export-scale" className="block font-medium text-foreground">
                        Resolution Scale
                      </label>
                      <select
                        id="export-scale"
                        value={config.scale}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            scale: Number(e.target.value) as 1 | 2 | 3 | 4,
                          }))
                        }
                        className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
                      >
                        <option value={1}>1× (Standard)</option>
                        <option value={2}>2× (High-Res — Recommended)</option>
                        <option value={3}>3× (Ultra High-Res)</option>
                        <option value={4}>4× (Print Quality)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="export-padding" className="block font-medium text-foreground">
                        Padding (px)
                      </label>
                      <input
                        id="export-padding"
                        type="number"
                        min={0}
                        max={200}
                        value={config.paddingPx}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            paddingPx: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                          }))
                        }
                        className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1 text-xs"
                      />
                    </div>

                    {config.format === 'jpeg' ? (
                      <div>
                        <label
                          htmlFor="export-jpeg-quality"
                          className="block font-medium text-foreground"
                        >
                          JPEG Quality ({Math.round(config.jpegQuality * 100)}%)
                        </label>
                        <input
                          id="export-jpeg-quality"
                          type="range"
                          min={0.5}
                          max={1}
                          step={0.02}
                          value={config.jpegQuality}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              jpegQuality: Number(e.target.value),
                            }))
                          }
                          className="mt-2 w-full"
                        />
                      </div>
                    ) : null}
                  </div>

                  {config.format === 'pdf' ? (
                    <div className="space-y-3 rounded-lg border border-border bg-card p-3">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        PDF Page &amp; Print Settings
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor="pdf-paper-size"
                            className="block font-medium text-foreground"
                          >
                            Paper Size
                          </label>
                          <select
                            id="pdf-paper-size"
                            value={config.pdf.paperSize}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                pdf: { ...prev.pdf, paperSize: e.target.value as PdfPaperSize },
                              }))
                            }
                            className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                          >
                            {Object.entries(PAPER_SIZES_MM).map(([key, meta]) => (
                              <option key={key} value={key}>
                                {meta.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="pdf-orientation"
                            className="block font-medium text-foreground"
                          >
                            Orientation
                          </label>
                          <select
                            id="pdf-orientation"
                            value={config.pdf.orientation}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                pdf: {
                                  ...prev.pdf,
                                  orientation: e.target.value as PdfOrientation,
                                },
                              }))
                            }
                            className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                          >
                            <option value="landscape">Landscape</option>
                            <option value="portrait">Portrait</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="pdf-layout-mode"
                          className="block font-medium text-foreground"
                        >
                          Page Layout
                        </label>
                        <select
                          id="pdf-layout-mode"
                          value={config.pdf.layoutMode}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              pdf: { ...prev.pdf, layoutMode: e.target.value as PdfLayoutMode },
                            }))
                          }
                          className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                        >
                          <option value="fit_single_page">Single Page (Fit to Page)</option>
                          <option value="multi_page">
                            Multi-Page Tiled (Large Diagrams with Overlap)
                          </option>
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor="pdf-margin"
                            className="block font-medium text-foreground"
                          >
                            Margin (mm)
                          </label>
                          <input
                            id="pdf-margin"
                            type="number"
                            min={5}
                            max={30}
                            value={config.pdf.marginMm}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                pdf: {
                                  ...prev.pdf,
                                  marginMm: Math.max(5, Math.min(30, Number(e.target.value) || 12)),
                                },
                              }))
                            }
                            className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                          />
                        </div>

                        {config.pdf.layoutMode === 'multi_page' ? (
                          <div>
                            <label
                              htmlFor="pdf-overlap"
                              className="block font-medium text-foreground"
                            >
                              Overlap (mm)
                            </label>
                            <input
                              id="pdf-overlap"
                              type="number"
                              min={0}
                              max={30}
                              value={config.pdf.overlapMm}
                              onChange={(e) =>
                                setConfig((prev) => ({
                                  ...prev,
                                  pdf: {
                                    ...prev.pdf,
                                    overlapMm: Math.max(
                                      0,
                                      Math.min(30, Number(e.target.value) || 0),
                                    ),
                                  },
                                }))
                              }
                              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                            />
                          </div>
                        ) : null}
                      </div>

                      {config.pdf.layoutMode === 'multi_page' ? (
                        <div>
                          <label
                            htmlFor="pdf-tile-scale"
                            className="block font-medium text-foreground"
                          >
                            Diagram Scale ({config.pdf.customScalePercent}%)
                          </label>
                          <input
                            id="pdf-tile-scale"
                            type="range"
                            min={40}
                            max={150}
                            step={5}
                            value={config.pdf.customScalePercent}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                pdf: {
                                  ...prev.pdf,
                                  customScalePercent: Number(e.target.value),
                                },
                              }))
                            }
                            className="mt-1 w-full"
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>

          {/* Right Panel: Live Export & Print Preview */}
          <div className="flex min-h-0 flex-1 flex-col bg-slate-100/80">
            <div
              data-testid="export-preview-summary"
              className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2 text-[11px] text-muted-foreground"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold uppercase text-foreground">
                  {config.format === 'pdf' ? 'Print Preview (PDF)' : `Preview (${config.format.toUpperCase()})`}
                </span>
                <span>•</span>
                <span className="font-mono">
                  {dimensionAssessment.pixelWidth} × {dimensionAssessment.pixelHeight}px (
                  {dimensionAssessment.megapixels} MP)
                </span>
                {pdfPlan ? (
                  <>
                    <span>•</span>
                    <span>
                      {PAPER_SIZES_MM[config.pdf.paperSize].label.split(' ')[0]}{' '}
                      {config.pdf.orientation} • {pdfPlan.effectiveScalePercent}% scale •{' '}
                      <strong>
                        {pdfPlan.tiles.length} page{pdfPlan.tiles.length === 1 ? '' : 's'}
                      </strong>{' '}
                      (margin {pdfPlan.marginMm}mm)
                    </span>
                  </>
                ) : null}
              </div>
              {config.privacy.hideIpAddresses || config.privacy.hideHostnames ? (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  Privacy Masking Active
                </span>
              ) : null}
            </div>

            {/* Warnings & Errors */}
            <div className="space-y-1.5 px-4 pt-2">
              {scene.isEmpty ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{scene.emptyReason}</span>
                </div>
              ) : null}

              {dimensionAssessment.error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{dimensionAssessment.error}</span>
                </div>
              ) : null}

              {dimensionAssessment.warning ? (
                <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{dimensionAssessment.warning}</span>
                </div>
              ) : null}

              {pdfPlan?.readabilityWarning ? (
                <div
                  data-testid="pdf-readability-warning"
                  className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{pdfPlan.readabilityWarning}</span>
                </div>
              ) : null}
            </div>

            {/* Preview Canvas Viewport */}
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
              {!scene.isEmpty ? (
                <div className="max-h-full max-w-full overflow-auto rounded-lg border border-slate-300 bg-white shadow-sm">
                  <ExportDiagramSvg
                    ref={svgRef}
                    scene={scene}
                    zoneFields={config.zoneFields}
                    pdfPreviewPlan={pdfPlan}
                    className="block h-auto max-h-[58vh] w-auto max-w-full"
                  />
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Footer Actions & Export Feedback */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-5 py-3">
          <div className="min-w-0 text-xs">
            {exportState.status === 'rendering' ? (
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Rendering {config.format.toUpperCase()} export...
              </span>
            ) : exportState.status === 'success' ? (
              <span
                data-testid="export-success-message"
                className="inline-flex items-center gap-1.5 font-medium text-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {exportState.message}
              </span>
            ) : exportState.status === 'error' ? (
              <span role="alert" className="font-medium text-destructive">
                {exportState.message}
              </span>
            ) : (
              <span className="text-muted-foreground">
                Review the preview above, then confirm export. Generated locally in your browser.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={!canExport}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exportState.status === 'rendering' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Export {config.format.toUpperCase()}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
