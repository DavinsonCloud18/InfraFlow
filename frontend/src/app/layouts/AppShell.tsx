import type { PropsWithChildren, ReactNode } from 'react';
import {
  Activity,
  ChevronRight,
  Database,
  Layers,
  LayoutDashboard,
  Link2,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { isDarkThemeActive, usePreferencesStore } from '@/stores/usePreferencesStore';
import { cn } from '@/utils/cn';

export type AppView =
  | 'dashboard'
  | 'topology'
  | 'inventory'
  | 'zones'
  | 'connections'
  | 'testing'
  | 'discovery'
  | 'settings';

interface AppShellProps extends PropsWithChildren {
  appVersion: string;
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  onOpenGlobalSearch: () => void;
  contextualAction?: ReactNode;
  connectionStatusBadge: ReactNode;
}

const NAV_ITEMS: {
  id: AppView;
  label: string;
  pageTitle: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', pageTitle: 'Operational Dashboard', icon: LayoutDashboard },
  { id: 'topology', label: 'Topology Designer', pageTitle: 'Topology Designer', icon: Network },
  { id: 'inventory', label: 'Inventory', pageTitle: 'Infrastructure Inventory', icon: Database },
  { id: 'zones', label: 'Zones', pageTitle: 'Network Zones', icon: Layers },
  { id: 'connections', label: 'Connections', pageTitle: 'Documented Connections', icon: Link2 },
  { id: 'testing', label: 'Network Testing', pageTitle: 'Network Connectivity Testing', icon: Activity },
  { id: 'discovery', label: 'Discovery', pageTitle: 'Infrastructure Discovery', icon: Radar },
  { id: 'settings', label: 'Settings', pageTitle: 'Application Settings', icon: Settings },
];

export function AppShell({
  appVersion,
  activeView,
  onChangeView,
  onOpenGlobalSearch,
  contextualAction,
  connectionStatusBadge,
  children,
}: AppShellProps) {
  const sidebarCollapsed = usePreferencesStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = usePreferencesStore((s) => s.toggleSidebarCollapsed);
  const theme = usePreferencesStore((s) => s.theme);
  const toggleNightMode = usePreferencesStore((s) => s.toggleNightMode);
  const isNightMode = isDarkThemeActive(theme);

  const activeNav = NAV_ITEMS.find((item) => item.id === activeView) ?? NAV_ITEMS[0];

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* Collapsible Left Sidebar */}
      <aside
        aria-label="Primary sidebar"
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={cn(
          'flex shrink-0 flex-col border-r border-border bg-card transition-[width] duration-150',
          sidebarCollapsed ? 'w-14' : 'w-56',
        )}
      >
        <div className="flex h-12 items-center justify-between border-b border-border px-3">
          <button
            type="button"
            onClick={() => onChangeView('dashboard')}
            className="flex min-w-0 items-center gap-2 text-left"
            title="InfraFlow Dashboard"
          >
            <Layers className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            {!sidebarCollapsed ? (
              <span className="truncate text-sm font-semibold tracking-tight text-foreground">
                InfraFlow
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 overflow-y-auto p-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={sidebarCollapsed ? item.label : undefined}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors',
                  sidebarCollapsed ? 'justify-center px-0' : '',
                  isActive
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                {!sidebarCollapsed ? <span className="truncate">{item.label}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border p-2.5 text-center">
          <Badge variant="secondary">v{appVersion}</Badge>
        </div>
      </aside>

      {/* Main Column: Global Header + Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
          {/* Breadcrumb & Active Module Title */}
          <div className="flex min-w-0 items-center gap-1.5 text-xs">
            <span className="hidden text-muted-foreground sm:inline">InfraFlow</span>
            <ChevronRight
              className="hidden h-3.5 w-3.5 text-muted-foreground sm:inline"
              aria-hidden="true"
            />
            <span className="truncate font-semibold text-foreground">{activeNav.pageTitle}</span>
          </div>

          {/* Global Search, Contextual Quick Action, Settings & Backend Health */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              aria-label="Open global search"
              className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-xs text-muted-foreground hover:border-blue-300 hover:text-foreground"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Search infrastructure...</span>
              <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                Ctrl+K
              </kbd>
            </button>

            {contextualAction ? <div className="hidden sm:block">{contextualAction}</div> : null}

            <button
              type="button"
              onClick={toggleNightMode}
              data-testid="night-mode-toggle"
              aria-label={isNightMode ? 'Switch to light mode' : 'Switch to night mode'}
              title={isNightMode ? 'Switch to Light Mode' : 'Switch to Night Mode'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground"
            >
              {isNightMode ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onChangeView('settings')}
              aria-label="Open application settings"
              title="Application Settings"
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors',
                activeView === 'settings'
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground',
              )}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>

            {connectionStatusBadge}
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
