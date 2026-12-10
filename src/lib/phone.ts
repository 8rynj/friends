/**
 * Phone-number helpers shared by the auth screens (send/verify OTP) and the
 * invite/claim flow, so both sides agree on the same E.164 shape Supabase
 * phone auth expects.
 */

/**
 * Normalize typed input to E.164. With a leading "+", the digits are kept as
 * typed. Without one, only the unambiguous North American forms are accepted:
 * 10 digits (area code first, 2-9) or 11 digits starting with 1 get "+1".
 * Anything else comes back without a "+" so `isValidPhone` rejects it and the
 * screen asks for a country code. Blindly prefixing "+" used to turn a US
 * "5551234567" into a valid-looking "+55…" (Brazil) number: the code went to
 * a stranger and sign-in just never arrived.
 */
export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return `+${digits}`;
  if (/^[2-9]\d{9}$/.test(digits)) return `+1${digits}`;
  if (/^1[2-9]\d{9}$/.test(digits)) return `+${digits}`;
  return digits;
}

/** E.164: "+" followed by 8–15 digits, first digit non-zero. */
export function isValidPhone(phone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(phone);
}
