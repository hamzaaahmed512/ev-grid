"""Bridge package connecting FastAPI to the internal C# NativeAOT DSA engine."""

from app.dsa_bridge.csharp_engine import (
    CSharpDsaEngine,
    get_dsa_engine,
    resolve_engine_command,
    shutdown_dsa_engine,
)
from app.dsa_bridge.engine_protocol import (
    DsaEngineError,
    DsaEngineTimeoutError,
    DsaEngineUnavailableError,
)

__all__ = [
    "CSharpDsaEngine",
    "DsaEngineError",
    "DsaEngineTimeoutError",
    "DsaEngineUnavailableError",
    "get_dsa_engine",
    "resolve_engine_command",
    "shutdown_dsa_engine",
]
