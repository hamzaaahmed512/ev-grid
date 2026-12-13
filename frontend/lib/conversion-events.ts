type ConversionEvent = 'search_started' | 'location_allowed' | 'station_viewed' | 'reserve_clicked' | 'signup_started' | 'app_download';

// The site does not load a paid analytics provider. A consented integration can subscribe here.
export function trackConversion(name: ConversionEvent) {
  window.dispatchEvent(new CustomEvent('ev-grid:conversion', { detail: { name } }));
}
