'use client';

import { useEffect, useState } from 'react';
import { recommendationsApi } from '@/lib/api/recommendations';

interface SuggestedPriceHintProps {
  stationId: string | number;
  baseTariff: string | number | null | undefined;
  fallbackTariff?: number;
  onAccept: (suggestedPrice: number) => void;
  onEdit?: () => void;
}

export default function SuggestedPriceHint({
  stationId,
  baseTariff,
  fallbackTariff = 95,
  onAccept,
  onEdit,
}: SuggestedPriceHintProps) {
  const [suggested, setSuggested] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const numeric = Number(baseTariff);
  const effectiveTariff =
    baseTariff !== '' && baseTariff != null && Number.isFinite(numeric) && numeric >= 0
      ? numeric
      : fallbackTariff;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      recommendationsApi
        .priceSuggestion(
          {
            station_id: stationId,
            base_tariff_pkr: effectiveTariff,
          },
          controller.signal
        )
        .then((res) => {
          if (!controller.signal.aborted) {
            setSuggested(res.suggested_price_pkr);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSuggested(null);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [stationId, effectiveTariff]);

  if (loading && suggested == null) {
    return (
      <div role="status" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
        Loading price suggestion…
      </div>
    );
  }

  if (suggested == null) {
    return null;
  }

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
        marginTop: 6,
        padding: '6px 10px',
        borderRadius: 8,
        background: '#f0fdfa',
        border: '1px solid #99f6e4',
        fontSize: 12,
      }}
    >
      <span style={{ fontWeight: 600, color: '#0f766e' }}>
        Suggested: {suggested} PKR/kWh
      </span>
      <button
        type="button"
        onClick={() => onAccept(suggested)}
        className="btn btn-primary btn-sm"
        style={{ padding: '3px 10px', fontSize: 12 }}
      >
        Accept
      </button>
      <button
        type="button"
        onClick={() => onEdit?.()}
        className="btn btn-outline btn-sm"
        style={{ padding: '3px 10px', fontSize: 12 }}
      >
        Edit
      </button>
    </div>
  );
}
