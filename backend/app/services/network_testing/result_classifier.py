from __future__ import annotations

import errno
import ipaddress
import socket
from dataclasses import dataclass
from typing import Literal

TestResultLiteral = Literal["success", "failed", "error", "cancelled"]

# Windows WinSock error constants for consistent cross-platform classification
WSAECONNREFUSED = 10061
WSAETIMEDOUT = 10060
WSAENETUNREACH = 10051
WSAEHOSTUNREACH = 10065
WSAEHOSTDOWN = 10064
WSAEACCES = 10013


@dataclass(slots=True)
class TestOutcome:
    """Normalized outcome produced by Local ICMP or TCP execution services."""

    result: TestResultLiteral
    response_time_ms: float | None = None
    packet_loss_percent: float | None = None
    attempts: int | None = None
    error_code: str | None = None
    error_message: str | None = None


class TargetValidationError(ValueError):
    """Raised when a target IP or port fails validation or configured network policy."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def validate_target_ip(
    raw_ip: str,
    *,
    allow_public_ips: bool = True,
) -> ipaddress.IPv4Address | ipaddress.IPv6Address:
    """Validate and normalize an IPv4 or IPv6 address against safety and policy rules."""
    cleaned = raw_ip.strip()
    if not cleaned:
        raise TargetValidationError("INVALID_IP", "Target IP address is required.")

    try:
        parsed = ipaddress.ip_address(cleaned)
    except ValueError as exc:
        raise TargetValidationError(
            "INVALID_IP",
            "Target must be a valid IPv4 or IPv6 address.",
        ) from exc

    if parsed.is_unspecified or parsed.is_multicast:
        raise TargetValidationError(
            "INVALID_IP",
            "Unspecified or multicast IP addresses cannot be tested.",
        )

    if not allow_public_ips and parsed.is_global:
        raise TargetValidationError(
            "PUBLIC_TARGET_PROHIBITED",
            "Testing public IP addresses is disabled by the configured testing policy.",
        )

    return parsed


def classify_socket_errno(
    err_no: int,
    timeout_seconds: float,
) -> tuple[TestResultLiteral, str, str]:
    """Classify a POSIX or Windows socket error number into a user-safe outcome."""
    if err_no in (errno.ECONNREFUSED, WSAECONNREFUSED):
        return (
            "failed",
            "CONNECTION_REFUSED",
            "Connection refused: The target actively rejected the TCP connection.",
        )
    if err_no in (errno.ETIMEDOUT, WSAETIMEDOUT):
        return (
            "failed",
            "TIMEOUT",
            f"Timeout: No successful TCP connection was established within {timeout_seconds:g}s.",
        )
    if err_no in (errno.ENETUNREACH, WSAENETUNREACH):
        return (
            "failed",
            "NETWORK_UNREACHABLE",
            "Network unreachable: The operating system reported that the destination network could not be reached.",
        )
    if err_no in (errno.EHOSTUNREACH, errno.EHOSTDOWN, WSAEHOSTUNREACH, WSAEHOSTDOWN):
        return (
            "failed",
            "HOST_UNREACHABLE",
            "Host unreachable: The operating system reported that the target host could not be reached.",
        )
    if err_no in (errno.EACCES, errno.EPERM, WSAEACCES):
        return (
            "error",
            "PERMISSION_ERROR",
            "Execution error: InfraFlow lacked operating system permission to open the test socket.",
        )
    return (
        "error",
        "EXECUTION_ERROR",
        "Execution error: InfraFlow could not execute the TCP test correctly.",
    )


def classify_tcp_exception(
    exc: BaseException,
    timeout_seconds: float,
) -> tuple[TestResultLiteral, str, str]:
    """Classify an exception raised during a TCP socket connection attempt."""
    if isinstance(exc, (TimeoutError, socket.timeout)):
        return (
            "failed",
            "TIMEOUT",
            f"Timeout: No successful TCP connection was established within {timeout_seconds:g}s.",
        )
    if isinstance(exc, ConnectionRefusedError):
        return (
            "failed",
            "CONNECTION_REFUSED",
            "Connection refused: The target actively rejected the TCP connection.",
        )
    if isinstance(exc, PermissionError):
        return (
            "error",
            "PERMISSION_ERROR",
            "Execution error: InfraFlow lacked operating system permission to open the test socket.",
        )
    if isinstance(exc, OSError):
        err_no = exc.errno or getattr(exc, "winerror", None)
        if isinstance(err_no, int):
            return classify_socket_errno(err_no, timeout_seconds)
    return (
        "error",
        "EXECUTION_ERROR",
        "Execution error: InfraFlow could not execute the TCP test correctly.",
    )
