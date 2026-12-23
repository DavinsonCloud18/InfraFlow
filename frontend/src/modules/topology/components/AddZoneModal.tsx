import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { getEnvironmentDisplay } from '@/modules/inventory/constants';
import type { EnvironmentType } from '@/modules/inventory/types';
import { getZoneDefaultColor, getZoneTypeLabel } from '@/modules/zones/constants';
import { listZones } from '@/modules/zones/services/zonesApi';

interface AddZoneModalProps {
  isOpen: boolean;
  diagramEnvironment?: EnvironmentType;
  existingZoneIdsInDiagram: string[];
  isBusy?: boolean;
  onClose: () => void;
  onSelectZone: (zoneId: string) => Promise<void>;
}

export function AddZoneModal({
  isOpen,
  diagramEnvironment,
  existingZoneIdsInDiagram,
  isBusy = false,
  onClose,
  onSelectZone,
}: AddZoneModalProps) {
  const [search, setSearch] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const envFilter =
    diagramEnvironment && diagramEnvironment !== 'unspecified' ? diagramEnvironment : undefined;

  const zonesQuery = useQuery({
    queryKey: ['zones', 'picker', search, envFilter],
    queryFn: () =>
      listZones({ search, environment: envFilter, status: 'active', page: 1, page_size: 50 }),
    enabled: isOpen,
  });

  if (!isOpen) return null;

  const existingSet = new Set(existingZoneIdsInDiagram);

  const handleSelect = async (zoneId: string) => {
    setErrorMessage(null);
    try {
      await onSelectZone(zoneId);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to add zone to diagram.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add zone to diagram"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-xl border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">Add Zone to Diagram</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close zone picker"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-3 overflow-hidden p-5">
          {errorMessage ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMessage}
            </div>
          ) : null}

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search active zones..."
              aria-label="Search active zones"
              className="w-full rounded-md border border-border bg-background py-1.5 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex-1 overflow-y-auto rounded-lg border border-border bg-background">
            {zonesQuery.isPending ? (
              <p className="p-5 text-center text-xs text-muted-foreground">Loading zones...</p>
            ) : (zonesQuery.data?.items.length ?? 0) === 0 ? (
              <p className="p-5 text-center text-xs text-muted-foreground">
                No active zones available. Create a zone in the Zones tab first.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {zonesQuery.data?.items.map((zone) => {
                  const alreadyAdded = existingSet.has(zone.id);
                  return (
                    <li key={zone.id}>
                      <button
                        type="button"
                        disabled={isBusy || alreadyAdded}
                        onClick={() => void handleSelect(zone.id)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{
                              backgroundColor: zone.color ?? getZoneDefaultColor(zone.zone_type),
                            }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {zone.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {getZoneTypeLabel(zone.zone_type)} •{' '}
                              {getEnvironmentDisplay(zone.environment)}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {alreadyAdded ? 'Already on canvas' : `${zone.component_count} comps`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
