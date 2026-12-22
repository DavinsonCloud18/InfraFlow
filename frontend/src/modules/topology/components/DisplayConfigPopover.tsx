import { useEffect, useRef, useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useTopologyStore } from '@/stores';
import { cn } from '@/utils/cn';

export function DisplayConfigPopover() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const displayConfig = useTopologyStore((s) => s.displayConfig);
  const updateComponentLabelDisplay = useTopologyStore((s) => s.updateComponentLabelDisplay);
  const updateConnectionLabelDisplay = useTopologyStore((s) => s.updateConnectionLabelDisplay);
  const updateZoneDisplay = useTopologyStore((s) => s.updateZoneDisplay);
  const resetDisplayConfig = useTopologyStore((s) => s.resetDisplayConfig);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Display options"
        title="Configure component, connection, and zone label visibility"
        className={cn(
          'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium',
          open
            ? 'border-blue-200 bg-blue-50 text-blue-700'
            : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted',
        )}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden lg:inline">Display</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Visualization display options"
          className="absolute right-0 top-9 z-40 w-64 rounded-xl border border-border bg-card p-3.5 text-xs shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="font-semibold text-foreground">Display Configuration</span>
            <button
              type="button"
              onClick={resetDisplayConfig}
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          </div>

          <div className="mt-2.5 space-y-3">
            <fieldset className="space-y-1">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Component Labels
              </legend>
              {(
                [
                  ['showName', 'Component Name'],
                  ['showHostname', 'Hostname'],
                  ['showPrimaryIp', 'Primary IP Address'],
                  ['showType', 'Component Type'],
                  ['showEnvironment', 'Environment'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={displayConfig.componentLabels[key]}
                    onChange={(e) => updateComponentLabelDisplay({ [key]: e.target.checked })}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>

            <fieldset className="space-y-1 border-t border-border pt-2.5">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Connection Labels
              </legend>
              {(
                [
                  ['showName', 'Connection Name'],
                  ['showProtocol', 'Protocol'],
                  ['showPort', 'Port'],
                  ['showStatus', 'Connection Status'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={displayConfig.connectionLabels[key]}
                    onChange={(e) => updateConnectionLabelDisplay({ [key]: e.target.checked })}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>

            <fieldset className="space-y-1 border-t border-border pt-2.5">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Zone Display
              </legend>
              {(
                [
                  ['showName', 'Zone Name'],
                  ['showType', 'Zone Type'],
                  ['showEnvironment', 'Environment'],
                  ['showColor', 'Zone Color'],
                  ['showBoundaries', 'Zone Boundaries'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={displayConfig.zoneDisplay[key]}
                    onChange={(e) => updateZoneDisplay({ [key]: e.target.checked })}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
          </div>

          <p className="mt-3 border-t border-border pt-2 text-[10px] text-muted-foreground">
            Presentation settings only — never modifies inventory or connection data.
          </p>
        </div>
      ) : null}
    </div>
  );
}
