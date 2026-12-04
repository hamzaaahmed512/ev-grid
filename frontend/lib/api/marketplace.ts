/**
 * EV Grid Vehicle & Parts Marketplace API Client
 * Connects directly to the FastAPI `/marketplace/*` endpoints and Supabase Storage.
 */

import { createClient } from '@/lib/supabase/client';

export const MARKETPLACE_API_BASE_URL =
  (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

export const MARKETPLACE_LISTINGS_BUCKET = 'marketplace-listings';
export const MAX_MARKETPLACE_IMAGE_BYTES = 5_242_880;
export const MAX_MARKETPLACE_LISTING_IMAGES = 10;
export const ALLOWED_MARKETPLACE_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type MarketplaceKind = 'vehicle' | 'part';
export type ListingCondition = 'NEW' | 'USED' | 'REFURBISHED' | 'FOR_PARTS';
export type ListingStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'PAUSED'
  | 'SOLD'
  | 'ARCHIVED'
  | 'PENDING_REVIEW'
  | 'REJECTED';
export type InquiryStatus = 'NEW' | 'READ' | 'REPLIED' | 'CLOSED' | 'SPAM';
export type MarketplaceSort = 'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'views';

export interface MarketplaceProfile {
  id: number;
  user_id: number;
  display_name: string;
  bio: string | null;
  city: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface MarketplaceProfileInput {
  display_name: string;
  bio?: string | null;
  city?: string | null;
  avatar_url?: string | null;
}

export interface MarketplaceCategory {
  id: number;
  parent_id: number | null;
  kind: MarketplaceKind;
  slug: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface MarketplaceSpecField {
  key: string;
  label: string;
  type: 'integer' | 'number' | 'string' | 'boolean';
  storage: 'column' | 'extra';
  required: boolean;
  unit: string | null;
  options: string[];
  min_value: number | null;
  max_value: number | null;
  description: string | null;
}

export interface MarketplaceCategorySpecResponse {
  category_id: number;
  kind: MarketplaceKind;
  slug: string;
  name: string;
  fields: MarketplaceSpecField[];
}

export interface VehicleSpec {
  listing_id?: number;
  model_year?: number | null;
  battery_capacity_kwh?: number | null;
  range_km?: number | null;
  mileage_km?: number | null;
  battery_health_percent?: number | null;
  charging_type?: string | null;
  battery_voltage_v?: number | null;
  motor_power_kw?: number | null;
  charging_time_hours?: number | null;
  extra_attributes?: Record<string, unknown>;
}

export interface PartSpec {
  listing_id?: number;
  part_number?: string | null;
  compatibility?: string | null;
  quantity: number;
  warranty_months?: number | null;
  extra_attributes?: Record<string, unknown>;
}

export interface ListingImage {
  id: number;
  listing_id: number;
  storage_path: string;
  public_url?: string | null;
  alt_text: string | null;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  sort_order: number;
  is_primary: boolean;
  created_at: string;
}

export interface ListingImageCreateInput {
  storage_path: string;
  alt_text?: string | null;
  mime_type: (typeof ALLOWED_MARKETPLACE_IMAGE_TYPES)[number];
  size_bytes: number;
  width?: number | null;
  height?: number | null;
  sort_order?: number;
  is_primary?: boolean;
}

export interface MarketplaceListing {
  id: number;
  seller_id: number;
  category_id: number;
  listing_type: MarketplaceKind;
  title: string;
  description: string;
  price: number;
  currency: string;
  condition: ListingCondition;
  brand: string | null;
  model: string | null;
  city: string;
  area: string | null;
  latitude: number | null;
  longitude: number | null;
  status: ListingStatus;
  is_featured: boolean;
  views_count: number;
  published_at: string | null;
  sold_at: string | null;
  created_at: string;
  updated_at: string;
  category: MarketplaceCategory | null;
  vehicle_spec: VehicleSpec | null;
  part_spec: PartSpec | null;
  images: ListingImage[];
}

export interface MarketplaceListingPage {
  items: MarketplaceListing[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface MarketplaceListingCreateInput {
  listing_type: MarketplaceKind;
  category_id: number;
  title: string;
  description: string;
  price: number;
  condition: ListingCondition;
  brand?: string | null;
  model?: string | null;
  city: string;
  area?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  vehicle_spec?: VehicleSpec | null;
  part_spec?: PartSpec | null;
}

export interface MarketplaceListingUpdateInput {
  category_id?: number;
  title?: string;
  description?: string;
  price?: number;
  condition?: ListingCondition;
  brand?: string | null;
  model?: string | null;
  city?: string;
  area?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  vehicle_spec?: VehicleSpec | null;
  part_spec?: PartSpec | null;
}

export interface MarketplaceFavorite {
  user_id: number;
  listing_id: number;
  created_at: string;
  listing: MarketplaceListing | null;
}

export interface MarketplaceInquiry {
  id: number;
  listing_id: number;
  buyer_id: number;
  seller_id: number;
  message: string;
  contact_phone: string | null;
  status: InquiryStatus;
  seller_reply: string | null;
  replied_at: string | null;
  created_at: string;
  updated_at: string;
  listing_title: string | null;
}

export interface MarketplaceBrowseParams {
  listing_type?: MarketplaceKind;
  category_id?: number;
  category_slug?: string;
  city?: string;
  area?: string;
  location?: string;
  condition?: ListingCondition;
  brand?: string;
  q?: string;
  min_price?: number;
  max_price?: number;
  sort?: MarketplaceSort;
  page?: number;
  page_size?: number;
}

export class MarketplaceApiError extends Error {
  public status: number;
  public fieldErrors: Record<string, string>;

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = 'MarketplaceApiError';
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

function parseErrorPayload(payload: unknown, status: number): MarketplaceApiError {
  if (!payload || typeof payload !== 'object') {
    return new MarketplaceApiError(
      status,
      status >= 500
        ? 'The marketplace service could not complete this request. Please try again.'
        : 'The request failed.',
    );
  }
  const obj = payload as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};

  if (typeof obj.detail === 'string') {
    return new MarketplaceApiError(status, obj.detail);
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
    return new MarketplaceApiError(
      status,
      messages[0] || 'Please review the highlighted fields and try again.',
      fieldErrors,
    );
  }
  if (typeof obj.error === 'string') {
    return new MarketplaceApiError(status, obj.error);
  }
  if (typeof obj.message === 'string') {
    return new MarketplaceApiError(status, obj.message);
  }
  return new MarketplaceApiError(status, 'The request failed.');
}

async function marketplaceRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    authMode?: 'required' | 'optional' | 'none';
    formData?: FormData;
  } = {},
): Promise<T> {
  const { method = 'GET', body, authMode = 'optional', formData } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (authMode !== 'none') {
    const token = await readAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (authMode === 'required') {
      throw new MarketplaceApiError(401, 'Please sign in to continue.');
    }
  }

  if (!formData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${MARKETPLACE_API_BASE_URL}${path}`, {
      method,
      headers,
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new MarketplaceApiError(
      0,
      'Unable to reach the marketplace API. Verify the backend server is running and try again.',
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
    throw new MarketplaceApiError(
      response.status,
      response.status >= 500
        ? 'The marketplace server encountered an error. Please try again.'
        : 'Received an invalid response from the marketplace server.',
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

export function resolveListingImageUrl(
  image: Pick<ListingImage, 'public_url' | 'storage_path'>,
): string | null {
  if (image.public_url) return image.public_url;
  const baseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl || baseUrl.includes('placeholder') || !image.storage_path) return null;
  const cleanPath = image.storage_path.trim().replace(/^\/+/, '');
  return `${baseUrl}/storage/v1/object/public/${MARKETPLACE_LISTINGS_BUCKET}/${cleanPath}`;
}

async function readImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof window === 'undefined') return null;
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number } | null>(resolve => {
      const img = new window.Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve(null);
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function validateClientImageFile(file: File): string | null {
  if (
    !ALLOWED_MARKETPLACE_IMAGE_TYPES.includes(
      file.type as (typeof ALLOWED_MARKETPLACE_IMAGE_TYPES)[number],
    )
  ) {
    return `${file.name}: Only JPEG, PNG, and WebP photographs are supported.`;
  }
  if (file.size <= 0) {
    return `${file.name}: Image file cannot be empty.`;
  }
  if (file.size > MAX_MARKETPLACE_IMAGE_BYTES) {
    return `${file.name}: Image exceeds the 5 MB size limit.`;
  }
  return null;
}

export function formatPkr(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(Number(amount))) return 'PKR —';
  return `PKR ${Number(amount).toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
}

export function conditionLabel(condition: ListingCondition | string): string {
  switch (condition) {
    case 'NEW':
      return 'New';
    case 'USED':
      return 'Used';
    case 'REFURBISHED':
      return 'Refurbished';
    case 'FOR_PARTS':
      return 'For parts';
    default:
      return condition;
  }
}

export function statusLabel(status: ListingStatus | string): string {
  switch (status) {
    case 'DRAFT':
      return 'Draft';
    case 'ACTIVE':
      return 'Active';
    case 'PAUSED':
      return 'Paused';
    case 'SOLD':
      return 'Sold';
    case 'ARCHIVED':
      return 'Archived';
    case 'PENDING_REVIEW':
      return 'Pending review';
    case 'REJECTED':
      return 'Rejected';
    default:
      return status;
  }
}

export const marketplaceApi = {
  // Categories
  listCategories(kind?: MarketplaceKind, parentId?: number): Promise<MarketplaceCategory[]> {
    return marketplaceRequest<MarketplaceCategory[]>(
      `/marketplace/categories${buildQuery({ kind, parent_id: parentId })}`,
      { authMode: 'none' },
    );
  },

  getCategorySpecFields(categoryId: number): Promise<MarketplaceCategorySpecResponse> {
    return marketplaceRequest<MarketplaceCategorySpecResponse>(
      `/marketplace/categories/${categoryId}/spec-fields`,
      { authMode: 'none' },
    );
  },

  // Profiles
  getMyProfile(): Promise<MarketplaceProfile> {
    return marketplaceRequest<MarketplaceProfile>('/marketplace/profiles/me', {
      authMode: 'required',
    });
  },

  upsertMyProfile(input: MarketplaceProfileInput): Promise<MarketplaceProfile> {
    return marketplaceRequest<MarketplaceProfile>('/marketplace/profiles/me', {
      method: 'PUT',
      body: input,
      authMode: 'required',
    });
  },

  getPublicProfile(userId: number): Promise<MarketplaceProfile> {
    return marketplaceRequest<MarketplaceProfile>(`/marketplace/profiles/${userId}`, {
      authMode: 'none',
    });
  },

  // Discovery & Listing CRUD
  browseListings(params: MarketplaceBrowseParams = {}): Promise<MarketplaceListingPage> {
    return marketplaceRequest<MarketplaceListingPage>(
      `/marketplace/listings${buildQuery(params as Record<string, string | number | undefined>)}`,
      { authMode: 'none' },
    );
  },

  getMyListings(status?: ListingStatus, includeArchived = false): Promise<MarketplaceListing[]> {
    return marketplaceRequest<MarketplaceListing[]>(
      `/marketplace/listings/mine${buildQuery({
        status,
        include_archived: includeArchived ? 'true' : undefined,
      })}`,
      { authMode: 'required' },
    );
  },

  getListing(listingId: number): Promise<MarketplaceListing> {
    return marketplaceRequest<MarketplaceListing>(`/marketplace/listings/${listingId}`, {
      authMode: 'optional',
    });
  },

  createListing(input: MarketplaceListingCreateInput): Promise<MarketplaceListing> {
    return marketplaceRequest<MarketplaceListing>('/marketplace/listings', {
      method: 'POST',
      body: input,
      authMode: 'required',
    });
  },

  updateListing(
    listingId: number,
    input: MarketplaceListingUpdateInput,
  ): Promise<MarketplaceListing> {
    return marketplaceRequest<MarketplaceListing>(`/marketplace/listings/${listingId}`, {
      method: 'PATCH',
      body: input,
      authMode: 'required',
    });
  },

  activateListing(listingId: number): Promise<MarketplaceListing> {
    return marketplaceRequest<MarketplaceListing>(`/marketplace/listings/${listingId}/activate`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  pauseListing(listingId: number): Promise<MarketplaceListing> {
    return marketplaceRequest<MarketplaceListing>(`/marketplace/listings/${listingId}/pause`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  markListingSold(listingId: number): Promise<MarketplaceListing> {
    return marketplaceRequest<MarketplaceListing>(`/marketplace/listings/${listingId}/sold`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  archiveListing(listingId: number): Promise<MarketplaceListing> {
    return marketplaceRequest<MarketplaceListing>(`/marketplace/listings/${listingId}/archive`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  deleteListing(listingId: number): Promise<void> {
    return marketplaceRequest<void>(`/marketplace/listings/${listingId}`, {
      method: 'DELETE',
      authMode: 'required',
    });
  },

  // Images
  registerListingImage(
    listingId: number,
    input: ListingImageCreateInput,
  ): Promise<ListingImage> {
    return marketplaceRequest<ListingImage>(`/marketplace/listings/${listingId}/images`, {
      method: 'POST',
      body: input,
      authMode: 'required',
    });
  },

  async uploadListingImageFile(
    listingId: number,
    file: File,
    options: { alt_text?: string; sort_order?: number; is_primary?: boolean } = {},
  ): Promise<ListingImage> {
    const clientValidation = validateClientImageFile(file);
    if (clientValidation) {
      throw new MarketplaceApiError(400, clientValidation);
    }

    const dimensions = await readImageDimensions(file);
    const supabase = createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new MarketplaceApiError(401, 'Please sign in before uploading photographs.');
    }

    const ext =
      file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `${user.id}/${listingId}/${crypto.randomUUID()}.${ext}`;

    const uploaded = await supabase.storage
      .from(MARKETPLACE_LISTINGS_BUCKET)
      .upload(storagePath, file, { contentType: file.type, upsert: false });

    if (!uploaded.error) {
      try {
        return await this.registerListingImage(listingId, {
          storage_path: storagePath,
          alt_text: options.alt_text || undefined,
          mime_type: file.type as (typeof ALLOWED_MARKETPLACE_IMAGE_TYPES)[number],
          size_bytes: file.size,
          width: dimensions?.width ?? null,
          height: dimensions?.height ?? null,
          sort_order: options.sort_order ?? 0,
          is_primary: options.is_primary ?? false,
        });
      } catch (err) {
        await supabase.storage.from(MARKETPLACE_LISTINGS_BUCKET).remove([storagePath]);
        throw err;
      }
    }

    // Fallback to FastAPI multipart upload if direct storage upload is unavailable.
    const formData = new FormData();
    formData.append('file', file);
    if (options.alt_text) formData.append('alt_text', options.alt_text);
    formData.append('sort_order', String(options.sort_order ?? 0));
    formData.append('is_primary', String(Boolean(options.is_primary)));
    if (dimensions?.width) formData.append('width', String(dimensions.width));
    if (dimensions?.height) formData.append('height', String(dimensions.height));

    return marketplaceRequest<ListingImage>(
      `/marketplace/listings/${listingId}/images/upload`,
      {
        method: 'POST',
        formData,
        authMode: 'required',
      },
    );
  },

  setPrimaryImage(listingId: number, imageId: number): Promise<ListingImage> {
    return marketplaceRequest<ListingImage>(
      `/marketplace/listings/${listingId}/images/${imageId}/primary`,
      { method: 'POST', authMode: 'required' },
    );
  },

  deleteListingImage(listingId: number, imageId: number): Promise<void> {
    return marketplaceRequest<void>(`/marketplace/listings/${listingId}/images/${imageId}`, {
      method: 'DELETE',
      authMode: 'required',
    });
  },

  // Favorites
  listFavorites(): Promise<MarketplaceFavorite[]> {
    return marketplaceRequest<MarketplaceFavorite[]>('/marketplace/favorites', {
      authMode: 'required',
    });
  },

  addFavorite(listingId: number): Promise<MarketplaceFavorite> {
    return marketplaceRequest<MarketplaceFavorite>(
      `/marketplace/listings/${listingId}/favorite`,
      { method: 'POST', authMode: 'required' },
    );
  },

  removeFavorite(listingId: number): Promise<void> {
    return marketplaceRequest<void>(`/marketplace/listings/${listingId}/favorite`, {
      method: 'DELETE',
      authMode: 'required',
    });
  },

  // Inquiries
  listInquiries(params: {
    box?: 'received' | 'sent';
    status?: InquiryStatus;
    listing_id?: number;
  } = {}): Promise<MarketplaceInquiry[]> {
    return marketplaceRequest<MarketplaceInquiry[]>(
      `/marketplace/inquiries${buildQuery(params)}`,
      { authMode: 'required' },
    );
  },

  createInquiry(
    listingId: number,
    input: { message: string; contact_phone?: string | null },
  ): Promise<MarketplaceInquiry> {
    return marketplaceRequest<MarketplaceInquiry>(
      `/marketplace/listings/${listingId}/inquiries`,
      { method: 'POST', body: input, authMode: 'required' },
    );
  },

  replyToInquiry(inquiryId: number, sellerReply: string): Promise<MarketplaceInquiry> {
    return marketplaceRequest<MarketplaceInquiry>(
      `/marketplace/inquiries/${inquiryId}/reply`,
      { method: 'POST', body: { seller_reply: sellerReply }, authMode: 'required' },
    );
  },

  updateInquiryStatus(
    inquiryId: number,
    status: 'READ' | 'CLOSED' | 'SPAM',
  ): Promise<MarketplaceInquiry> {
    return marketplaceRequest<MarketplaceInquiry>(
      `/marketplace/inquiries/${inquiryId}/status`,
      { method: 'PATCH', body: { status }, authMode: 'required' },
    );
  },

  // Report listing
  reportListing(
    listingId: number,
    input: { reason: string; details?: string | null },
  ): Promise<{ id: number; listing_id: number; reason: string; status: 'REPORTED'; created_at: string }> {
    return marketplaceRequest(
      `/marketplace/listings/${listingId}/report`,
      { method: 'POST', body: input, authMode: 'required' },
    );
  },
};
