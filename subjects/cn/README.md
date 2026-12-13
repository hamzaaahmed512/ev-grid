# CN — Computer Networks

The simulator and protocol document are already in the intended subject structure. Run the simulator from the repository root with `python subjects/cn/simulators/charger_sim.py --help` to inspect its connection options. Its protocol version must match `backend/app/gateway/protocol.py`; keep that live parser in the backend.

This directory organizes the standalone **Computer Networks (CN)** academic materials for the VoltRelay (`ev-grid`) platform, while keeping the live TCP gateway, WebSocket server, and API routers inside `backend/` and `frontend/`.

---

## Folder Structure

```text
subjects/cn/
├── docs/
│   └── protocol.md           # Canonical TCP Charger Protocol v1.0.0 specification
├── simulators/
│   └── charger_sim.py        # Standalone asyncio TCP EV charger client simulator
└── README.md                 # Overview and mapping to live networking components
```

---

## 1. Standalone CN Components (`subjects/cn/`)

- **[`subjects/cn/docs/protocol.md`](docs/protocol.md)** — Canonical Wire Protocol v1.0.0 contract defining persistent TCP transport (default port `9000`), UTF-8 NDJSON framing (`\n`), 64 KB maximum frame limit (`MAX_MESSAGE_BYTES = 65536`), common message envelope (`type`, `charger_id`, `ts`), inbound messages (`BOOT`, `HEARTBEAT`, `STATUS`, `SESSION_START`, `METER`, `SESSION_STOP`), and outbound commands (`ACK`, `REMOTE_STOP`).
- **[`subjects/cn/simulators/charger_sim.py`](simulators/charger_sim.py)** — Standard-library `asyncio` EV charger simulator (`SimulatedCharger`) that connects to the TCP gateway over persistent sockets with exponential reconnect backoff, periodic heartbeats, telemetry streaming, and `REMOTE_STOP` handling.

---

## 2. Live Networking Components (Kept in `backend/` & `frontend/`)

- **TCP Live Gateway (`backend/app/gateway/`):**
  - `server.py` (`TCPGatewayServer`) — `asyncio.start_server` listener on `TCP_GATEWAY_HOST:TCP_GATEWAY_PORT` (`0.0.0.0:9000`), frame size guard, and stale-heartbeat watchdog (`HEARTBEAT_TIMEOUT_SECONDS = 30`).
  - `protocol.py` — Wire frame parser/validator (`parse_and_validate_frame`, `build_ack`, `build_remote_stop`).
  - `registry.py` (`ChargerRegistry`) — Asyncio-locked in-memory registry of active TCP `StreamWriter` connections and `last_seen` timestamps.
  - `handlers.py` (`GatewayMessageHandler`) — Dispatches `BOOT`, `HEARTBEAT`, `STATUS`, `SESSION_START`, `METER`, and `SESSION_STOP` messages and triggers WebSocket broadcasts.
- **WebSocket Real-Time Telemetry (`backend/app/realtime/` & `frontend/`):**
  - `backend/app/realtime/manager.py` (`ConnectionManager`) & `backend/app/realtime/router.py` (`/ws/stations`) — Broadcasts live connector status and session meter telemetry to connected browser clients.
  - `frontend/lib/useLiveStations.ts` (`useLiveStations`) — Browser WebSocket client with exponential backoff reconnection and hidden-tab-aware HTTP polling fallback.
- **HTTP Telemetry & Command Endpoints:**
  - `backend/app/routers/connectors.py` (`GET /connectors/{id}/live`) & `backend/app/routers/sessions.py` (`POST /sessions/{id}/stop` sending `REMOTE_STOP` over the active TCP socket).
  - `frontend/app/api/connectors/[id]/live/route.ts`, `frontend/app/api/sessions/[id]/stop/route.ts`, and `frontend/app/api/directions/route.ts` (OSRM routing proxy with 8s timeout).

---

## 3. CN Verification Tests (`backend/tests/`)

Run from `backend/`:

```sh
.\venv\Scripts\python.exe -m pytest tests/test_protocol.py tests/test_simulator.py tests/test_handlers.py tests/test_registry.py tests/test_server.py tests/test_realtime.py -v
```
