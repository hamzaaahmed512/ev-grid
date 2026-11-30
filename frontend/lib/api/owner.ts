/**
 * VoltRelay — Station Owner (Business Owner) API Client
 * Connects directly to the FastAPI backend (/owner/*).
 * Authenticates using Supabase session Bearer token.
 */

import { createClient } from "@/lib/supabase/client";
import { ownerQueryClient, ownerQueryKeys } from "@/lib/query-client";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface OwnerStation {
  id: number;
  owner_id?: number | null;
  name: string;
  type: string;
  city?: string | null;
  address?: string | null;
  latitude: number;
  longitude: number;
  open_time?: string | null;
  close_time?: string | null;
  rating: number;
  status: string;
  price_per_kwh?: number | null;
  is_active: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  connector_count?: number;
  connectors?: OwnerConnector[];
}

export interface OwnerStationListResponse {
  items: OwnerStation[];
  total: number;
  page: number;
  page_size: number;
}

export interface OwnerConnector {
  id: number;
  station_id: number;
  label?: string | null;
  connector_type: string;
  power_kw: number;
  charging_type?: string | null;
  price_per_kwh?: number | null;
  status: "AVAILABLE" | "CHARGING" | "FAULT" | "OFFLINE" | "DISABLED" | string;
  last_seen?: string | null;
  is_active: boolean;
  created_at?: string | null;
}

export interface OwnerBooking {
  booking_id: number;
  station_id: number;
  station_name: string;
  connector_id: number;
  connector_label: string;
  driver_name: string;
  start_time: string;
  end_time: string;
  status: "CONFIRMED" | "CANCELLED" | "COMPLETED" | string;
}

export interface OwnerBookingListResponse {
  bookings: OwnerBooking[];
  total: number;
  page: number;
  page_size: number;
}

export interface EarningsTotals {
  estimated_revenue: number;
  estimated_energy_kwh: number;
  completed_bookings: number;
}

export interface EarningsTimeSeriesPoint {
  date: string;
  period?: string | null;
  estimated_revenue: number;
  estimated_energy_kwh: number;
  completed_bookings: number;
}

export interface StationEarningsBreakdown {
  station_id: number;
  station_name: string;
  estimated_revenue: number;
  estimated_energy_kwh: number;
  completed_bookings: number;
}

export interface OwnerEarningsResponse {
  estimated_revenue: number;
  estimated_energy_kwh: number;
  completed_bookings: number;
  totals: EarningsTotals;
  time_series: EarningsTimeSeriesPoint[];
  station_breakdown: StationEarningsBreakdown[];
}

export interface StationUtilization {
  station_id: number;
  station_name: string;
  utilization_percent: number;
  booked_hours: number;
  open_hours: number;
}

export interface OwnerDashboardResponse {
  total_stations: number;
  total_connectors: number;
  connectors_by_status: Record<string, number>;
  today_bookings_count: number;
  upcoming_bookings: OwnerBooking[];
  estimated_revenue_this_month: number;
  estimated_revenue_last_month: number;
  utilization_last_7_days: StationUtilization[];
}

export interface StationCreateInput {
  name: string;
  address?: string;
  city?: string;
  latitude: number;
  longitude: number;
  open_time?: string;
  close_time?: string;
  price_per_kwh?: number;
}

export interface StationUpdateInput {
  name?: string;
  address?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  open_time?: string;
  close_time?: string;
  price_per_kwh?: number;
}

export interface ConnectorCreateInput {
  label?: string;
  connector_type: string;
  power_kw: number;
  price_per_kwh?: number;
}

export interface ConnectorUpdateInput {
  label?: string;
  connector_type?: string;
  power_kw?: number;
  price_per_kwh?: number;
}

/** Force a network read instead of serving the cached response. */
type GetOptions = { force?: boolean };

export interface BackendUser {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  city?: string | null;
  profile_image_url?: string | null;
  role?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Central Error Class
// ─────────────────────────────────────────────────────────────────────────────

export class OwnerApiError extends Error {
  public status: number;
  public fieldErrors: Record<string, string>;

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "OwnerApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Core Request Handler
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Read the current Supabase access token.
 *
 * getSession() already refreshes the token when it is inside Supabase's expiry
 * margin. Calling refreshSession() on every request would rotate the refresh
 * token unnecessarily, emit TOKEN_REFRESHED for every API call, and race with
 * the middleware/other tabs — all of which can make a valid session look
 * expired.
 */
async function readAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  try {
    const supabase = createClient();
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * Read the JWT `exp` claim without verifying the signature.
 *
 * Used only to decide whether a 401 is worth retrying with a refreshed token.
 * A backend can reject a perfectly valid, unexpired token (for example, when
 * its JWKS/HS256 verification is misconfigured). Refreshing on every such 401
 * would rotate the refresh token repeatedly and can eventually invalidate a
 * healthy session, so only refresh when the token is genuinely near expiry.
 */
function accessTokenExpiresSoon(token: string, skewSeconds = 300): boolean {
  try {
    const payload = token.split(".")[1];
    if (!payload) return true;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const claims = JSON.parse(atob(padded));
    if (typeof claims?.exp !== "number") return true;
    return claims.exp <= Math.floor(Date.now() / 1000) + skewSeconds;
  } catch {
    return true;
  }
}

async function ownerRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
  } = {}
): Promise<T> {
  const { method = "GET", body } = options;

  const token = await readAccessToken();

  if (!token) {
    throw new OwnerApiError(401, "Please log in to access the Business Portal.");
  }

  const buildHeaders = (t: string): Record<string, string> => {
    const h: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${t}`,
    };
    if (body !== undefined) h["Content-Type"] = "application/json";
    return h;
  };

  const cleanBase = API_BASE_URL.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${cleanBase}${cleanPath}`;
  const bodyPayload = body !== undefined ? JSON.stringify(body) : undefined;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: buildHeaders(token),
      body: bodyPayload,
    });
  } catch {
    throw new OwnerApiError(
      0,
      "Unable to reach the server. Please check your connection and retry."
    );
  }

  // ── Automatic 401 retry with a fresh token ──────────────────────────────────
  // If the backend rejected the token and it is genuinely near expiry, attempt
  // one forced refresh and retry. This handles the race where the token expired
  // between getSession() and the actual HTTP request (clock skew, delayed
  // requests, etc.) without rotating the refresh token for every backend 401.
  if (
    response.status === 401 &&
    typeof window !== "undefined" &&
    accessTokenExpiresSoon(token)
  ) {
    let freshToken: string | null = null;
    try {
      const supabase = createClient();
      const { data: retryRefresh, error } = await supabase.auth.refreshSession();
      if (!error) freshToken = retryRefresh.session?.access_token ?? null;
    } catch {
      // Refresh failed — fall through to clearing the stale session below.
    }

    if (freshToken && freshToken !== token) {
      try {
        const retryResponse = await fetch(url, {
          method,
          headers: buildHeaders(freshToken),
          body: bodyPayload,
        });
        // Only adopt the retry response if it improved the situation
        if (retryResponse.status !== 401) {
          response = retryResponse;
        }
      } catch {
        throw new OwnerApiError(
          0,
          "Unable to reach the server. Please check your connection and retry."
        );
      }
    }

    // The refreshed token was rejected too. Do NOT sign the user out here:
    // a backend 401 can also mean the API's JWT verification is
    // misconfigured (for example, a Supabase project using asymmetric signing
    // keys while the API only knows the legacy HS256 secret). Destroying a
    // perfectly valid Supabase session in that case causes a false logout.
    // The caller shows a retryable error and the auth guard remains in charge
    // of genuine sign-out decisions.
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: any = null;
  const text = await response.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    let message = "Request failed.";
    const fieldErrors: Record<string, string> = {};

    if (response.status === 401) {
      message =
        "The station service could not verify your session. Please retry; if the problem continues, contact support.";
    } else if (response.status === 403) {
      message = "Business owner access required.";
    } else if (response.status === 409) {
      message = data?.detail || "Action blocked by an existing conflict.";
    } else if (response.status === 422) {
      if (Array.isArray(data?.detail)) {
        for (const item of data.detail) {
          const loc = item.loc || [];
          const field = loc[loc.length - 1];
          const msg = item.msg || "Invalid value";
          if (field) {
            fieldErrors[String(field)] = msg;
          }
        }
        message = data.detail[0]?.msg || "Validation error.";
      } else if (typeof data?.detail === "string") {
        message = data.detail;
      }
    } else if (data?.detail && typeof data.detail === "string") {
      message = data.detail;
    } else if (data?.error && typeof data.error === "string") {
      message = data.error;
    }

    throw new OwnerApiError(response.status, message, fieldErrors);
  }

  return data as T;
}

/**
 * Cached GET helper. TanStack Query dedupes concurrent requests for the same
 * key and serves fresh cached data without a network round-trip.
 */
function cachedOwnerGet<T>(
  queryKey: readonly unknown[],
  path: string,
  options: GetOptions = {},
  staleTime = 60_000
): Promise<T> {
  return ownerQueryClient.fetchQuery({
    queryKey,
    queryFn: () => ownerRequest<T>(path),
    staleTime: options.force ? 0 : staleTime,
  });
}

/** Mutations must invalidate reads so the next page visit sees the new state. */
async function mutateOwner<T>(
  path: string,
  options: {
    method: "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
  }
): Promise<T> {
  const result = await ownerRequest<T>(path, options);
  await ownerQueryClient.invalidateQueries({ queryKey: ownerQueryKeys.all });
  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Owner API Methods
// ─────────────────────────────────────────────────────────────────────────────

export const ownerApi = {
  /**
   * Get the current user's profile from the backend to read real users.role.
   */
  async getMe(): Promise<BackendUser> {
    return ownerRequest<BackendUser>("/auth/me");
  },

  /**
   * GET /owner/dashboard
   */
  async getDashboard(options: GetOptions = {}): Promise<OwnerDashboardResponse> {
    return cachedOwnerGet<OwnerDashboardResponse>(
      ownerQueryKeys.dashboard(),
      "/owner/dashboard",
      options,
      30_000
    );
  },

  /**
   * GET /owner/stations
   */
  async getStations(
    page = 1,
    pageSize = 20,
    options: GetOptions = {}
  ): Promise<OwnerStationListResponse> {
    return cachedOwnerGet<OwnerStationListResponse>(
      ownerQueryKeys.stations(page, pageSize),
      `/owner/stations?page=${page}&page_size=${pageSize}`,
      options
    );
  },

  async listStations(
    params: { page?: number; page_size?: number } = {},
    options: GetOptions = {}
  ): Promise<OwnerStationListResponse> {
    const page = params.page ?? 1;
    const pageSize = params.page_size ?? 20;
    return cachedOwnerGet<OwnerStationListResponse>(
      ownerQueryKeys.stations(page, pageSize),
      `/owner/stations?page=${page}&page_size=${pageSize}`,
      options
    );
  },

  /**
   * GET /owner/stations/{id}
   */
  async getStation(id: number, options: GetOptions = {}): Promise<OwnerStation> {
    return cachedOwnerGet<OwnerStation>(
      ownerQueryKeys.station(id),
      `/owner/stations/${id}`,
      options,
      30_000
    );
  },

  /**
   * POST /owner/stations
   */
  async createStation(payload: StationCreateInput): Promise<OwnerStation> {
    return mutateOwner<OwnerStation>("/owner/stations", {
      method: "POST",
      body: payload,
    });
  },

  /**
   * PUT /owner/stations/{id}
   */
  async updateStation(id: number, payload: StationUpdateInput): Promise<OwnerStation> {
    return mutateOwner<OwnerStation>(`/owner/stations/${id}`, {
      method: "PUT",
      body: payload,
    });
  },

  /**
   * DELETE /owner/stations/{id}
   */
  async deleteStation(id: number): Promise<{ message: string }> {
    return mutateOwner<{ message: string }>(`/owner/stations/${id}`, {
      method: "DELETE",
    });
  },

  /**
   * POST /owner/stations/{id}/connectors
   */
  async addConnector(
    stationId: number,
    payload: ConnectorCreateInput
  ): Promise<OwnerConnector> {
    return mutateOwner<OwnerConnector>(`/owner/stations/${stationId}/connectors`, {
      method: "POST",
      body: payload,
    });
  },

  /**
   * PUT /owner/connectors/{id}
   */
  async updateConnector(
    connectorId: number,
    payload: ConnectorUpdateInput
  ): Promise<OwnerConnector> {
    return mutateOwner<OwnerConnector>(`/owner/connectors/${connectorId}`, {
      method: "PUT",
      body: payload,
    });
  },

  /**
   * PATCH /owner/connectors/{id}/status
   * Only AVAILABLE, OFFLINE, or DISABLED allowed.
   */
  async patchConnectorStatus(
    connectorId: number,
    status: "AVAILABLE" | "OFFLINE" | "DISABLED"
  ): Promise<OwnerConnector> {
    return mutateOwner<OwnerConnector>(`/owner/connectors/${connectorId}/status`, {
      method: "PATCH",
      body: { status },
    });
  },

  /**
   * DELETE /owner/connectors/{id}
   */
  async deleteConnector(connectorId: number): Promise<{ message: string }> {
    return mutateOwner<{ message: string }>(`/owner/connectors/${connectorId}`, {
      method: "DELETE",
    });
  },

  /**
   * GET /owner/bookings
   */
  async getBookings(
    params: {
      station_id?: number;
      connector_id?: number;
      status?: string;
      date_from?: string;
      date_to?: string;
      page?: number;
      page_size?: number;
    } = {},
    options: GetOptions = {}
  ): Promise<OwnerBookingListResponse> {
    const q = new URLSearchParams();
    if (params.station_id) q.set("station_id", String(params.station_id));
    if (params.connector_id) q.set("connector_id", String(params.connector_id));
    if (params.status && params.status !== "All") q.set("status", params.status);
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    if (params.page) q.set("page", String(params.page));
    if (params.page_size) q.set("page_size", String(params.page_size));

    const qs = q.toString();
    return cachedOwnerGet<OwnerBookingListResponse>(
      ownerQueryKeys.bookings(qs),
      `/owner/bookings${qs ? `?${qs}` : ""}`,
      options,
      30_000
    );
  },

  /**
   * GET /owner/bookings/upcoming
   */
  async getUpcomingBookings(options: GetOptions = {}): Promise<OwnerBooking[]> {
    return cachedOwnerGet<OwnerBooking[]>(
      ownerQueryKeys.upcoming(),
      "/owner/bookings/upcoming",
      options,
      30_000
    );
  },

  /**
   * GET /owner/earnings
   */
  async getEarnings(
    params: {
      date_from?: string;
      date_to?: string;
      group_by?: "day" | "month";
      station_id?: number;
    } = {},
    options: GetOptions = {}
  ): Promise<OwnerEarningsResponse> {
    const q = new URLSearchParams();
    if (params.date_from) q.set("date_from", params.date_from);
    if (params.date_to) q.set("date_to", params.date_to);
    if (params.group_by) q.set("group_by", params.group_by);
    if (params.station_id) q.set("station_id", String(params.station_id));

    const qs = q.toString();
    return cachedOwnerGet<OwnerEarningsResponse>(
      ownerQueryKeys.earnings(qs),
      `/owner/earnings${qs ? `?${qs}` : ""}`,
      options
    );
  },
};
