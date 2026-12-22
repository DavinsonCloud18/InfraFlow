import { create } from 'zustand';

export type ToastSeverity = 'success' | 'warning' | 'error' | 'info';

export interface ToastItem {
  id: string;
  severity: ToastSeverity;
  message: string;
  createdAt: number;
}

interface ToastStoreState {
  toasts: ToastItem[];
  pushToast: (severity: ToastSeverity, message: string, durationMs?: number) => void;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

export const useToastStore = create<ToastStoreState>((set, get) => ({
  toasts: [],

  pushToast: (severity, message, durationMs = 4500) => {
    const trimmed = message.trim();
    if (!trimmed) return;

    // Prevent duplicate identical active toasts (Phase 8 Section 7)
    const duplicate = get().toasts.find(
      (t) => t.severity === severity && t.message === trimmed,
    );
    if (duplicate) return;

    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, severity, message: trimmed, createdAt: Date.now() }],
    }));

    if (durationMs > 0) {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, durationMs);
    }
  },

  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

  clearToasts: () => set({ toasts: [] }),
}));
