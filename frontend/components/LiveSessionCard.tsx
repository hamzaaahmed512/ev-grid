"use client";

import React, { useEffect, useState } from "react";
import { sessionApi, connectorApi, ApiChargingSession, ApiError } from "@/lib/api";
import { useLiveStations } from "@/lib/useLiveStations";
import { LoadingState } from "@/components/Interface";

interface Props {
  bookingId: number;
  connectorId: number;
  stationName: string;
  onSessionEnded?: () => void;
}

export default function LiveSessionCard({
  bookingId,
  connectorId,
  stationName,
  onSessionEnded,
}: Props) {
  const [session, setSession] = useState<ApiChargingSession | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [stopLoading, setStopLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [stopMessage, setStopMessage] = useState<string | null>(null);
  const [refresh,setRefresh]=useState(0);

  const { meterStates, connectorStates } = useLiveStations();

  // Load session associated with this booking / connector
  useEffect(() => {
    let alive = true;
    async function fetchSession() {
      try {
        setLoading(true);
        // First try to check connector live status
        const liveInfo = await connectorApi.live(connectorId);
        if (liveInfo.active_session && alive) {
          try {
            const fullSession = await sessionApi.get(liveInfo.active_session.session_id);
            if (alive) setSession(fullSession);
          } catch {
            // Fallback to active summary if full session route is restricted
            if (alive) {
              setSession({
                id: liveInfo.active_session.session_id,
                connector_id: connectorId,
                booking_id: bookingId,
                status: "ACTIVE",
                started_at: liveInfo.active_session.started_at,
                kwh_delivered: liveInfo.active_session.kwh_delivered,
                peak_power_kw: liveInfo.active_session.current_power_kw,
                cost: liveInfo.active_session.cost,
                soc_end: liveInfo.active_session.soc,
              });
            }
          }
        }
      } catch (err) {
        if (alive) setError("Failed to load active session telemetry.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    fetchSession();
    return () => {
      alive = false;
    };
  }, [bookingId, connectorId,refresh]);

  // Handle remote stop action
  async function handleStop() {
    if (!session) return;
    if (!confirm("Are you sure you want to stop this active charging session?")) return;

    try {
      setStopLoading(true);
      setError(null);
      setStopMessage(null);
      const res = await sessionApi.stop(session.id);
      setStopMessage(res.message || "Remote stop command delivered to charger.");
      if (onSessionEnded) {
        setTimeout(onSessionEnded, 3000);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Failed to dispatch stop request.");
      }
    } finally {
      setStopLoading(false);
    }
  }

  // Derive live telemetry: live WebSocket meter state overrides REST state
  const liveMeter = session ? meterStates[session.id] : undefined;
  const liveConnector = connectorStates[connectorId];

  const soc = liveMeter?.soc ?? session?.soc_end ?? session?.soc_start ?? null;
  const kwh = liveMeter?.kwh ?? session?.kwh_delivered ?? 0.0;
  const power = liveMeter?.power_kw ?? liveConnector?.power_kw ?? null;
  const cost = liveMeter?.cost ?? session?.cost ?? 0.0;

  if (loading) return <LoadingState label="Connecting to the charger…" />;
  if(!session)return <section className="ui-live-session"><h3>Waiting for charger details</h3><p className="ui-muted">{error||'Session measurements are not available yet. Your reservation is still visible in your bookings.'}</p><button className="btn btn-outline" onClick={()=>setRefresh(v=>v+1)}>Check again</button></section>;
  return <section className="ui-live-session"><div className="ui-card-top"><span className="ui-status positive"><i/>Charging in progress</span><span className="ui-record-id">Session {session?`#${session.id}`:'pending'}</span></div><h3>{stationName}</h3><p className="ui-muted">Booking #{bookingId} · Connector #{connectorId}</p><div className="ui-meter-grid"><div><small>Battery</small><strong>{soc===null?'—':soc.toFixed(1)}<span>%</span></strong>{soc!==null&&<meter min={0} max={100} value={Math.min(100,Math.max(0,soc))}/>}</div><div><small>Energy delivered</small><strong>{kwh.toFixed(2)}<span>kWh</span></strong></div><div><small>Charging power</small><strong>{power===null?'—':power.toFixed(1)}<span>kW</span></strong></div><div><small>Running cost</small><strong><span>PKR</span>{cost.toFixed(2)}</strong></div></div>{error&&<p className="ui-notice error" role="alert">{error}</p>}{stopMessage&&<p className="ui-notice success" role="status">{stopMessage}</p>}<div className="ui-card-actions"><button className="btn btn-danger-quiet" disabled={stopLoading||!session} onClick={handleStop}>{stopLoading?'Sending stop request…':'Stop charging'}</button></div></section>;
}
