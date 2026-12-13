'use client';

import { useId } from 'react';
import { Check } from 'lucide-react';
import { PRESET_AVATARS } from '@/lib/avatars';
import styles from './AvatarPicker.module.css';

type Props = {
  /** The selected avatar URL, or '' for none. */
  value: string;
  onChange: (src: string) => void;
  legend?: string;
  /** Extra first option, e.g. the photo already on the account. */
  current?: { src: string; label: string };
  disabled?: boolean;
};

export default function AvatarPicker({ value, onChange, legend = 'Or choose an avatar', current, disabled }: Props) {
  const name = useId();
  const options = current ? [current, ...PRESET_AVATARS] : PRESET_AVATARS;
  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend>{legend}</legend>
      <div className={styles.options}>
        {options.map(option => (
          <label key={option.src} className={styles.option} title={option.label}>
            <input type="radio" name={name} value={option.src} checked={value === option.src}
              onChange={() => onChange(option.src)} />
            {/* eslint-disable-next-line @next/next/no-img-element -- small static or remote avatar */}
            <img src={option.src} alt="" width={64} height={64} loading="lazy" />
            <span className="sr-only">{option.label}</span>
            <span className={styles.tick} aria-hidden="true"><Check size={13} strokeWidth={3} /></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
