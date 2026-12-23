import { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { ENVIRONMENT_OPTIONS, getEnvironmentDisplay } from '@/modules/inventory/constants';
import type { EnvironmentType } from '@/modules/inventory/types';
import type { DiagramSummaryDto } from '@/schemas/diagram';

interface DiagramListModalProps {
  isOpen: boolean;
  diagrams: DiagramSummaryDto[];
  activeDiagramId: string | null;
  isDirty: boolean;
  isBusy: boolean;
  onClose: () => void;
  onSelectDiagram: (diagramId: string) => void;
  onCreateDiagram: (
    name: string,
    description: string | null,
    environment: EnvironmentType,
  ) => Promise<void>;
  onRenameDiagram: (diagramId: string, name: string) => Promise<void>;
  onDeleteDiagram: (diagramId: string) => Promise<void>;
}

export function DiagramListModal({
  isOpen,
  diagrams,
  activeDiagramId,
  isDirty,
  isBusy,
  onClose,
  onSelectDiagram,
  onCreateDiagram,
  onRenameDiagram,
  onDeleteDiagram,
}: DiagramListModalProps) {
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newEnvironment, setNewEnvironment] = useState<EnvironmentType>('production');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setErrorMessage('Diagram name is required.');
      return;
    }
    setErrorMessage(null);
    try {
      await onCreateDiagram(trimmed, newDescription.trim() || null, newEnvironment);
      setNewName('');
      setNewDescription('');
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create diagram.');
    }
  };

  const handleRenameSubmit = async (diagramId: string) => {
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    setErrorMessage(null);
    try {
      await onRenameDiagram(diagramId, trimmed);
      setRenamingId(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to rename diagram.');
    }
  };

  const handleDeleteConfirm = async (diagramId: string) => {
    setErrorMessage(null);
    try {
      await onDeleteDiagram(diagramId);
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete diagram.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Manage diagrams"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    >
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">Diagrams</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diagram dialog"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errorMessage ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMessage}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleCreate(e)} className="space-y-2 rounded-lg border border-border bg-background p-3.5">
            <p className="text-xs font-semibold text-foreground">Create New Diagram</p>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Diagram name (e.g. Production Topology)"
              aria-label="New diagram name"
              className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
            <input
              type="text"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Optional description"
              aria-label="New diagram description"
              className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
            <div>
              <label htmlFor="new-diag-env" className="block text-[11px] font-medium text-foreground">
                Environment *
              </label>
              <select
                id="new-diag-env"
                aria-label="New diagram environment"
                value={newEnvironment}
                onChange={(e) => setNewEnvironment(e.target.value as EnvironmentType)}
                className="mt-1 w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              >
                {ENVIRONMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Diagram
            </button>
          </form>

          <div>
            <p className="mb-2 text-xs font-semibold text-foreground">
              Available Diagrams ({diagrams.length})
            </p>
            {diagrams.length === 0 ? (
              <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                No diagrams created yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {diagrams.map((item) => {
                  const isActive = item.id === activeDiagramId;
                  return (
                    <li
                      key={item.id}
                      className="rounded-lg border border-border bg-background p-3"
                    >
                      {renamingId === item.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            aria-label="Rename diagram"
                            className="flex-1 rounded-md border border-border bg-card px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleRenameSubmit(item.id)}
                            className="rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="rounded-md border border-border px-2 py-1 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : confirmDeleteId === item.id ? (
                        <div className="space-y-2">
                          <p className="text-xs font-medium text-red-700">
                            Delete &ldquo;{item.name}&rdquo; and all its visual nodes, edges, and annotations?
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDeleteConfirm(item.id)}
                              disabled={isBusy}
                              className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-md border border-border bg-card px-2.5 py-1 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                isDirty &&
                                !isActive &&
                                !window.confirm(
                                  'You have unsaved changes in the current diagram. Discard them and switch?',
                                )
                              ) {
                                return;
                              }
                              onSelectDiagram(item.id);
                              onClose();
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-2">
                              <span className="truncate text-xs font-semibold text-foreground">
                                {item.name}
                              </span>
                              {isActive ? (
                                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                                  Active
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {getEnvironmentDisplay(item.environment ?? 'unspecified')} •{' '}
                              {item.node_count} nodes • {item.edge_count} edges
                              {item.environment_review_required ? ' • Review needed' : ''}
                            </p>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Rename ${item.name}`}
                              onClick={() => {
                                setRenamingId(item.id);
                                setRenameValue(item.name);
                              }}
                              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="rounded p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      )}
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
