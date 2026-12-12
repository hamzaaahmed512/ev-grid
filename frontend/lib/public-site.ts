export const siteUrl = 'https://ev-grid-eta.vercel.app';

export function stationShareUrl(id: number) {
  return `${siteUrl}/?section=Find+Chargers&station=${id}`;
}

export function whatsappStationUrl(id: number, name: string) {
  return `https://wa.me/?text=${encodeURIComponent(`Find ${name} on EV Grid: ${stationShareUrl(id)}`)}`;
}
