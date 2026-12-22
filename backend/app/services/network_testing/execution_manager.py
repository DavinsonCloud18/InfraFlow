from __future__ import annotations

import subprocess
import threading
from dataclasses import dataclass, field


@dataclass
class ActiveTestHandle:
    """Tracks an in-flight local network test for safe cancellation and cleanup."""

    test_id: str
    cancel_event: threading.Event = field(default_factory=threading.Event)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)
    _process: subprocess.Popen[str] | None = field(default=None, repr=False)

    def attach_process(self, proc: subprocess.Popen[str]) -> None:
        with self._lock:
            self._process = proc
            if self.cancel_event.is_set():
                self._terminate_process_locked()

    def detach_process(self) -> None:
        with self._lock:
            self._process = None

    def cancel(self) -> None:
        with self._lock:
            self.cancel_event.set()
            self._terminate_process_locked()

    def is_cancelled(self) -> bool:
        return self.cancel_event.is_set()

    def _terminate_process_locked(self) -> None:
        proc = self._process
        if proc is None or proc.poll() is not None:
            return
        try:
            proc.terminate()
        except OSError:
            pass


class ConcurrencyLimitError(RuntimeError):
    """Raised when the configured maximum concurrent local network tests are already running."""


class NetworkTestExecutionManager:
    """Bounds concurrent local network tests and coordinates safe in-flight cancellation."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._active: dict[str, ActiveTestHandle] = {}

    def acquire(self, test_id: str, *, max_concurrency: int) -> ActiveTestHandle:
        with self._lock:
            if len(self._active) >= max_concurrency:
                raise ConcurrencyLimitError(
                    f"Maximum concurrent network tests ({max_concurrency}) reached. Wait for a running test to finish."
                )
            if test_id in self._active:
                raise ConcurrencyLimitError("A network test with this ID is already running.")
            handle = ActiveTestHandle(test_id=test_id)
            self._active[test_id] = handle
            return handle

    def release(self, test_id: str) -> None:
        with self._lock:
            self._active.pop(test_id, None)

    def cancel(self, test_id: str) -> bool:
        with self._lock:
            handle = self._active.get(test_id)
        if handle is None:
            return False
        handle.cancel()
        return True

    def active_count(self) -> int:
        with self._lock:
            return len(self._active)


execution_manager = NetworkTestExecutionManager()
