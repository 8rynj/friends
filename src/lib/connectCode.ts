/**
 * The in-person connect code shared by NFC bump and QR bump (Spec §5B Method 1).
 *
 * Both carry the same text, `knowable:<personId>`: an NFC sticker holds it as
 * an NDEF text record (src/nfc/tapConnect.ts), and the "Show my code" screen
 * (app/qr.tsx) renders it as a QR code. Scanning either one only identifies
 * who's there. Connecting still goes through `previewCandidate` and an
 * explicit Connect tap, the same as a bump.
 *
 * The id is the person's stable profile id (`auth.uid()` when signed in), so
 * a screenshot of someone's code keeps working. A short-lived, server-issued
 * token would close that gap; see the QR bump PR for the trade-off.
 */
export const CONNECT_PREFIX = 'knowable:';

/** Ids are uuids when signed in and short slugs (`theo`) in the mock pool. */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** The text to put in a QR code or NFC tag for this person. */
export function encodeConnectCode(personId: string): string {
  return `${CONNECT_PREFIX}${personId}`;
}

/**
 * The person id a scanned code points at, or null when the text isn't one of
 * ours (a URL, someone else's QR, a malformed or empty id).
 */
export function parseConnectCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text.startsWith(CONNECT_PREFIX)) return null;
  const id = text.slice(CONNECT_PREFIX.length);
  return ID_PATTERN.test(id) ? id : null;
}
