import { useEffect } from 'react';
import { useTopologyStore } from '@/stores';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

interface UseTopologyShortcutsOptions {
  onSave: () => void;
  enabled: boolean;
}

/**
 * Standard desktop editing keyboard shortcuts (Phase 1 Section 14).
 * Ignores shortcuts while the user is typing inside input/textarea/select elements.
 */
export function useTopologyShortcuts({ onSave, enabled }: UseTopologyShortcutsOptions): void {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      // Ctrl+S works even when focusing fields inside properties panel
      if (mod && key === 's') {
        event.preventDefault();
        onSave();
        return;
      }

      if (isEditableElement(event.target)) {
        return;
      }

      const store = useTopologyStore.getState();

      if (mod && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        store.undo();
        return;
      }

      if ((mod && key === 'z' && event.shiftKey) || (mod && key === 'y')) {
        event.preventDefault();
        store.redo();
        return;
      }

      if (mod && key === 'a') {
        event.preventDefault();
        store.selectAll();
        return;
      }

      if (mod && key === 'c') {
        const hasTextSelection = Boolean(window.getSelection()?.toString());
        if (
          !hasTextSelection &&
          (store.selectedNodeIds.length > 0 || store.selectedAnnotationIds.length > 0)
        ) {
          event.preventDefault();
          store.copySelection();
        }
        return;
      }

      if (mod && key === 'v') {
        if (store.clipboard) {
          event.preventDefault();
          store.pasteClipboard();
        }
        return;
      }

      if (mod && key === 'd') {
        event.preventDefault();
        store.duplicateSelection();
        return;
      }

      if (mod && key === 'g' && !event.shiftKey) {
        event.preventDefault();
        store.groupSelectedNodes();
        return;
      }

      if (mod && key === 'g' && event.shiftKey) {
        event.preventDefault();
        store.ungroupSelectedNodes();
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (
          store.selectedNodeIds.length > 0 ||
          store.selectedEdgeIds.length > 0 ||
          store.selectedAnnotationIds.length > 0
        ) {
          event.preventDefault();
          store.requestDeleteSelection();
        }
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        if (store.pendingDeleteConfirmation) {
          store.dismissDeleteConfirmation();
        } else if (store.activeTool !== 'select') {
          store.setActiveTool('select');
        } else {
          store.clearSelection();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onSave]);
}
