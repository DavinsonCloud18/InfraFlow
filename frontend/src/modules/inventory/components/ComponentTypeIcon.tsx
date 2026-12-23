import {
  Activity,
  ArrowLeftRight,
  Boxes,
  Cpu,
  Database,
  Flame,
  Globe,
  HardDrive,
  Layers,
  Network,
  Router,
  Server,
  Shield,
  Zap,
} from 'lucide-react';
import { COMPONENT_TYPES } from '@/modules/inventory/constants';
import type { ComponentType } from '@/modules/inventory/types';

interface ComponentTypeIconProps {
  type: ComponentType;
  className?: string;
}

export function ComponentTypeIcon({ type, className = 'h-4 w-4 shrink-0' }: ComponentTypeIconProps) {
  const color = COMPONENT_TYPES[type]?.accentColor ?? '#475569';
  const props = { className, style: { color }, 'aria-hidden': true as const };

  switch (type) {
    case 'physical_machine':
      return <Cpu {...props} />;
    case 'virtual_machine':
      return <Layers {...props} />;
    case 'application_server':
      return <Server {...props} />;
    case 'web_server':
      return <Globe {...props} />;
    case 'database_server':
      return <Database {...props} />;
    case 'load_balancer':
      return <ArrowLeftRight {...props} />;
    case 'firewall':
      return <Shield {...props} />;
    case 'router':
      return <Router {...props} />;
    case 'switch':
      return <Network {...props} />;
    case 'reverse_proxy':
      return <Flame {...props} />;
    case 'cache_server':
      return <Zap {...props} />;
    case 'monitoring_server':
      return <Activity {...props} />;
    case 'external_service':
      return <HardDrive {...props} />;
    case 'custom':
      return <Boxes {...props} />;
  }
}
