import { create } from 'zustand';

interface ShellStoreState {
  isNavigationOpen: boolean;
  toggleNavigation: () => void;
}

/**
 * Minimal client-side layout shell state for Phase 0.
 * Feature-specific stores (e.g. topology canvas state) will be introduced in their respective phases.
 */
export const useShellStore = create<ShellStoreState>((set) => ({
  isNavigationOpen: true,
  toggleNavigation: () => set((state) => ({ isNavigationOpen: !state.isNavigationOpen })),
}));
