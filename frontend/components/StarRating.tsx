'use client';

import { useState, type KeyboardEvent } from 'react';
import { Star } from 'lucide-react';

type StarRatingProps = {
  value: number;
  mode?: 'display' | 'input';
  onChange?: (nextRating: number) => void;
  size?: number;
  label?: string;
  disabled?: boolean;
};

export default function StarRating({
  value,
  mode = 'display',
  onChange,
  size = 16,
  label = 'Rating',
  disabled = false,
}: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const activeValue = mode === 'input' && hovered !== null ? hovered : Math.max(0, Math.min(5, Math.round(value)));

  if (mode === 'display') {
    const filled = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
    return (
      <span
        className="inline-flex items-center gap-0.5"
        aria-label={`${label}: ${Number(value || 0).toFixed(1)} out of 5 stars`}
      >
        {[1, 2, 3, 4, 5].map(star => (
          <Star
            key={star}
            size={size}
            aria-hidden="true"
            fill={star <= filled ? 'currentColor' : 'none'}
          />
        ))}
      </span>
    );
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: number) {
    if (disabled || !onChange) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onChange(current >= 5 ? 1 : current + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onChange(current <= 1 ? 5 : current - 1);
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex items-center gap-1"
      onMouseLeave={() => setHovered(null)}
    >
      {[1, 2, 3, 4, 5].map(star => {
        const selected = Number(value) === star;
        const lit = star <= activeValue;
        const starText = `${star} ${star === 1 ? 'star' : 'stars'}`;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={starText}
            disabled={disabled}
            onMouseEnter={() => {
              if (!disabled) setHovered(star);
            }}
            onFocus={() => {
              if (!disabled) setHovered(star);
            }}
            onClick={() => {
              if (!disabled && onChange) onChange(star);
            }}
            onKeyDown={e => handleKeyDown(e, star)}
            className="btn btn-outline"
            style={{
              padding: '6px 8px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Star
              size={size}
              aria-hidden="true"
              fill={lit ? 'currentColor' : 'none'}
            />
            <span className="sr-only">{starText}</span>
          </button>
        );
      })}
    </div>
  );
}