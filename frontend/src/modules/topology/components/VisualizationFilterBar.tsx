import { useMemo } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { ConnectionProtocol } from '@/modules/connections/types';
import { COMPONENT_TYPE_LIST, ENVIRONMENT_OPTIONS } from '@/modules/inventory/constants';
import type { ComponentType, EnvironmentType } from '@/modules/inventory/types';
import type { ExecutionMethod } from '@/modules/testing/types';
import type { TestingStatusFilter } from '@/modules/topology/types';
import { countActiveFilters } from '@/modules/topology/utils/visualization';
import { useTopologyStore } from '@/stores';

interface VisualizationFilterBarProps {
  onClose: () => void;
}

export function VisualizationFilterBar({ onClose }: VisualizationFilterBarProps) {
  const mode = useTopologyStore((s) => s.visualizationMode);
  const filters = useTopologyStore((s) => s.visualizationFilters);
  const diagramZones = useTopologyStore((s) => s.diagramZones);
  const nodes = useTopologyStore((s) => s.nodes);

  const updateInfrastructureFilters = useTopologyStore((s) => s.updateInfrastructureFilters);
  const updateNetworkFlowFilters = useTopologyStore((s) => s.updateNetworkFlowFilters);
  const updateTestingFilters = useTopologyStore((s) => s.updateTestingFilters);
  const resetActiveModeFilters = useTopologyStore((s) => s.resetActiveModeFilters);

  const activeCount = countActiveFilters(mode, filters);

  // Collect available Zones and Components currently represented on the diagram for contextual filtering
  const zoneOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const dz of diagramZones) {
      if (dz.linkedZone) map.set(dz.zoneId, dz.linkedZone.name);
    }
    for (const node of nodes) {
      if (node.linkedComponent?.zone_id && node.linkedComponent.zone_name) {
        map.set(node.linkedComponent.zone_id, node.linkedComponent.zone_name);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [diagramZones, nodes]);

  const componentOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of nodes) {
      if (node.linkedComponent) {
        map.set(node.linkedComponent.id, node.linkedComponent.name);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [nodes]);

  const modeLabel =
    mode === 'infrastructure'
      ? 'Infrastructure View Filters'
      : mode === 'network_flow'
        ? 'Network Flow Filters'
        : 'Testing View Filters';

  return (
    <div
      data-testid="visualization-filter-bar"
      className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-3 py-2 text-xs"
    >
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {modeLabel}:
      </span>

      {mode === 'infrastructure' ? (
        <>
          <select
            aria-label="Filter by component type"
            value={filters.infrastructure.componentType}
            onChange={(e) =>
              updateInfrastructureFilters({
                componentType: e.target.value as ComponentType | '',
              })
            }
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">All Types</option>
            {COMPONENT_TYPE_LIST.map((ct) => (
              <option key={ct.value} value={ct.value}>
                {ct.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by environment"
            value={filters.infrastructure.environment}
            onChange={(e) =>
              updateInfrastructureFilters({
                environment: e.target.value as EnvironmentType | '',
              })
            }
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">All Environments</option>
            {ENVIRONMENT_OPTIONS.map((env) => (
              <option key={env.value} value={env.value}>
                {env.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by zone"
            value={filters.infrastructure.zoneId}
            onChange={(e) => updateInfrastructureFilters({ zoneId: e.target.value })}
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">All Zones</option>
            {zoneOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by infrastructure status"
            value={filters.infrastructure.status}
            onChange={(e) =>
              updateInfrastructureFilters({
                status: e.target.value as 'all' | 'active' | 'archived',
              })
            }
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="archived">Archived Only</option>
          </select>
        </>
      ) : mode === 'network_flow' ? (
        <>
          <select
            aria-label="Filter flow by protocol"
            value={filters.network_flow.protocol}
            onChange={(e) =>
              updateNetworkFlowFilters({
                protocol: e.target.value as ConnectionProtocol | '',
              })
            }
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">All Protocols</option>
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
            <option value="icmp">ICMP</option>
            <option value="other">Other</option>
          </select>

          <input
            type="text"
            aria-label="Filter flow by port"
            placeholder="Port (e.g. 5432)"
            value={filters.network_flow.port}
            onChange={(e) => updateNetworkFlowFilters({ port: e.target.value })}
            className="h-7 w-28 rounded-md border border-border bg-card px-2 font-mono text-xs"
          />

          <select
            aria-label="Filter flow by source component"
            value={filters.network_flow.sourceComponentId}
            onChange={(e) => updateNetworkFlowFilters({ sourceComponentId: e.target.value })}
            className="h-7 max-w-[160px] rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">Any Source</option>
            {componentOptions.map(([id, name]) => (
              <option key={id} value={id}>
                From: {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter flow by destination component"
            value={filters.network_flow.destinationComponentId}
            onChange={(e) => updateNetworkFlowFilters({ destinationComponentId: e.target.value })}
            className="h-7 max-w-[160px] rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">Any Destination</option>
            {componentOptions.map(([id, name]) => (
              <option key={id} value={id}>
                To: {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter flow by source zone"
            value={filters.network_flow.sourceZoneId}
            onChange={(e) => updateNetworkFlowFilters({ sourceZoneId: e.target.value })}
            className="h-7 max-w-[150px] rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">Any Source Zone</option>
            {zoneOptions.map(([id, name]) => (
              <option key={id} value={id}>
                Src Zone: {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter flow by destination zone"
            value={filters.network_flow.destinationZoneId}
            onChange={(e) => updateNetworkFlowFilters({ destinationZoneId: e.target.value })}
            className="h-7 max-w-[150px] rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">Any Dest Zone</option>
            {zoneOptions.map(([id, name]) => (
              <option key={id} value={id}>
                Dst Zone: {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter flow by environment"
            value={filters.network_flow.environment}
            onChange={(e) =>
              updateNetworkFlowFilters({
                environment: e.target.value as EnvironmentType | '',
              })
            }
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">All Environments</option>
            {ENVIRONMENT_OPTIONS.map((env) => (
              <option key={env.value} value={env.value}>
                {env.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter flow by connection status"
            value={filters.network_flow.status}
            onChange={(e) =>
              updateNetworkFlowFilters({
                status: e.target.value as 'all' | 'active' | 'archived',
              })
            }
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="archived">Archived Only</option>
          </select>
        </>
      ) : (
        <>
          <select
            aria-label="Filter testing view by status"
            value={filters.testing.status}
            onChange={(e) =>
              updateTestingFilters({ status: e.target.value as TestingStatusFilter })
            }
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="all">All Testing States</option>
            <option value="verified">Verified (All / Partial)</option>
            <option value="failed">Failed</option>
            <option value="untested">Untested</option>
            <option value="error_or_unknown">Error / Unknown</option>
            <option value="indirect">Indirect Observation</option>
          </select>

          <select
            aria-label="Filter testing view by execution method"
            value={filters.testing.executionMethod}
            onChange={(e) =>
              updateTestingFilters({
                executionMethod: e.target.value as ExecutionMethod | '',
              })
            }
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">All Methods</option>
            <option value="pam">PAM (Manual)</option>
            <option value="local">Local</option>
          </select>

          <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            From
            <input
              type="date"
              aria-label="Filter tested from date"
              value={filters.testing.dateFrom}
              onChange={(e) => updateTestingFilters({ dateFrom: e.target.value })}
              className="h-7 rounded-md border border-border bg-card px-2 text-xs text-foreground"
            />
          </label>

          <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            To
            <input
              type="date"
              aria-label="Filter tested to date"
              value={filters.testing.dateTo}
              onChange={(e) => updateTestingFilters({ dateTo: e.target.value })}
              className="h-7 rounded-md border border-border bg-card px-2 text-xs text-foreground"
            />
          </label>
        </>
      )}

      <div className="ml-auto flex items-center gap-1.5">
        {activeCount > 0 ? (
          <button
            type="button"
            onClick={resetActiveModeFilters}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground hover:bg-muted"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset Filters ({activeCount})
          </button>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close filter bar"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
