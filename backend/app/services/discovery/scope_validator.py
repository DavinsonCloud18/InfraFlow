from __future__ import annotations

import ipaddress
import re
from dataclasses import dataclass
from typing import Sequence

_TOKEN_SPLIT_RE = re.compile(r"[\s,;]+")


class DiscoveryScopeValidationError(ValueError):
    """Raised when discovery target scope, methods, or ports violate safety limits."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(slots=True)
class ValidatedDiscoveryScope:
    """Validated, bounded, deduplicated target list and operation estimates."""

    resolved_targets: list[str]
    discovery_methods: list[str]
    selected_ports: list[int]
    target_count: int
    estimated_max_operations: int
    warnings: list[str]


def validate_discovery_scope(
    *,
    raw_target_scope: str,
    discovery_methods: Sequence[str],
    selected_ports: Sequence[int],
    max_targets: int,
    max_ports: int,
    allow_public_ips: bool,
) -> ValidatedDiscoveryScope:
    """Strictly validate individual IPs and explicit CIDR ranges against configured bounds."""
    tokens = [tok.strip() for tok in _TOKEN_SPLIT_RE.split(raw_target_scope.strip()) if tok.strip()]
    if not tokens:
        raise DiscoveryScopeValidationError(
            "EMPTY_TARGET_SCOPE",
            "Specify at least one valid IPv4/IPv6 address or CIDR range.",
        )

    methods_norm = list(dict.fromkeys(m.strip().lower() for m in discovery_methods if m.strip()))
    valid_methods = {"icmp", "tcp"}
    if not methods_norm or any(m not in valid_methods for m in methods_norm):
        raise DiscoveryScopeValidationError(
            "INVALID_DISCOVERY_METHODS",
            "Select at least one supported discovery method: ICMP and/or TCP.",
        )

    ports_norm: list[int] = []
    if "tcp" in methods_norm:
        seen_ports: set[int] = set()
        for p in selected_ports:
            if not isinstance(p, int) or p < 1 or p > 65535:
                raise DiscoveryScopeValidationError(
                    "INVALID_PORT",
                    f"TCP port {p!r} is invalid. Ports must be integers between 1 and 65535.",
                )
            if p not in seen_ports:
                seen_ports.add(p)
                ports_norm.append(p)
        if not ports_norm:
            raise DiscoveryScopeValidationError(
                "TCP_PORTS_REQUIRED",
                "Select at least one TCP port when TCP port discovery is enabled.",
            )
        if len(ports_norm) > max_ports:
            raise DiscoveryScopeValidationError(
                "PORT_LIMIT_EXCEEDED",
                f"Selected {len(ports_norm)} TCP ports, exceeding the configured limit of {max_ports} ports per target.",
            )
    else:
        ports_norm = []

    resolved: list[str] = []
    seen_ips: set[str] = set()
    warnings: list[str] = []

    for token in tokens:
        if "/" in token:
            try:
                net = ipaddress.ip_network(token, strict=False)
            except ValueError as exc:
                raise DiscoveryScopeValidationError(
                    "INVALID_CIDR",
                    f"'{token}' is not a valid IPv4 or IPv6 CIDR range.",
                ) from exc

            # Check total size BEFORE iterating to prevent oversized CIDR DoS
            if net.version == 4 and net.prefixlen < 31:
                candidate_count = max(0, net.num_addresses - 2)
            else:
                candidate_count = net.num_addresses

            if candidate_count == 0:
                raise DiscoveryScopeValidationError(
                    "EMPTY_CIDR",
                    f"CIDR range '{token}' contains no usable host addresses.",
                )
            if candidate_count > max_targets or len(resolved) + candidate_count > max_targets:
                raise DiscoveryScopeValidationError(
                    "TARGET_SCOPE_LIMIT_EXCEEDED",
                    f"Target scope '{token}' ({candidate_count} hosts) exceeds the configured limit of {max_targets} targets per discovery session.",
                )

            if net.is_unspecified or net.is_multicast:
                raise DiscoveryScopeValidationError(
                    "PROHIBITED_TARGET_SCOPE",
                    f"Unspecified or multicast range '{token}' is not permitted for discovery.",
                )
            if not allow_public_ips and net.is_global:
                raise DiscoveryScopeValidationError(
                    "PUBLIC_TARGET_PROHIBITED",
                    f"Public CIDR range '{token}' is prohibited by the configured discovery policy (private/internal/loopback targets only).",
                )

            addr_iter = (
                net.hosts() if (net.version == 4 and net.prefixlen < 31) else iter(net)
            )
            for addr in addr_iter:
                addr_str = str(addr)
                if addr_str not in seen_ips:
                    seen_ips.add(addr_str)
                    resolved.append(addr_str)
        else:
            try:
                addr = ipaddress.ip_address(token)
            except ValueError as exc:
                raise DiscoveryScopeValidationError(
                    "INVALID_IP",
                    f"'{token}' is not a valid IPv4 or IPv6 address.",
                ) from exc

            if addr.is_unspecified or addr.is_multicast:
                raise DiscoveryScopeValidationError(
                    "PROHIBITED_TARGET_SCOPE",
                    f"Unspecified or multicast address '{token}' is not permitted for discovery.",
                )
            if not allow_public_ips and addr.is_global:
                raise DiscoveryScopeValidationError(
                    "PUBLIC_TARGET_PROHIBITED",
                    f"Public IP '{token}' is prohibited by the configured discovery policy (private/internal/loopback targets only).",
                )

            addr_str = str(addr)
            if addr_str not in seen_ips:
                if len(resolved) + 1 > max_targets:
                    raise DiscoveryScopeValidationError(
                        "TARGET_SCOPE_LIMIT_EXCEEDED",
                        f"Total targets exceed the configured limit of {max_targets} targets per discovery session.",
                    )
                seen_ips.add(addr_str)
                resolved.append(addr_str)

    ops_per_target = (1 if "icmp" in methods_norm else 0) + (
        len(ports_norm) if "tcp" in methods_norm else 0
    )
    estimated_max_ops = len(resolved) * ops_per_target

    if estimated_max_ops >= 100:
        warnings.append(
            f"This session will execute up to {estimated_max_ops} probes across {len(resolved)} target(s). "
            "Confirm you are authorized to probe this network segment."
        )

    return ValidatedDiscoveryScope(
        resolved_targets=resolved,
        discovery_methods=methods_norm,
        selected_ports=ports_norm,
        target_count=len(resolved),
        estimated_max_operations=estimated_max_ops,
        warnings=warnings,
    )
