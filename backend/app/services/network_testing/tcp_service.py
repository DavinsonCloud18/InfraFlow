from __future__ import annotations

import errno
import select
import socket
import time

from app.services.network_testing.execution_manager import ActiveTestHandle
from app.services.network_testing.result_classifier import (
    TargetValidationError,
    TestOutcome,
    classify_socket_errno,
    classify_tcp_exception,
    validate_target_ip,
)

# Non-blocking connect in-progress error codes (POSIX + Windows)
_IN_PROGRESS_ERRNOS = {
    errno.EINPROGRESS,
    errno.EWOULDBLOCK,
    errno.EALREADY,
    10035,  # WSAEWOULDBLOCK
    10036,  # WSAEINPROGRESS
    10037,  # WSAEALREADY
}


def run_tcp_connect(
    target_ip: str,
    port: int,
    *,
    timeout_seconds: float = 3.0,
    allow_public_ips: bool = True,
    handle: ActiveTestHandle | None = None,
) -> TestOutcome:
    """Execute a bounded TCP handshake check using Python's standard socket library."""
    try:
        parsed_ip = validate_target_ip(target_ip, allow_public_ips=allow_public_ips)
    except TargetValidationError as exc:
        return TestOutcome(
            result="error",
            attempts=1,
            error_code=exc.code,
            error_message=exc.message,
        )

    if not isinstance(port, int) or port < 1 or port > 65535:
        return TestOutcome(
            result="error",
            attempts=1,
            error_code="INVALID_PORT",
            error_message="TCP port must be an integer between 1 and 65535.",
        )

    if handle is not None and handle.is_cancelled():
        return TestOutcome(
            result="cancelled",
            attempts=1,
            error_code="CANCELLED",
            error_message="Test cancelled by user.",
        )

    family = socket.AF_INET6 if parsed_ip.version == 6 else socket.AF_INET
    addr = (str(parsed_ip), port, 0, 0) if family == socket.AF_INET6 else (str(parsed_ip), port)

    sock: socket.socket | None = None
    start = time.perf_counter()
    deadline = start + timeout_seconds

    try:
        sock = socket.socket(family, socket.SOCK_STREAM)
        sock.setblocking(False)
        err = sock.connect_ex(addr)

        if err == 0:
            elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
            return TestOutcome(result="success", response_time_ms=elapsed_ms, attempts=1)

        if err not in _IN_PROGRESS_ERRNOS:
            result_state, code, msg = classify_socket_errno(err, timeout_seconds)
            return TestOutcome(result=result_state, attempts=1, error_code=code, error_message=msg)

        while True:
            if handle is not None and handle.is_cancelled():
                return TestOutcome(
                    result="cancelled",
                    attempts=1,
                    error_code="CANCELLED",
                    error_message="Test cancelled by user.",
                )

            remaining = deadline - time.perf_counter()
            if remaining <= 0:
                return TestOutcome(
                    result="failed",
                    attempts=1,
                    error_code="TIMEOUT",
                    error_message=(
                        f"Timeout: No successful TCP connection was established within {timeout_seconds:g}s."
                    ),
                )

            slice_timeout = min(0.05, remaining)
            _, writable, exceptional = select.select([], [sock], [sock], slice_timeout)
            if not writable and not exceptional:
                continue

            so_error = sock.getsockopt(socket.SOL_SOCKET, socket.SO_ERROR)
            if so_error == 0 and writable:
                elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
                return TestOutcome(result="success", response_time_ms=elapsed_ms, attempts=1)

            result_state, code, msg = classify_socket_errno(so_error, timeout_seconds)
            return TestOutcome(result=result_state, attempts=1, error_code=code, error_message=msg)

    except Exception as exc:  # noqa: BLE001 - classified into user-safe outcome
        result_state, code, msg = classify_tcp_exception(exc, timeout_seconds)
        return TestOutcome(result=result_state, attempts=1, error_code=code, error_message=msg)
    finally:
        if sock is not None:
            try:
                sock.close()
            except OSError:
                pass
