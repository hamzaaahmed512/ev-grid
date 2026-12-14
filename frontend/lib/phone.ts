/**
 * Pakistani mobile numbers: exactly 11 digits starting with 03, e.g. 03001234567.
 * One rule for every phone field, in the browser and on the server.
 */
export const PHONE_REGEX = /^03\d{9}$/;
export const PHONE_PATTERN = '03[0-9]{9}';
export const PHONE_MESSAGE = 'Enter an 11-digit mobile number starting with 03, e.g. 03001234567.';
export const PHONE_PLACEHOLDER = '03001234567';

/** Digits only, so spaces and dashes typed by people (or pasted) don't count against them. */
export function phoneDigits(raw: string | null | undefined) {
  return String(raw ?? '').replace(/\D/g, '');
}

/** Show older saved numbers (+92 300 1234567) in the new 03… form. */
export function toLocalPhone(raw: string | null | undefined) {
  const digits = phoneDigits(raw);
  if (/^923\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^00923\d{9}$/.test(digits)) return `0${digits.slice(4)}`;
  return digits.slice(0, 11);
}

export function isValidPhone(raw: string | null | undefined) {
  return PHONE_REGEX.test(String(raw ?? ''));
}

/** Spread onto an <input>: numeric keypad, 11 characters max, and the shared error message. */
export const phoneInputProps = {
  type: 'tel',
  inputMode: 'numeric',
  autoComplete: 'tel-national',
  pattern: PHONE_PATTERN,
  // No maxLength: it would cut pasted "0300-123 4567" before the dashes are removed. onChange keeps 11 digits.
  placeholder: PHONE_PLACEHOLDER,
  title: PHONE_MESSAGE,
  'data-pattern-message': PHONE_MESSAGE,
} as const;
