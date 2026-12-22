import type { ConnectionPortDto, ConnectionProtocol } from '@/modules/connections/types';

export const PROTOCOL_OPTIONS: { value: ConnectionProtocol; label: string }[] = [
  { value: 'tcp', label: 'TCP' },
  { value: 'udp', label: 'UDP' },
  { value: 'icmp', label: 'ICMP' },
  { value: 'other', label: 'Other' },
];

/**
 * Format compact, readable protocol/port labels for topology edges and tables (Phase 3 Section 4.5).
 * Examples: "TCP : 5432", "TCP : 5432, 6432", "TCP : 3 ports", "ICMP", "4 ports"
 */
export function formatConnectionPortsLabel(
  ports: Pick<ConnectionPortDto, 'protocol' | 'port'>[],
): string {
  if (ports.length === 0) return '';

  const protocols = Array.from(new Set(ports.map((p) => p.protocol)));

  if (protocols.length === 1) {
    const proto = protocols[0].toUpperCase();
    const numericPorts = ports
      .map((p) => p.port)
      .filter((port): port is number => port !== null);

    if (numericPorts.length === 0) {
      return proto;
    }
    if (numericPorts.length <= 2) {
      return `${proto} : ${numericPorts.join(', ')}`;
    }
    return `${proto} : ${numericPorts.length} ports`;
  }

  if (ports.length <= 2) {
    return ports
      .map((p) => (p.port !== null ? `${p.protocol.toUpperCase()} : ${p.port}` : p.protocol.toUpperCase()))
      .join(' | ');
  }

  return `${ports.length} ports`;
}
