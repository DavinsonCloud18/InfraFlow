import { create } from 'zustand';
import type { ExportFormat, PdfPaperSize } from '@/modules/export/types';
import type { VisualizationMode } from '@/modules/topology/types';

export type ThemePreference = 'light' | 'dark' | 'system';
export type DateDisplayPreference = 'relative_and_local' | 'iso_utc';
export type LandingPagePreference =
  | 'dashboard'
  | 'topology'
  | 'inventory'
  | 'zones'
  | 'connections'
  | 'testing';

export interface AppPreferences {
  theme: ThemePreference;
  defaultLandingPage: LandingPagePreference;
  sidebarCollapsed: boolean;
  dateFormat: DateDisplayPreference;
  defaultVisualizationMode: VisualizationMode;
  defaultShowGrid: boolean;
  defaultShowMinimap: boolean;
  defaultExportFormat: ExportFormat;
  defaultExportPaperSize: PdfPaperSize;
  defaultHideIpsOnExport: boolean;
  defaultHideHostnamesOnExport: boolean;
}

const STORAGE_KEY = 'infraflow.preferences.v1';

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'light',
  defaultLandingPage: 'dashboard',
  sidebarCollapsed: false,
  dateFormat: 'relative_and_local',
  defaultVisualizationMode: 'infrastructure',
  defaultShowGrid: true,
  defaultShowMinimap: true,
  defaultExportFormat: 'png',
  defaultExportPaperSize: 'a4',
  defaultHideIpsOnExport: false,
  defaultHideHostnamesOnExport: false,
};

function loadSavedPreferences(): AppPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

function savePreferences(prefs: AppPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode errors safely
  }
}

export function isDarkThemeActive(theme: ThemePreference): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export function applyThemePreference(theme: ThemePreference): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', isDarkThemeActive(theme));
}

interface PreferencesStoreState extends AppPreferences {
  updatePreferences: (patch: Partial<AppPreferences>) => void;
  toggleNightMode: () => void;
  toggleSidebarCollapsed: () => void;
  resetPreferences: () => void;
}

const initialPrefs = loadSavedPreferences();

export const usePreferencesStore = create<PreferencesStoreState>((set, get) => ({
  ...initialPrefs,

  updatePreferences: (patch) => {
    const current = get();
    const next: AppPreferences = {
      theme: patch.theme ?? current.theme,
      defaultLandingPage: patch.defaultLandingPage ?? current.defaultLandingPage,
      sidebarCollapsed: patch.sidebarCollapsed ?? current.sidebarCollapsed,
      dateFormat: patch.dateFormat ?? current.dateFormat,
      defaultVisualizationMode:
        patch.defaultVisualizationMode ?? current.defaultVisualizationMode,
      defaultShowGrid: patch.defaultShowGrid ?? current.defaultShowGrid,
      defaultShowMinimap: patch.defaultShowMinimap ?? current.defaultShowMinimap,
      defaultExportFormat: patch.defaultExportFormat ?? current.defaultExportFormat,
      defaultExportPaperSize: patch.defaultExportPaperSize ?? current.defaultExportPaperSize,
      defaultHideIpsOnExport: patch.defaultHideIpsOnExport ?? current.defaultHideIpsOnExport,
      defaultHideHostnamesOnExport:
        patch.defaultHideHostnamesOnExport ?? current.defaultHideHostnamesOnExport,
    };
    savePreferences(next);
    applyThemePreference(next.theme);
    set(next);
  },

  toggleNightMode: () => {
    const currentlyDark = isDarkThemeActive(get().theme);
    get().updatePreferences({ theme: currentlyDark ? 'light' : 'dark' });
  },

  toggleSidebarCollapsed: () => {
    const nextCollapsed = !get().sidebarCollapsed;
    get().updatePreferences({ sidebarCollapsed: nextCollapsed });
  },

  resetPreferences: () => {
    savePreferences(DEFAULT_PREFERENCES);
    applyThemePreference(DEFAULT_PREFERENCES.theme);
    set({ ...DEFAULT_PREFERENCES });
  },
}));
