/**
 * VoltRelay — ML Recommendations API Client
 * Calls FastAPI /recommendations/* directly using NEXT_PUBLIC_API_URL.
 * Enforces a 4-second timeout on every call so UI flows fall back cleanly.
 */

export const ML_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

const ML_TIMEOUT_MS = 4000;

export type RankingPreset =
  | "balanced"
  | "fastest"
  | "cheapest"
  | "availability_first";

export interface RecommendedStation {
  id: number;
  name: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  price_per_kwh: number | null;
  power_kw: number | null;
  status: string;
  distance_km: number;
  chance_of_being_free: number;
  recommendation_score: number;
  weights_used: Record<string, number>;
  score_components: {
    proximity: number;
    power: number;
    affordability: number;
    availability: number;
  };
}

export interface RecommendedStationsResponse {
  preset: string;
  target_time: string;
  total_candidates: number;
  recommendations: RecommendedStation[];
}

export interface StationOccupancyResponse {
  station_id: string;
  target_time: string;
  busy_probability: number;
  free_probability: number;
  predicted_busy: boolean;
  threshold: number;
}

export interface SlotDurationRequest {
  kwh_requested: number;
  charger_power_kw: number;
  vehicle_max_kw?: number;
  start_time?: string;
}

export interface SlotDurationResponse {
  predicted_minutes: number;
  buffer_minutes: number;
  suggested_slot_minutes: number;
}

export interface PriceSuggestionRequest {
  station_id: string | number;
  base_tariff_pkr: number;
  booking_time?: string;
}

export interface PriceSuggestionResponse {
  base_tariff_pkr: number;
  demand_factor: number;
  free_probability: number;
  margin_band_pkr: number;
  hard_cap_pkr: number;
  suggested_price_pkr: number;
}

export interface RankingPresetsResponse {
  presets: Record<string, Record<string, number>>;
  default_preset: string;
  availability_weight_default: number;
}

export class RecommendationApiError extends Error {
  status: number;
  isTimeout: boolean;

  constructor(status: number, message: string, isTimeout = false) {
    super(message);
    this.name = "RecommendationApiError";
    this.status = status;
    this.isTimeout = isTimeout;
  }
}

async function mlRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const { method = "GET", body, signal, timeoutMs = ML_TIMEOUT_MS } = options;
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new RecommendationApiError(0, "Request aborted", false);
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(`${ML_API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    let payload: unknown = null;
    try {
      const text = await response.text();
      payload = text ? JSON.parse(text) : null;
    } catch {
      throw new RecommendationApiError(
        response.status,
        "Invalid JSON response from ML API."
      );
    }

    if (!response.ok) {
      const detail =
        payload && typeof payload === "object" && "detail" in payload
          ? String((payload as { detail?: unknown }).detail ?? "ML request failed")
          : `ML request failed (${response.status})`;
      throw new RecommendationApiError(response.status, detail);
    }

    return payload as T;
  } catch (err) {
    if (err instanceof RecommendationApiError) {
      throw err;
    }
    if (timedOut) {
      throw new RecommendationApiError(408, "ML request timed out.", true);
    }
    throw new RecommendationApiError(
      0,
      err instanceof Error ? err.message : "Network error reaching ML API."
    );
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export const recommendationsApi = {
  stations(params: {
    lat: number;
    lon: number;
    preset?: RankingPreset;
    limit?: number;
    at?: string;
    signal?: AbortSignal;
  }): Promise<RecommendedStationsResponse> {
    const query = new URLSearchParams({
      lat: String(params.lat),
      lon: String(params.lon),
      preset: params.preset || "balanced",
      limit: String(params.limit ?? 50),
    });
    if (params.at) {
      query.set("at", params.at);
    }
    return mlRequest<RecommendedStationsResponse>(
      `/recommendations/stations?${query.toString()}`,
      { signal: params.signal }
    );
  },

  occupancy(params: {
    stationId: string | number;
    at?: string;
    signal?: AbortSignal;
  }): Promise<StationOccupancyResponse> {
    const query = new URLSearchParams({
      station_id: String(params.stationId),
    });
    if (params.at) {
      query.set("at", params.at);
    }
    return mlRequest<StationOccupancyResponse>(
      `/recommendations/occupancy?${query.toString()}`,
      { signal: params.signal }
    );
  },

  slotDuration(
    payload: SlotDurationRequest,
    signal?: AbortSignal
  ): Promise<SlotDurationResponse> {
    return mlRequest<SlotDurationResponse>("/recommendations/slot-duration", {
      method: "POST",
      body: payload,
      signal,
    });
  },

  priceSuggestion(
    payload: PriceSuggestionRequest,
    signal?: AbortSignal
  ): Promise<PriceSuggestionResponse> {
    return mlRequest<PriceSuggestionResponse>(
      "/recommendations/price-suggestion",
      {
        method: "POST",
        body: payload,
        signal,
      }
    );
  },

  presets(signal?: AbortSignal): Promise<RankingPresetsResponse> {
    return mlRequest<RankingPresetsResponse>("/recommendations/presets", {
      signal,
    });
  },
};
