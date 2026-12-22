from __future__ import annotations

import ipaddress
import os
import platform
import re
import shutil
import subprocess
import time

from app.services.network_testing.execution_manager import ActiveTestHandle
from app.services.network_testing.result_classifier import (
    TargetValidationError,
    TestOutcome,
    validate_target_ip,
)

_WINDOWS_LOSS_RE = re.compile(r"\((\d+(?:\.\d+)?)%\s+loss\)", re.IGNORECASE)
_WINDOWS_AVG_RE = re.compile(r"Average\s*=\s*(\d+(?:\.\d+)?)\s*ms", re.IGNORECASE)
_WINDOWS_RECEIVED_RE = re.compile(r"Received\s*=\s*(\d+)", re.IGNORECASE)
_REPLY_TIME_RE = re.compile(r"time\s*([<=])\s*(\d+(?:\.\d+)?)\s*ms", re.IGNORECASE)
_POSIX_LOSS_RE = re.compile(r"(\d+(?:\.\d+)?)%\s+packet\s+loss", re.IGNORECASE)
_POSIX_RTT_RE = re.compile(
    r"(?:rtt|round-trip)\s+min/avg/max(?:/[a-z]+)?\s*=\s*[\d.]+/([\d.]+)/",
    re.IGNORECASE,
)


def resolve_ping_executable() -> str | None:
    """Locate the OS-native ping executable without trusting user input."""
    found = shutil.which("ping")
    if found:
        return found
    if platform.system().lower() == "windows":
        system_root = os.environ.get("SystemRoot", r"C:\Windows")
        candidate = os.path.join(system_root, "System32", "PING.EXE")
        if os.path.isfile(candidate):
            return candidate
    return None


def build_ping_command(
    ping_executable: str,
    parsed_ip: ipaddress.IPv4Address | ipaddress.IPv6Address,
    *,
    attempts: int,
    timeout_per_attempt_seconds: float,
    os_name: str | None = None,
) -> list[str]:
    """Construct a strict argument list (never shell=True) for native ping execution."""
    system = (os_name or platform.system()).lower()
    target = str(parsed_ip)

    if system == "windows":
        timeout_ms = max(100, int(round(timeout_per_attempt_seconds * 1000)))
        version_flag = "-6" if parsed_ip.version == 6 else "-4"
        return [ping_executable, version_flag, "-n", str(attempts), "-w", str(timeout_ms), target]

    # POSIX adapter (Linux / macOS) for portability
    timeout_sec = max(1, int(round(timeout_per_attempt_seconds)))
    args = [ping_executable]
    if parsed_ip.version == 6:
        args.append("-6")
    args.extend(["-c", str(attempts), "-W", str(timeout_sec), target])
    return args


def parse_ping_output(
    stdout: str,
    stderr: str,
    *,
    return_code: int,
    attempts: int,
) -> TestOutcome:
    """Parse native Windows/POSIX ping output into a normalized TestOutcome."""
    combined = f"{stdout}\n{stderr}".strip()

    loss_percent: float | None = None
    win_loss = _WINDOWS_LOSS_RE.search(combined)
    posix_loss = _POSIX_LOSS_RE.search(combined)
    if win_loss:
        loss_percent = float(win_loss.group(1))
    elif posix_loss:
        loss_percent = float(posix_loss.group(1))

    avg_ms: float | None = None
    win_avg = _WINDOWS_AVG_RE.search(combined)
    posix_rtt = _POSIX_RTT_RE.search(combined)
    if win_avg:
        avg_ms = float(win_avg.group(1))
    elif posix_rtt:
        avg_ms = float(posix_rtt.group(1))
    else:
        times = _REPLY_TIME_RE.findall(combined)
        if times:
            numeric = [0.5 if op == "<" else float(val) for op, val in times]
            avg_ms = round(sum(numeric) / len(numeric), 2)

    received_match = _WINDOWS_RECEIVED_RE.search(combined)
    received_count = int(received_match.group(1)) if received_match else None

    if received_count is not None:
        if received_count > 0:
            computed_loss = (
                loss_percent
                if loss_percent is not None
                else round(((attempts - received_count) / max(attempts, 1)) * 100.0, 2)
            )
            return TestOutcome(
                result="success",
                response_time_ms=avg_ms,
                packet_loss_percent=computed_loss,
                attempts=attempts,
            )
        return TestOutcome(
            result="failed",
            response_time_ms=None,
            packet_loss_percent=100.0,
            attempts=attempts,
            error_code="NO_ICMP_RESPONSE",
            error_message=(
                "No ICMP Response received within the configured test window. "
                "ICMP may be blocked by a firewall, filtered, or disabled on the target."
            ),
        )

    if loss_percent is not None:
        if loss_percent < 100.0:
            return TestOutcome(
                result="success",
                response_time_ms=avg_ms,
                packet_loss_percent=loss_percent,
                attempts=attempts,
            )
        return TestOutcome(
            result="failed",
            response_time_ms=None,
            packet_loss_percent=100.0,
            attempts=attempts,
            error_code="NO_ICMP_RESPONSE",
            error_message=(
                "No ICMP Response received within the configured test window. "
                "ICMP may be blocked by a firewall, filtered, or disabled on the target."
            ),
        )

    lowered = combined.lower()
    if return_code == 0 and ("reply from" in lowered or "bytes from" in lowered):
        return TestOutcome(
            result="success",
            response_time_ms=avg_ms,
            packet_loss_percent=0.0,
            attempts=attempts,
        )

    if any(
        phrase in lowered
        for phrase in (
            "request timed out",
            "destination host unreachable",
            "destination net unreachable",
            "transmit failed",
            "general failure",
            "100% loss",
            "100% packet loss",
        )
    ):
        error_code = (
            "HOST_UNREACHABLE"
            if "host unreachable" in lowered
            else "NETWORK_UNREACHABLE"
            if "net unreachable" in lowered
            else "NO_ICMP_RESPONSE"
        )
        return TestOutcome(
            result="failed",
            response_time_ms=None,
            packet_loss_percent=100.0,
            attempts=attempts,
            error_code=error_code,
            error_message=(
                "No ICMP Response received within the configured test window. "
                "ICMP may be blocked by a firewall, filtered, or disabled on the target."
            ),
        )

    return TestOutcome(
        result="error",
        attempts=attempts,
        error_code="EXECUTION_ERROR",
        error_message="Execution error: InfraFlow could not execute the ICMP ping test correctly.",
    )


def run_icmp_ping(
    target_ip: str,
    *,
    attempts: int = 4,
    timeout_per_attempt_seconds: float = 1.0,
    max_duration_seconds: float = 15.0,
    allow_public_ips: bool = True,
    handle: ActiveTestHandle | None = None,
) -> TestOutcome:
    """Execute an on-demand OS-native ICMP Ping test safely via subprocess (no shell=True)."""
    try:
        parsed_ip = validate_target_ip(target_ip, allow_public_ips=allow_public_ips)
    except TargetValidationError as exc:
        return TestOutcome(
            result="error",
            attempts=attempts,
            error_code=exc.code,
            error_message=exc.message,
        )

    if handle is not None and handle.is_cancelled():
        return TestOutcome(
            result="cancelled",
            attempts=attempts,
            error_code="CANCELLED",
            error_message="Test cancelled by user.",
        )

    ping_exe = resolve_ping_executable()
    if not ping_exe:
        return TestOutcome(
            result="error",
            attempts=attempts,
            error_code="PING_EXECUTABLE_MISSING",
            error_message="Execution error: Native ping executable was not found on the InfraFlow host.",
        )

    cmd = build_ping_command(
        ping_exe,
        parsed_ip,
        attempts=attempts,
        timeout_per_attempt_seconds=timeout_per_attempt_seconds,
    )

    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    proc: subprocess.Popen[str] | None = None
    start = time.perf_counter()
    deadline = start + max_duration_seconds

    try:
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            shell=False,
            creationflags=creationflags,
        )
        if handle is not None:
            handle.attach_process(proc)

        while proc.poll() is None:
            if handle is not None and handle.is_cancelled():
                _force_stop_process(proc)
                return TestOutcome(
                    result="cancelled",
                    attempts=attempts,
                    error_code="CANCELLED",
                    error_message="Test cancelled by user.",
                )

            if time.perf_counter() >= deadline:
                _force_stop_process(proc)
                return TestOutcome(
                    result="failed",
                    attempts=attempts,
                    packet_loss_percent=100.0,
                    error_code="TIMEOUT",
                    error_message=(
                        f"Timeout: ICMP ping exceeded the maximum duration of {max_duration_seconds:g}s."
                    ),
                )
            time.sleep(0.05)

        stdout, stderr = proc.communicate(timeout=1.0)
        if handle is not None and handle.is_cancelled():
            return TestOutcome(
                result="cancelled",
                attempts=attempts,
                error_code="CANCELLED",
                error_message="Test cancelled by user.",
            )

        return parse_ping_output(
            stdout or "",
            stderr or "",
            return_code=proc.returncode or 0,
            attempts=attempts,
        )
    except FileNotFoundError:
        return TestOutcome(
            result="error",
            attempts=attempts,
            error_code="PING_EXECUTABLE_MISSING",
            error_message="Execution error: Native ping executable was not found on the InfraFlow host.",
        )
    except PermissionError:
        return TestOutcome(
            result="error",
            attempts=attempts,
            error_code="PERMISSION_ERROR",
            error_message="Execution error: InfraFlow lacked permission to execute ping.",
        )
    except Exception:  # noqa: BLE001 - safe error classification without stack trace leak
        return TestOutcome(
            result="error",
            attempts=attempts,
            error_code="EXECUTION_ERROR",
            error_message="Execution error: InfraFlow could not execute the ICMP ping test correctly.",
        )
    finally:
        if handle is not None:
            handle.detach_process()
        if proc is not None and proc.poll() is None:
            _force_stop_process(proc)


def _force_stop_process(proc: subprocess.Popen[str]) -> None:
    try:
        proc.terminate()
        try:
            proc.wait(timeout=1.0)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=1.0)
    except OSError:
        pass
    finally:
        for stream in (proc.stdout, proc.stderr):
            if stream is not None:
                try:
                    stream.close()
                except OSError:
                    pass
