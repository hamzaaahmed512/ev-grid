/**
 * EV Grid Professional Services API Client
 * Connects directly to the FastAPI `/services/*` endpoints and Supabase Storage.
 */

import { createClient } from '@/lib/supabase/client';

export const SERVICES_API_BASE_URL =
  (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

export const VERIFICATION_BUCKET = 'service-provider-verification';
export const SERVICE_MEDIA_BUCKET = 'marketplace-listings';
export const MAX_VERIFICATION_BYTES = 4_194_304;
export const MAX_SERVICE_IMAGE_BYTES = 5_242_880;

export const SUPPORTED_EV_TYPES = [
  'Electric Cars',
  'Electric Motorcycles',
  'Electric Scooters',
  'Electric Bicycles',
  'Electric Three-Wheelers',
  'Commercial EVs',
  'Other EVs',
] as const;

export const CORE_EV_CATEGORY_SLUGS = [
  'ev-mechanics',
  'ev-battery-specialists',
  'ev-motor-specialists',
  'ev-diagnostic-technicians',
  'ev-charging-specialists',
  'ev-conversion-specialists',
] as const;

export type VerificationStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type ProviderBadgeStatus =
  | 'UNVERIFIED'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';
export type PricingType =
  | 'FIXED'
  | 'STARTING_FROM'
  | 'QUOTE_REQUIRED'
  | 'HOURLY'
  | 'DAILY'
  | 'QUOTE';
export type ServiceListingStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
export type DeliveryMode = 'workshop' | 'onsite' | 'both';
export type ProviderSort = 'recommended' | 'rating' | 'experience' | 'newest';
export type ServiceListingSort = 'newest' | 'price_asc' | 'price_desc' | 'rating';

export interface ServiceCategory {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface ServiceArea {
  id: number;
  provider_id: number;
  city: string;
  area: string | null;
  radius_km: number;
  is_primary: boolean;
  created_at: string;
}

export interface ServiceAreaInput {
  city: string;
  area?: string | null;
  radius_km?: number;
  is_primary?: boolean;
}

export interface PublicServiceProvider {
  id: number;
  display_name: string;
  business_name: string | null;
  bio: string | null;
  profile_image_url: string | null;
  city: string;
  area: string | null;
  website: string | null;
  years_experience: number | null;
  skills: string[];
  certifications: string[];
  workshop_address: string | null;
  workshop_hours: string | null;
  offers_workshop: boolean;
  offers_onsite: boolean;
  is_mobile: boolean;
  portfolio_images: string[];
  average_rating: number;
  reviews_count: number;
  verification_status: ProviderBadgeStatus;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  specializations: ServiceCategory[];
  areas: ServiceArea[];
}

export interface ServiceProviderProfile extends PublicServiceProvider {
  user_id: number;
  contact_phone: string | null;
  contact_email: string | null;
}

export interface ServiceProviderPage {
  items: PublicServiceProvider[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface ServiceProviderApplyInput {
  display_name: string;
  business_name?: string | null;
  bio?: string | null;
  profile_image_url?: string | null;
  city: string;
  area?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  website?: string | null;
  years_experience?: number | null;
  skills?: string[];
  certifications?: string[];
  workshop_address?: string | null;
  workshop_hours?: string | null;
  offers_workshop: boolean;
  offers_onsite: boolean;
  portfolio_images?: string[];
  specialization_ids: number[];
  areas?: ServiceAreaInput[];
}

export interface ServiceProviderVerification {
  id: number;
  provider_id: number;
  status: VerificationStatus;
  legal_name: string | null;
  business_registration_number: string | null;
  identity_document_path: string | null;
  business_document_path: string | null;
  certification_document_path: string | null;
  notes: string | null;
  rejection_reason: string | null;
  submitted_at: string | null;
  reviewed_by: number | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VerificationUpdateInput {
  legal_name?: string | null;
  business_registration_number?: string | null;
  identity_document_path?: string | null;
  business_document_path?: string | null;
  certification_document_path?: string | null;
  notes?: string | null;
}

export interface ServiceProviderSummary {
  id: number;
  display_name: string;
  business_name: string | null;
  profile_image_url: string | null;
  city: string;
  area: string | null;
  years_experience: number | null;
  offers_workshop: boolean;
  offers_onsite: boolean;
  is_mobile: boolean;
  average_rating: number;
  reviews_count: number;
  verification_status: ProviderBadgeStatus;
}

export interface ServiceListing {
  id: number;
  provider_id: number;
  category_id: number;
  title: string;
  description: string;
  supported_ev_types: string[];
  pricing_type: PricingType;
  price: number | null;
  currency: string;
  duration_minutes: number | null;
  offers_workshop: boolean;
  offers_onsite: boolean;
  is_mobile: boolean;
  images: string[];
  city: string;
  area: string | null;
  latitude: number | null;
  longitude: number | null;
  status: ServiceListingStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  category: ServiceCategory | null;
  provider: ServiceProviderSummary | null;
}

export interface ServiceListingPage {
  items: ServiceListing[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface ServiceListingCreateInput {
  category_id: number;
  title: string;
  description: string;
  supported_ev_types?: string[];
  pricing_type: PricingType;
  price?: number | null;
  duration_minutes?: number | null;
  offers_workshop: boolean;
  offers_onsite: boolean;
  images?: string[];
  city: string;
  area?: string | null;
}

export interface ServiceListingUpdateInput {
  category_id?: number;
  title?: string;
  description?: string;
  supported_ev_types?: string[];
  pricing_type?: PricingType;
  price?: number | null;
  duration_minutes?: number | null;
  offers_workshop?: boolean;
  offers_onsite?: boolean;
  images?: string[];
  city?: string;
  area?: string | null;
}

export interface ProviderDiscoveryParams {
  category_id?: number;
  category_slug?: string;
  city?: string;
  area?: string;
  location?: string;
  q?: string;
  min_experience?: number;
  min_price?: number;
  max_price?: number;
  min_rating?: number;
  delivery_mode?: DeliveryMode;
  verified_only?: boolean;
  verification_status?: ProviderBadgeStatus;
  sort?: ProviderSort;
  limit?: number;
  offset?: number;
  page?: number;
  page_size?: number;
}

export interface ServiceListingBrowseParams {
  category_id?: number;
  category_slug?: string;
  provider_id?: number;
  city?: string;
  location?: string;
  pricing_type?: PricingType;
  min_price?: number;
  max_price?: number;
  min_experience?: number;
  min_rating?: number;
  delivery_mode?: DeliveryMode;
  q?: string;
  sort?: ServiceListingSort;
  page?: number;
  page_size?: number;
}

export class ServicesApiError extends Error {
  public status: number;
  public fieldErrors: Record<string, string>;

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = 'ServicesApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function readAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const supabase = createClient();
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

function parseErrorPayload(payload: unknown, status: number): ServicesApiError {
  if (!payload || typeof payload !== 'object') {
    return new ServicesApiError(
      status,
      status >= 500
        ? 'The EV services server could not complete this request. Please try again.'
        : 'The request failed.',
    );
  }
  const obj = payload as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};

  if (typeof obj.detail === 'string') {
    return new ServicesApiError(status, obj.detail);
  }
  if (Array.isArray(obj.detail) && obj.detail.length > 0) {
    const messages: string[] = [];
    for (const item of obj.detail) {
      if (item && typeof item === 'object') {
        const err = item as { loc?: unknown[]; msg?: string };
        const key = Array.isArray(err.loc) ? String(err.loc[err.loc.length - 1] ?? '') : '';
        if (err.msg) {
          messages.push(err.msg);
          if (key) fieldErrors[key] = err.msg;
        }
      }
    }
    return new ServicesApiError(
      status,
      messages[0] || 'Please review the highlighted fields and try again.',
      fieldErrors,
    );
  }
  if (typeof obj.error === 'string') {
    return new ServicesApiError(status, obj.error);
  }
  if (typeof obj.message === 'string') {
    return new ServicesApiError(status, obj.message);
  }
  return new ServicesApiError(status, 'The request failed.');
}

async function servicesRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    authMode?: 'required' | 'optional' | 'none';
  } = {},
): Promise<T> {
  const { method = 'GET', body, authMode = 'optional' } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (authMode !== 'none') {
    const token = await readAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (authMode === 'required') {
      throw new ServicesApiError(401, 'Please sign in to continue.');
    }
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${SERVICES_API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ServicesApiError(
      0,
      'Unable to reach the EV services API. Verify the backend server is running and try again.',
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let parsed: unknown = null;
  try {
    const text = await response.text();
    parsed = text ? JSON.parse(text) : null;
  } catch {
    throw new ServicesApiError(
      response.status,
      response.status >= 500
        ? 'The EV services server encountered an error. Please try again.'
        : 'Received an invalid response from the EV services server.',
    );
  }

  if (!response.ok) {
    throw parseErrorPayload(parsed, response.status);
  }

  return parsed as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    sp.set(key, String(value));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function resolveServiceMediaUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const baseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl || baseUrl.includes('placeholder')) return null;
  return `${baseUrl}/storage/v1/object/public/${SERVICE_MEDIA_BUCKET}/${trimmed.replace(/^\/+/, '')}`;
}

export function formatServicePrice(
  pricingType: PricingType | string,
  price: number | null | undefined,
): string {
  if (pricingType === 'QUOTE' || pricingType === 'QUOTE_REQUIRED') {
    return 'Quote required';
  }
  if (price == null || !Number.isFinite(Number(price))) {
    return 'Price on request';
  }
  const formatted = `PKR ${Number(price).toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
  if (pricingType === 'STARTING_FROM') return `From ${formatted}`;
  if (pricingType === 'HOURLY') return `${formatted} / hr`;
  if (pricingType === 'DAILY') return `${formatted} / day`;
  return formatted;
}

export function deliverySummary(item: {
  offers_workshop?: boolean;
  offers_onsite?: boolean;
  is_mobile?: boolean;
}): string {
  const workshop = item.offers_workshop ?? true;
  const onsite = Boolean(item.offers_onsite || item.is_mobile);
  if (workshop && onsite) return 'Workshop & On-site EV service';
  if (onsite) return 'On-site mobile EV service';
  return 'Workshop-based service';
}

export function verificationBadgeLabel(status: ProviderBadgeStatus | VerificationStatus | string): string {
  switch (status) {
    case 'VERIFIED':
    case 'APPROVED':
      return 'Verified EV Specialist';
    case 'PENDING':
      return 'Verification Pending';
    case 'REJECTED':
      return 'Verification Rejected';
    case 'SUSPENDED':
      return 'Suspended';
    default:
      return 'Unverified';
  }
}

export function validateServiceMediaFile(file: File, allowPdf = false): string | null {
  const allowed = allowPdf
    ? ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    : ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    return allowPdf
      ? `${file.name}: Only JPEG, PNG, WebP, or PDF files are supported.`
      : `${file.name}: Only JPEG, PNG, or WebP images are supported.`;
  }
  if (file.size <= 0) return `${file.name}: File cannot be empty.`;
  const maxBytes = allowPdf ? MAX_VERIFICATION_BYTES : MAX_SERVICE_IMAGE_BYTES;
  if (file.size > maxBytes) {
    return `${file.name}: File exceeds the ${allowPdf ? '4 MB' : '5 MB'} limit.`;
  }
  return null;
}

export const servicesApi = {
  // Categories
  listCategories(): Promise<ServiceCategory[]> {
    return servicesRequest<ServiceCategory[]>('/services/categories', { authMode: 'none' });
  },

  // Discovery & Public Profiles
  browseProviders(params: ProviderDiscoveryParams = {}): Promise<PublicServiceProvider[]> {
    return servicesRequest<PublicServiceProvider[]>(
      `/services/providers${buildQuery(params as Record<string, string | number | boolean | undefined>)}`,
      { authMode: 'none' },
    );
  },

  browseVerifiedProviders(params: ProviderDiscoveryParams = {}): Promise<ServiceProviderPage> {
    return servicesRequest<ServiceProviderPage>(
      `/services/providers/verified${buildQuery(params as Record<string, string | number | boolean | undefined>)}`,
      { authMode: 'none' },
    );
  },

  getPublicProvider(providerId: number): Promise<PublicServiceProvider> {
    return servicesRequest<PublicServiceProvider>(`/services/providers/${providerId}`, {
      authMode: 'optional',
    });
  },

  getProviderListings(
    providerId: number,
    page = 1,
    pageSize = 20,
  ): Promise<ServiceListingPage> {
    return servicesRequest<ServiceListingPage>(
      `/services/providers/${providerId}/listings${buildQuery({ page, page_size: pageSize })}`,
      { authMode: 'optional' },
    );
  },

  // Authenticated Provider Profile & Areas
  getMyProfile(): Promise<ServiceProviderProfile> {
    return servicesRequest<ServiceProviderProfile>('/services/providers/me', {
      authMode: 'required',
    });
  },

  applyAsProvider(input: ServiceProviderApplyInput): Promise<ServiceProviderProfile> {
    return servicesRequest<ServiceProviderProfile>('/services/providers/apply', {
      method: 'POST',
      body: input,
      authMode: 'required',
    });
  },

  updateMyProfile(input: Partial<ServiceProviderApplyInput> & { is_active?: boolean }): Promise<ServiceProviderProfile> {
    return servicesRequest<ServiceProviderProfile>('/services/providers/me', {
      method: 'PATCH',
      body: input,
      authMode: 'required',
    });
  },

  listMyAreas(): Promise<ServiceArea[]> {
    return servicesRequest<ServiceArea[]>('/services/providers/me/areas', {
      authMode: 'required',
    });
  },

  createArea(input: ServiceAreaInput): Promise<ServiceArea> {
    return servicesRequest<ServiceArea>('/services/providers/me/areas', {
      method: 'POST',
      body: input,
      authMode: 'required',
    });
  },

  deleteArea(areaId: number): Promise<void> {
    return servicesRequest<void>(`/services/providers/me/areas/${areaId}`, {
      method: 'DELETE',
      authMode: 'required',
    });
  },

  // Verification
  getMyVerification(): Promise<ServiceProviderVerification> {
    return servicesRequest<ServiceProviderVerification>('/services/providers/me/verification', {
      authMode: 'required',
    });
  },

  upsertMyVerification(input: VerificationUpdateInput): Promise<ServiceProviderVerification> {
    return servicesRequest<ServiceProviderVerification>('/services/providers/me/verification', {
      method: 'PUT',
      body: input,
      authMode: 'required',
    });
  },

  submitMyVerification(): Promise<ServiceProviderVerification> {
    return servicesRequest<ServiceProviderVerification>(
      '/services/providers/me/verification/submit',
      { method: 'POST', authMode: 'required' },
    );
  },

  // Service Listings
  browseListings(params: ServiceListingBrowseParams = {}): Promise<ServiceListingPage> {
    return servicesRequest<ServiceListingPage>(
      `/services/listings${buildQuery(params as Record<string, string | number | boolean | undefined>)}`,
      { authMode: 'none' },
    );
  },

  getMyListings(status?: ServiceListingStatus, includeArchived = false): Promise<ServiceListing[]> {
    return servicesRequest<ServiceListing[]>(
      `/services/listings/mine${buildQuery({
        status,
        include_archived: includeArchived ? 'true' : undefined,
      })}`,
      { authMode: 'required' },
    );
  },

  createListing(input: ServiceListingCreateInput): Promise<ServiceListing> {
    return servicesRequest<ServiceListing>('/services/listings', {
      method: 'POST',
      body: input,
      authMode: 'required',
    });
  },

  updateListing(listingId: number, input: ServiceListingUpdateInput): Promise<ServiceListing> {
    return servicesRequest<ServiceListing>(`/services/listings/${listingId}`, {
      method: 'PATCH',
      body: input,
      authMode: 'required',
    });
  },

  activateListing(listingId: number): Promise<ServiceListing> {
    return servicesRequest<ServiceListing>(`/services/listings/${listingId}/activate`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  deactivateListing(listingId: number): Promise<ServiceListing> {
    return servicesRequest<ServiceListing>(`/services/listings/${listingId}/deactivate`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  archiveListing(listingId: number): Promise<ServiceListing> {
    return servicesRequest<ServiceListing>(`/services/listings/${listingId}/archive`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  // Storage uploads
  async uploadVerificationDocument(file: File): Promise<string> {
    const err = validateServiceMediaFile(file, true);
    if (err) throw new ServicesApiError(400, err);

    const supabase = createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      throw new ServicesApiError(401, 'Please sign in before uploading verification documents.');
    }

    const ext =
      file.type === 'application/pdf'
        ? 'pdf'
        : file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';
    const path = `${user.id}/verification/${crypto.randomUUID()}.${ext}`;
    const uploaded = await supabase.storage
      .from(VERIFICATION_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });
    if (uploaded.error) {
      throw new ServicesApiError(
        400,
        uploaded.error.message || 'Could not upload verification document.',
      );
    }
    return path;
  },

  async uploadServiceMediaImage(file: File, folder = 'services'): Promise<string> {
    const err = validateServiceMediaFile(file, false);
    if (err) throw new ServicesApiError(400, err);

    const supabase = createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      throw new ServicesApiError(401, 'Please sign in before uploading images.');
    }

    const ext =
      file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${user.id}/${folder}/${crypto.randomUUID()}.${ext}`;
    const uploaded = await supabase.storage
      .from(SERVICE_MEDIA_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });
    if (uploaded.error) {
      throw new ServicesApiError(400, uploaded.error.message || 'Could not upload image.');
    }
    return path;
  },
};
