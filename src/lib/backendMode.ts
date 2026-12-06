/**
 * Which backend the app is running against — surfaced by the dev-only
 * `DevBackendBadge` so "is this mock data or my real project?" is never a
 * guess. Pure so it can be unit-tested; `src/lib/supabase.ts` decides
 * configuration from the same two env vars.
 *
 * Note this reflects *configuration*, not reachability: a configured-but-down
 * project still reads as live here. `npm run check:supabase` is the reachability
 * + schema check.
 */
export type BackendMode =
  | { kind: 'mock'; label: string }
  | { kind: 'live'; label: string; projectRef: string };

export function getBackendMode(url: string | undefined, anonKey: string | undefined): BackendMode {
  if (!url || !anonKey) return { kind: 'mock', label: 'Mock data' };
  return { kind: 'live', label: `Live Supabase · ${projectRefFromUrl(url)}`, projectRef: projectRefFromUrl(url) };
}

/** `https://abcd1234.supabase.co` → `abcd1234`; any other host (self-hosted, localhost) is returned as-is. */
export function projectRefFromUrl(url: string): string {
  let host = url;
  try {
    host = new URL(url).host;
  } catch {
    return url;
  }
  const m = /^([a-z0-9]+)\.supabase\.(co|in)$/i.exec(host);
  return m ? m[1] : host;
}
