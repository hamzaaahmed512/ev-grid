"""Reusable persistent IPC bridge to the internal C# NativeAOT DSA engine.

Uses a persistent child process running `DsaEngine --worker` with line-delimited
JSON (NDJSON) over stdin/stdout so FastAPI workflows avoid per-request process
startup overhead while keeping C# strictly internal (no HTTP server, no Docker).
"""

from __future__ import annotations

import json
import logging
import os
import queue
import shutil
import subprocess
import threading
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import settings
from app.dsa_bridge.engine_protocol import (
    DsaEngineError,
    DsaEngineTimeoutError,
    DsaEngineUnavailableError,
)

logger = logging.getLogger("app.dsa_bridge")

BACKEND_DIR = Path(__file__).resolve().parents[2]
DSA_PROJECT_DIR = BACKEND_DIR / "dsa-engine"


def resolve_engine_command() -> List[str]:
    """Locate the compiled C# DSA executable (NativeAOT or .NET build)."""
    configured = (os.getenv("DSA_ENGINE_PATH") or getattr(settings, "DSA_ENGINE_PATH", "") or "").strip()
    candidates: List[Path] = []

    if configured:
        candidates.append(Path(configured))

    if os.name == "nt":
        candidates.extend([
            BACKEND_DIR / "bin" / "DsaEngine.exe",
            BACKEND_DIR / "bin" / "dsa-engine.exe",
            DSA_PROJECT_DIR / "bin" / "Release" / "net10.0" / "DsaEngine.exe",
            DSA_PROJECT_DIR / "bin" / "Debug" / "net10.0" / "DsaEngine.exe",
            DSA_PROJECT_DIR / "bin" / "Release" / "net8.0" / "DsaEngine.exe",
            DSA_PROJECT_DIR / "bin" / "Debug" / "net8.0" / "DsaEngine.exe",
        ])
    else:
        candidates.extend([
            BACKEND_DIR / "bin" / "dsa-engine",
            BACKEND_DIR / "bin" / "DsaEngine",
            DSA_PROJECT_DIR / "bin" / "Release" / "net10.0" / "linux-x64" / "publish" / "DsaEngine",
            DSA_PROJECT_DIR / "bin" / "Release" / "net10.0" / "DsaEngine",
            DSA_PROJECT_DIR / "bin" / "Debug" / "net10.0" / "DsaEngine",
        ])

    for candidate in candidates:
        if candidate.is_file():
            return [str(candidate), "--worker"]

    # Check if a managed DLL exists alongside dotnet CLI
    dll_candidates = [
        DSA_PROJECT_DIR / "bin" / "Release" / "net10.0" / "DsaEngine.dll",
        DSA_PROJECT_DIR / "bin" / "Debug" / "net10.0" / "DsaEngine.dll",
    ]
    dotnet_bin = shutil.which("dotnet")
    if dotnet_bin:
        for dll in dll_candidates:
            if dll.is_file():
                return [dotnet_bin, str(dll), "--worker"]

    raise DsaEngineUnavailableError(
        "C# DSA engine executable not found. Checked DSA_ENGINE_PATH, backend/bin/, and backend/dsa-engine/bin/."
    )


class CSharpDsaEngine:
    """Thread-safe persistent worker wrapper around the C# DSA executable."""

    def __init__(self, timeout_seconds: Optional[float] = None) -> None:
        self._timeout = (
            timeout_seconds
            if timeout_seconds is not None
            else float(getattr(settings, "DSA_ENGINE_TIMEOUT_SECONDS", 5.0))
        )
        self._lock = threading.Lock()
        self._process: Optional[subprocess.Popen[str]] = None
        self._stdout_queue: Optional[queue.Queue[Optional[str]]] = None
        self._cmd: Optional[List[str]] = None

    def _start_process_locked(self) -> None:
        cmd = resolve_engine_command()
        self._cmd = cmd
        logger.info("Starting internal C# DSA worker: %s", " ".join(cmd))

        proc = subprocess.Popen(
            cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
            cwd=str(BACKEND_DIR),
        )
        out_q: queue.Queue[Optional[str]] = queue.Queue()

        def _read_stdout() -> None:
            assert proc.stdout is not None
            try:
                for line in proc.stdout:
                    out_q.put(line)
            finally:
                out_q.put(None)

        def _drain_stderr() -> None:
            assert proc.stderr is not None
            for line in proc.stderr:
                stripped = line.strip()
                if stripped:
                    logger.warning("C# DSA engine stderr: %s", stripped)

        threading.Thread(target=_read_stdout, name="dsa-engine-stdout", daemon=True).start()
        threading.Thread(target=_drain_stderr, name="dsa-engine-stderr", daemon=True).start()

        self._process = proc
        self._stdout_queue = out_q

    def _stop_process_locked(self) -> None:
        proc = self._process
        self._process = None
        self._stdout_queue = None
        if proc is None:
            return
        try:
            if proc.stdin and not proc.stdin.closed:
                proc.stdin.close()
        except Exception:
            pass
        try:
            proc.wait(timeout=1.5)
        except Exception:
            try:
                proc.kill()
                proc.wait(timeout=1.5)
            except Exception:
                pass

    def start(self) -> None:
        with self._lock:
            if self._process is None or self._process.poll() is not None:
                self._stop_process_locked()
                self._start_process_locked()

    def stop(self) -> None:
        with self._lock:
            self._stop_process_locked()

    def is_running(self) -> bool:
        with self._lock:
            return self._process is not None and self._process.poll() is None

    def execute(
        self,
        operation: str,
        payload: Optional[Dict[str, Any]] = None,
        *,
        timeout_seconds: Optional[float] = None,
    ) -> Dict[str, Any]:
        """Send a validated JSON operation to the persistent C# worker and parse its response."""
        req_id = uuid.uuid4().hex[:12]
        message: Dict[str, Any] = {"request_id": req_id, "operation": operation}
        if payload:
            message.update(payload)

        serialized = json.dumps(message, separators=(",", ":"))
        effective_timeout = timeout_seconds if timeout_seconds is not None else self._timeout

        with self._lock:
            if self._process is None or self._process.poll() is not None:
                self._stop_process_locked()
                self._start_process_locked()

            assert self._process is not None
            assert self._process.stdin is not None
            assert self._stdout_queue is not None

            try:
                self._process.stdin.write(serialized + "\n")
                self._process.stdin.flush()
            except OSError as exc:
                logger.warning("Failed writing to C# DSA worker (%s); restarting once.", exc)
                self._stop_process_locked()
                self._start_process_locked()
                assert self._process is not None and self._process.stdin is not None
                self._process.stdin.write(serialized + "\n")
                self._process.stdin.flush()

            try:
                raw_line = self._stdout_queue.get(timeout=effective_timeout)
            except queue.Empty as exc:
                logger.error("C# DSA worker timed out after %.2fs on operation '%s'; restarting worker.", effective_timeout, operation)
                self._stop_process_locked()
                raise DsaEngineTimeoutError(
                    f"C# DSA engine timed out after {effective_timeout}s for operation '{operation}'."
                ) from exc

            if raw_line is None:
                rc = self._process.poll()
                self._stop_process_locked()
                raise DsaEngineError(f"C# DSA worker exited unexpectedly (code={rc}) during '{operation}'.")

        try:
            response = json.loads(raw_line)
        except json.JSONDecodeError as exc:
            raise DsaEngineError(f"Invalid JSON returned by C# DSA engine: {raw_line!r}") from exc

        if not isinstance(response, dict):
            raise DsaEngineError(f"Unexpected non-object response from C# DSA engine: {response!r}")

        if not response.get("success", False):
            # Some operations (e.g. disconnected route) return structured failure with success=False
            # without being an engine crash; attach error message if needed, or raise for invalid requests.
            err_msg = response.get("error") or response.get("message") or "Unknown C# DSA engine error"
            if operation in {"calculate_route"} and response.get("is_road_network") is True and "unreachable" in str(err_msg).lower():
                return response
            raise DsaEngineError(err_msg)

        return response


_engine_singleton: Optional[CSharpDsaEngine] = None
_singleton_lock = threading.Lock()


def get_dsa_engine() -> CSharpDsaEngine:
    """Return the process-wide C# DSA engine client singleton."""
    global _engine_singleton
    with _singleton_lock:
        if _engine_singleton is None:
            _engine_singleton = CSharpDsaEngine()
        return _engine_singleton


def shutdown_dsa_engine() -> None:
    """Cleanly stop the process-wide C# DSA worker on FastAPI shutdown."""
    global _engine_singleton
    with _singleton_lock:
        if _engine_singleton is not None:
            _engine_singleton.stop()
            _engine_singleton = None
