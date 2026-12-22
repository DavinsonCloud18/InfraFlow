import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Plus, RefreshCw, XCircle } from 'lucide-react';
import { AppShell, type AppView } from '@/app/layouts/AppShell';
import { Badge } from '@/components/ui/badge';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { ConnectionsPage } from '@/modules/connections/pages/ConnectionsPage';
import { GlobalSearchModal } from '@/modules/dashboard/components/GlobalSearchModal';
import { DashboardPage } from '@/modules/dashboard/pages/DashboardPage';
import type { GlobalSearchResultItemDto } from '@/modules/dashboard/services/dashboardApi';
import { DiscoveryPage } from '@/modules/discovery/pages/DiscoveryPage';
import { InventoryPage } from '@/modules/inventory/pages/InventoryPage';
import { SettingsPage } from '@/modules/settings/pages/SettingsPage';
import { NetworkTestingPage } from '@/modules/testing/pages/NetworkTestingPage';
import { TopologyWorkspace } from '@/modules/topology/components/TopologyWorkspace';
import { ZonesPage } from '@/modules/zones/pages/ZonesPage';
import { fetchHealth } from '@/services/api/health';
import { applyThemePreference, usePreferencesStore } from '@/stores/usePreferencesStore';

const APP_VERSION = '0.1.0';

type ConnectionState = 'checking' | 'connected' | 'disconnected';

export function App() {
  const defaultLandingPage = usePreferencesStore((s) => s.defaultLandingPage);
  const theme = usePreferencesStore((s) => s.theme);

  const [activeView, setActiveView] = useState<AppView>(defaultLandingPage);
  const [targetDiagramId, setTargetDiagramId] = useState<string | null>(null);
  const [targetComponentId, setTargetComponentId] = useState<string | null>(null);
  const [targetConnectionId, setTargetConnectionId] = useState<string | null>(null);
  const [targetDiscoverySessionId, setTargetDiscoverySessionId] = useState<string | null>(null);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);

  // Apply persisted Light / Dark / System theme to document root & watch OS changes when in system mode
  useEffect(() => {
    applyThemePreference(theme);
    if (theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemePreference('system');
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [theme]);

  // Global Ctrl+K / Cmd+K shortcut for unified search
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const healthQuery = useQuery({
    queryKey: ['system', 'health'],
    queryFn: fetchHealth,
  });

  const connectionState: ConnectionState = healthQuery.isPending
    ? 'checking'
    : healthQuery.isError
      ? 'disconnected'
      : 'connected';

  const connectionStatusBadge =
    connectionState === 'checking' ? (
      <Badge variant="secondary">
        <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Checking
      </Badge>
    ) : connectionState === 'connected' ? (
      <Badge variant="success" title={healthQuery.data?.application}>
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Connected
      </Badge>
    ) : (
      <Badge variant="destructive">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Disconnected
      </Badge>
    );

  const openDiagram = (diagramId: string) => {
    setTargetDiagramId(diagramId);
    setActiveView('topology');
  };

  const openComponentDetail = (componentId: string) => {
    setTargetComponentId(componentId);
    setActiveView('inventory');
  };

  const openConnectionDetail = (connectionId: string) => {
    setTargetConnectionId(connectionId);
    setActiveView('connections');
  };

  const handleGlobalSearchSelect = (item: GlobalSearchResultItemDto) => {
    if (item.entity_type === 'diagram') {
      openDiagram(item.id);
    } else if (item.entity_type === 'component') {
      openComponentDetail(item.id);
    } else if (item.entity_type === 'connection') {
      openConnectionDetail(item.id);
    } else if (item.entity_type === 'zone') {
      setActiveView('zones');
    } else if (item.entity_type === 'discovery_session') {
      setTargetDiscoverySessionId(item.id);
      setActiveView('discovery');
    }
  };

  const contextualAction =
    activeView === 'dashboard' ? (
      <button
        type="button"
        onClick={() => setActiveView('topology')}
        className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Create Diagram
      </button>
    ) : activeView === 'topology' ? (
      <button
        type="button"
        onClick={() => setActiveView('inventory')}
        className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted"
      >
        Manage Inventory
      </button>
    ) : null;

  return (
    <>
      <AppShell
        appVersion={APP_VERSION}
        activeView={activeView}
        onChangeView={setActiveView}
        onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
        contextualAction={contextualAction}
        connectionStatusBadge={connectionStatusBadge}
      >
        {activeView === 'dashboard' ? (
          <DashboardPage
            onNavigateView={setActiveView}
            onOpenDiagram={openDiagram}
            onOpenComponent={openComponentDetail}
            onOpenConnection={openConnectionDetail}
          />
        ) : activeView === 'topology' ? (
          <TopologyWorkspace
            initialDiagramId={targetDiagramId}
            onOpenComponentDetail={openComponentDetail}
            onOpenConnectionDetail={openConnectionDetail}
          />
        ) : activeView === 'inventory' ? (
          <InventoryPage
            initialSelectedComponentId={targetComponentId}
            onClearInitialSelection={() => setTargetComponentId(null)}
            onOpenDiagram={openDiagram}
          />
        ) : activeView === 'zones' ? (
          <ZonesPage onOpenComponent={openComponentDetail} />
        ) : activeView === 'connections' ? (
          <ConnectionsPage
            initialConnectionId={targetConnectionId}
            onClearInitialSelection={() => setTargetConnectionId(null)}
            onOpenDiagram={openDiagram}
          />
        ) : activeView === 'testing' ? (
          <NetworkTestingPage />
        ) : activeView === 'discovery' ? (
          <DiscoveryPage
            initialSessionId={targetDiscoverySessionId}
            onClearInitialSelection={() => setTargetDiscoverySessionId(null)}
            onOpenComponent={openComponentDetail}
          />
        ) : (
          <SettingsPage />
        )}
      </AppShell>

      <GlobalSearchModal
        open={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
        onSelectResult={handleGlobalSearchSelect}
      />

      <ToastViewport />
    </>
  );
}

export default App;
