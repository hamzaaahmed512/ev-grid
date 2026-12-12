export function reservationId(value: string | string[] | null | undefined): number | undefined {
  if (typeof value !== 'string' || !/^[1-9]\d{0,15}$/.test(value)) return;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : undefined;
}

export function reservationDestination(id: number) {
  return `/?section=Find+Chargers&reserve=${id}`;
}

export function currentReservationReturn() {
  if (typeof window === 'undefined' || window.location.pathname !== '/login') return null;
  const id = reservationId(new URLSearchParams(window.location.search).get('reserve'));
  return id ? reservationDestination(id) : null;
}
