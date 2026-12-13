export const upcomingFeatures = {
  'mobile-app': 'EV Grid Mobile App',
  products: 'Products',
  'support-tickets': 'Support Tickets',
  newsletter: 'Newsletter',
} as const;

export type UpcomingFeature = keyof typeof upcomingFeatures;

export function isUpcomingFeature(value: string): value is UpcomingFeature {
  return Object.prototype.hasOwnProperty.call(upcomingFeatures, value);
}
