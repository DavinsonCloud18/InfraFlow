"""On-demand, scope-limited Infrastructure Discovery execution primitives."""

from app.services.discovery.executor import DiscoveryExecutionCoordinator, discovery_executor
from app.services.discovery.scope_validator import (
    DiscoveryScopeValidationError,
    ValidatedDiscoveryScope,
    validate_discovery_scope,
)

__all__ = [
    "DiscoveryExecutionCoordinator",
    "DiscoveryScopeValidationError",
    "ValidatedDiscoveryScope",
    "discovery_executor",
    "validate_discovery_scope",
]
