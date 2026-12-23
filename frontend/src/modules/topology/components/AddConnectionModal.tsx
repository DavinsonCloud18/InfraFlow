import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Plus, Search, X } from 'lucide-react';
import { ConnectionFormModal } from '@/modules/connections/components/ConnectionFormModal';
import { formatConnectionPortsLabel } from '@/modules/connections/constants';
import {
  listConnections,
  type SaveConnectionPayload,
} from '@/modules/connections/services/connectionsApi';
import type { EnvironmentType } from '@/modules/inventory/types';

interface AddConnectionModalProps {
  isOpen: boolean;
  mode: 'add-to-canvas' | 'link-existing-edge' | 'create-from-edge';
  diagramEnvironment?: EnvironmentType;
  diagramComponentIds: string[];
  lockedEndpoints?: { sourceComponentId: string; destinationComponentId: string } | null;
  isBusy?: boolean;
  onClose: () => void;
  onSelectExisting: (connectionId: string) => Promise<void>;
  onCreateAndAdd?: (payload: SaveConnectionPayload) => Promise<void>;
}

export function AddConnectionModal({
  isOpen,
  mode,
  diagramEnvironment,
  diagramComponentIds,
  lockedEndpoints = null,
  isBusy = false,
  onClose,
  onSelectExisting,
  onCreateAndAdd,
}: AddConnectionModalProps) {
  const [search, setSearch] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(mode === 'create-from-edge');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const envFilter =
    diagramEnvironment && diagramEnvironment !== 'unspecified' ? diagramEnvironment : undefined;

  useEffect(() => {
    if (isOpen) {
      setShowCreateForm(mode === 'create-from-edge');
      setErrorMessage(null);
    }
  }, [isOpen, mode]);

  const connectionsQuery = useQuery({
    queryKey: ['connections', 'picker', search, lockedEndpoints, envFilter],
    queryFn: () =>
      listConnections({
        search,
        environment: envFilter,
        status: 'active',
        source_component_id: lockedEndpoints?.sourceComponentId,
        destination_component_id: lockedEndpoints?.destinationComponentId,
        page: 1,
        page_size: 50,
      }),
    enabled: isOpen,
  });

  if (!isOpen) return null;

  const matchingConnections = connectionsQuery.data?.items ?? [];
  const hasExistingForLockedPair =
    Boolean(lockedEndpoints?.sourceComponentId && lockedEndpoints?.destinationComponentId) &&
    matchingConnections.length > 0;

  if ((showCreateForm || (mode === 'create-from-edge' && !hasExistingForLockedPair)) && onCreateAndAdd) {
    return (
      <ConnectionFormModal
        isOpen={true}
        mode="create"
        lockedEndpoints={lockedEndpoints}
        title="Document Infrastructure Connection"
        submitLabel="Create & Link Connection"
        isSubmitting={isBusy}
        onSelectExisting={(connId) => {
          setShowCreateForm(false);
          void handleSelect(connId);
        }}
        onClose={() => {
          setShowCreateForm(false);
          onClose();
        }}
        onSubmit={async (payload) => {
          await onCreateAndAdd(payload);
          setShowCreateForm(false);
        }}
      />
    );
  }

  const componentSet = new Set(diagramComponentIds);
  const sortedConnections = [...matchingConnections].sort((a, b) => {
    const aReady = componentSet.has(a.source_component_id) && componentSet.has(a.destination_component_id);
    const bReady = componentSet.has(b.source_component_id) && componentSet.has(b.destination_component_id);
    if (aReady !== bReady) return aReady ? -1 : 1;
    return 0;
  });

  const handleSelect = async (connectionId: string) => {
    setErrorMessage(null);
    try {
      await onSelectExisting(connectionId);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to add connection.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'add-to-canvas'
          ? 'Add connection to diagram'
          : 'Link edge to infrastructure connection'
      }
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[82vh] w-full max-w-lg flex-col rounded-xl border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            {mode === 'add-to-canvas'
              ? 'Add Connection to Diagram'
              : 'Link Edge to Infrastructure Connection'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connection picker"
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

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search active connections..."
                aria-label="Search active connections"
                className="w-full rounded-md border border-border bg-background py-1.5 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>

            {onCreateAndAdd && !hasExistingForLockedPair ? (
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create New
              </button>
            ) : null}
          </div>

          {hasExistingForLockedPair ? (
            <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] text-blue-800">
              An active connection already exists between these servers. Select it below to link
              this arrow (no duplicate connection needed).
            </p>
          ) : null}

          <div className="flex-1 overflow-y-auto rounded-lg border border-border bg-background">
            {connectionsQuery.isPending ? (
              <p className="p-5 text-center text-xs text-muted-foreground">
                Loading active connections...
              </p>
            ) : sortedConnections.length === 0 ? (
              <div className="space-y-2 p-6 text-center text-xs text-muted-foreground">
                <p>No matching active connections found.</p>
                {onCreateAndAdd ? (
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(true)}
                    className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Create New Connection
                  </button>
                ) : null}
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {sortedConnections.map((conn) => {
                  const hasSrc = componentSet.has(conn.source_component_id);
                  const hasDst = componentSet.has(conn.destination_component_id);
                  const canAdd = hasSrc && hasDst;
                  return (
                    <li key={conn.id}>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSelect(conn.id)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-muted/60 disabled:opacity-50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <span className="truncate">{conn.source_component_name}</span>
                            <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{conn.destination_component_name}</span>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {formatConnectionPortsLabel(conn.ports)}
                            {conn.name ? ` • ${conn.name}` : ''}
                          </p>
                          {!canAdd ? (
                            <p className="mt-0.5 text-[10px] text-amber-700">
                              Missing on canvas:{' '}
                              {[!hasSrc ? conn.source_component_name : null, !hasDst ? conn.destination_component_name : null]
                                .filter(Boolean)
                                .join(', ')}
                            </p>
                          ) : null}
                        </div>
                        {canAdd ? (
                          <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                            Ready on canvas
                          </span>
                        ) : null}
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
