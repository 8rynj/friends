/**
 * The in-person connect code shared by NFC bump and QR bump (Spec §5B Method 1).
 *
 * Both carry the same text, `knowable:<personId>`: an NFC sticker holds it as
 * an NDEF text record (src/nfc/tapConnect.ts), and the "Show my code" screen
 * (app/qr.tsx) renders it as a QR code. Scanning either one only identifies
 * who's there. Connecting still goes through `previewCandidate` and an
 * explicit Connect tap, the same as a bump.
 *
 * In a live build the QR doesn't carry a profile id at all. It carries a
 * random code from `issue_connect_code` (`knowable:code:<code>`), which
 * expires after 5 minutes and dies as soon as its owner shows a new one, so a
 * screenshot stops working (supabase/migrations/0007_expiring_connect_codes.sql).
 * The plain `knowable:<id>` form is what NFC stickers and the offline mock
 * build use.
 */
export const CONNECT_PREFIX = 'knowable:';
const TIMED_PREFIX = `${CONNECT_PREFIX}code:`;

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

/** What a scanned QR points at: a person directly (NFC/mock) or a timed code (live). */
export type ScannedCode = { kind: 'person'; id: string } | { kind: 'timed'; code: string };

/** Server codes are 32 hex characters (a uuid with the dashes taken out). */
const TIMED_PATTERN = /^[0-9a-f]{32}$/;

/** The text to put in a QR for a code from `issue_connect_code`. */
export function encodeTimedCode(code: string): string {
  return `${TIMED_PREFIX}${code}`;
}

/** Reads either form of QR. Null when it isn't one of ours. */
export function parseScannedCode(raw: string | null | undefined): ScannedCode | null {
  if (!raw) return null;
  const text = raw.trim();
  if (text.startsWith(TIMED_PREFIX)) {
    const code = text.slice(TIMED_PREFIX.length);
    return TIMED_PATTERN.test(code) ? { kind: 'timed', code } : null;
  }
  const id = parseConnectCode(text);
  return id ? { kind: 'person', id } : null;
}
