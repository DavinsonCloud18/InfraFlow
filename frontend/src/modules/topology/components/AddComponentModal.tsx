import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react';
import { ComponentFormModal } from '@/modules/inventory/components/ComponentFormModal';
import { ComponentTypeIcon } from '@/modules/inventory/components/ComponentTypeIcon';
import {
  getComponentTypeDisplay,
  getEnvironmentDisplay,
} from '@/modules/inventory/constants';
import {
  listComponents,
  type CreateComponentPayload,
} from '@/modules/inventory/services/componentsApi';
import type { EnvironmentType } from '@/modules/inventory/types';

interface AddComponentModalProps {
  isOpen: boolean;
  mode: 'add-to-canvas' | 'link-existing-node';
  diagramEnvironment?: EnvironmentType;
  isBusy?: boolean;
  onClose: () => void;
  onSelectExisting: (componentId: string) => Promise<void>;
  onCreateAndAdd?: (payload: CreateComponentPayload) => Promise<void>;
}

export function AddComponentModal({
  isOpen,
  mode,
  diagramEnvironment,
  isBusy = false,
  onClose,
  onSelectExisting,
  onCreateAndAdd,
}: AddComponentModalProps) {
  const [search, setSearch] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const envFilter =
    diagramEnvironment && diagramEnvironment !== 'unspecified' ? diagramEnvironment : undefined;

  // Only Active components assigned to the topology environment are eligible (Phase 9 Section 3.3)
  const activeComponentsQuery = useQuery({
    queryKey: ['components', 'picker', search, envFilter],
    queryFn: () =>
      listComponents({
        search,
        environment: envFilter,
        status: 'active',
        sort_by: 'name',
        sort_order: 'asc',
        page: 1,
        page_size: 50,
      }),
    enabled: isOpen && !showCreateForm,
  });

  if (!isOpen) return null;

  if (showCreateForm && mode === 'add-to-canvas' && onCreateAndAdd) {
    return (
      <ComponentFormModal
        isOpen={true}
        mode="create"
        title="Create Component & Add to Diagram"
        submitLabel="Create & Place on Canvas"
        isSubmitting={isBusy}
        onClose={() => {
          setShowCreateForm(false);
          onClose();
        }}
        onSubmitCreate={async (payload) => {
          await onCreateAndAdd(payload);
          setShowCreateForm(false);
        }}
      />
    );
  }

  const handleSelect = async (componentId: string) => {
    setErrorMessage(null);
    try {
      await onSelectExisting(componentId);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to associate component.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'add-to-canvas'
          ? 'Add infrastructure component to diagram'
          : 'Link infrastructure component'
      }
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            {mode === 'add-to-canvas'
              ? 'Add Component to Diagram'
              : 'Link Infrastructure Component'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close component picker"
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
                placeholder="Search active inventory by name, hostname, or IP..."
                aria-label="Search active components"
                className="w-full rounded-md border border-border bg-background py-1.5 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>

            {mode === 'add-to-canvas' && onCreateAndAdd ? (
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

          <div className="flex-1 overflow-y-auto rounded-lg border border-border bg-background">
            {activeComponentsQuery.isPending ? (
              <p className="p-6 text-center text-xs text-muted-foreground">
                Loading active inventory...
              </p>
            ) : activeComponentsQuery.isError ? (
              <p className="p-6 text-center text-xs text-destructive">
                Failed to load active inventory.
              </p>
            ) : activeComponentsQuery.data.items.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                <p>No active components found.</p>
                {mode === 'add-to-canvas' && onCreateAndAdd ? (
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(true)}
                    className="mt-2 inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Create New Component
                  </button>
                ) : null}
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {activeComponentsQuery.data.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSelect(item.id)}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/60 disabled:opacity-50"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ComponentTypeIcon type={item.component_type} />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-foreground">
                            {item.name}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {getComponentTypeDisplay(item.component_type, item.custom_type_label)} •{' '}
                            {getEnvironmentDisplay(item.environment, item.custom_environment_label)}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        {item.primary_ip ? (
                          <span className="font-mono text-[11px] text-foreground">
                            {item.primary_ip}
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">No IP</span>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
