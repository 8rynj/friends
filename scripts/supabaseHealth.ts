/**
 * Supabase health check — the pure core behind `npm run check:supabase`
 * (scripts/check-supabase.ts is the CLI that wires it to a real client).
 *
 * Goal: answer "is the app actually talking to a backend, and is that backend
 * on the schema this code expects?" without needing a signed-in session or the
 * service-role key. Everything here runs with the same anon/publishable key the
 * app ships with, and never writes:
 *
 * - Tables/columns are probed with `select <cols> limit 0`. RLS makes that
 *   return `[]` for an anon caller when the table exists; PostgREST answers
 *   PGRST205 (or 42P01 on older versions) when it doesn't, and 42703 for a
 *   missing column.
 * - RPCs are probed with a GET call (`rpc(fn, args, { get: true })`). PostgREST
 *   runs GET function calls in a READ ONLY transaction, so even a function that
 *   would insert can't change anything — it just errors. The only answer that
 *   means "not deployed" is PGRST202 (no function with that name + argument
 *   names). Any other answer — data, "not signed in", permission denied,
 *   read-only violation — proves the function exists with that signature.
 *   Functions whose whole job is side effects (dispatch_due_nudges,
 *   _dispatch_push) are deliberately not called.
 *
 * Each migration contributes markers that only exist once it has run, so the
 * output reads as "applied through 000N".
 */

export interface ProbeError {
  code?: string;
  message: string;
  /** HTTP status, when the error came from an HTTP response. */
  status?: number;
}

export type ProbeResult = { error: ProbeError | null };

/** The handful of operations the checks need — a real Supabase client or a test fake. */
export interface HealthProbe {
  /** `select <columns> from <table> limit 0`. */
  select(table: string, columns: string): Promise<ProbeResult>;
  /** Read-only (GET) RPC call. */
  rpc(fn: string, args: Record<string, string>): Promise<ProbeResult>;
  /** GET an auth endpoint under /auth/v1 (e.g. `health`, `settings`). */
  auth(path: 'health' | 'settings'): Promise<{ ok: boolean; status: number; body: unknown }>;
}

export type Expectation =
  | { kind: 'table'; table: string; columns?: string }
  | { kind: 'column-absent'; table: string; column: string }
  | { kind: 'rpc'; fn: string; args: Record<string, string> }
  | { kind: 'rpc-absent'; fn: string; args: Record<string, string>; why: string };

export interface MigrationCheck {
  migration: string;
  expect: Expectation[];
}

// A syntactically valid uuid that will never match a real row.
const NIL = '00000000-0000-0000-0000-000000000000';

/**
 * What each migration in supabase/migrations/ leaves behind. Keep in sync
 * when adding a migration: add an entry with something that only exists (or
 * only stops existing) once it has run.
 */
export const MIGRATION_CHECKS: MigrationCheck[] = [
  {
    migration: '0001_baseline',
    expect: [
      { kind: 'table', table: 'profiles' },
      { kind: 'table', table: 'connections' },
      { kind: 'table', table: 'connection_members' },
      { kind: 'table', table: 'contact_log' },
      { kind: 'table', table: 'handles' },
      { kind: 'table', table: 'nudges' },
      { kind: 'table', table: 'pending_connections' },
      { kind: 'rpc', fn: 'search_profiles', args: { q: 'zz-health-check' } },
      { kind: 'rpc', fn: 'log_outreach', args: { p_connection: NIL, p_what: 'health-check' } },
    ],
  },
  {
    migration: '0002_extend',
    expect: [
      { kind: 'table', table: 'requests' },
      { kind: 'rpc', fn: 'accept_request', args: { p_request: NIL } },
    ],
  },
  {
    migration: '0003_connect_creation',
    expect: [
      { kind: 'rpc', fn: 'get_profile_preview', args: { p_id: NIL } },
      { kind: 'rpc', fn: 'preview_pending_connection', args: { p_token: 'zz-health-check' } },
      { kind: 'rpc', fn: 'claim_pending_connection', args: { p_token: 'zz-health-check' } },
      { kind: 'rpc', fn: 'list_incoming_requests', args: {} },
      { kind: 'rpc', fn: 'confirm_connection', args: { other: NIL, p_method: 'search' } },
    ],
  },
  {
    migration: '0004_push_notifications',
    expect: [{ kind: 'table', table: 'push_tokens' }],
  },
  {
    migration: '0005_crush',
    expect: [
      { kind: 'table', table: 'crushes' },
      { kind: 'rpc', fn: 'toggle_crush', args: { p_connection: NIL } },
    ],
  },
  {
    migration: '0006_notes_drop_met_context',
    expect: [
      { kind: 'table', table: 'connection_notes', columns: 'connection_id,owner_id,body' },
      { kind: 'table', table: 'requests', columns: 'message' },
      { kind: 'column-absent', table: 'connections', column: 'met_context' },
      { kind: 'column-absent', table: 'requests', column: 'met_context' },
      {
        kind: 'rpc-absent',
        fn: 'confirm_connection',
        args: { other: NIL, p_met_context: '{}' },
        why: 'the old met_context overload should be dropped',
      },
    ],
  },
  {
    // Also revokes direct confirm_connection from clients, which a read-only
    // anon probe can't see (it was already "permission denied" for anon).
    migration: '0007_expiring_connect_codes',
    expect: [
      { kind: 'table', table: 'connect_codes' },
      { kind: 'rpc', fn: 'preview_connect_code', args: { p_code: 'zz-health-check' } },
      { kind: 'rpc', fn: 'redeem_connect_code', args: { p_code: 'zz-health-check' } },
    ],
  },
];

export type Status = 'pass' | 'fail' | 'warn';

export interface CheckLine {
  status: Status;
  label: string;
  detail?: string;
}

export interface MigrationReport {
  migration: string;
  lines: CheckLine[];
  ok: boolean;
}

export interface HealthReport {
  connection: CheckLine[];
  migrations: MigrationReport[];
  /** Last migration whose checks (and every earlier one's) all pass, or null. */
  appliedThrough: string | null;
  ok: boolean;
}

const isMissingTable = (e: ProbeError) =>
  e.code === 'PGRST205' || e.code === '42P01' || /could not find the table|does not exist/i.test(e.message);
const isMissingColumn = (e: ProbeError) => e.code === '42703' || e.code === 'PGRST204';
const isMissingFunction = (e: ProbeError) => e.code === 'PGRST202';
/** The gateway / PostgREST rejected the key itself — nothing else is meaningful then. */
export const isKeyRejected = (e: ProbeError) =>
  e.code === 'PGRST301' || e.code === 'PGRST302' || ((e.status === 401 || e.status === 403) && !e.code);

const describe = (e: ProbeError) => (e.code ? `${e.code}: ${e.message}` : e.message);

export async function checkExpectation(probe: HealthProbe, x: Expectation): Promise<CheckLine> {
  switch (x.kind) {
    case 'table': {
      const cols = x.columns ?? '*';
      const label = x.columns ? `table ${x.table} (${x.columns})` : `table ${x.table}`;
      const { error } = await probe.select(x.table, cols);
      if (!error) return { status: 'pass', label };
      if (isMissingTable(error)) return { status: 'fail', label, detail: 'missing' };
      if (isMissingColumn(error)) return { status: 'fail', label, detail: `column missing — ${describe(error)}` };
      return { status: 'fail', label, detail: describe(error) };
    }
    case 'column-absent': {
      const label = `${x.table}.${x.column} dropped`;
      const { error } = await probe.select(x.table, x.column);
      if (error && isMissingColumn(error)) return { status: 'pass', label };
      if (!error) return { status: 'fail', label, detail: 'column still exists' };
      return { status: 'fail', label, detail: describe(error) };
    }
    case 'rpc': {
      const label = `rpc ${x.fn}(${Object.keys(x.args).join(', ')})`;
      const { error } = await probe.rpc(x.fn, x.args);
      if (error && isMissingFunction(error)) return { status: 'fail', label, detail: 'missing' };
      if (error && isKeyRejected(error)) return { status: 'fail', label, detail: describe(error) };
      return { status: 'pass', label };
    }
    case 'rpc-absent': {
      const label = `rpc ${x.fn}(${Object.keys(x.args).join(', ')}) removed`;
      const { error } = await probe.rpc(x.fn, x.args);
      if (error && isMissingFunction(error)) return { status: 'pass', label };
      return { status: 'fail', label, detail: `still callable — ${x.why}` };
    }
  }
}

export async function checkConnection(probe: HealthProbe): Promise<{ lines: CheckLine[]; reachable: boolean }> {
  const lines: CheckLine[] = [];

  let health;
  try {
    health = await probe.auth('health');
  } catch (e) {
    lines.push({
      status: 'fail',
      label: 'project reachable',
      detail: `network error — ${(e as Error).message}. Check EXPO_PUBLIC_SUPABASE_URL and that the project isn't paused.`,
    });
    return { lines, reachable: false };
  }
  if (!health.ok) {
    lines.push({
      status: 'fail',
      label: 'project reachable',
      detail: `auth health returned HTTP ${health.status}${health.status === 401 ? ' — the anon key was rejected' : ''}`,
    });
    return { lines, reachable: false };
  }
  lines.push({ status: 'pass', label: 'project reachable (auth health OK)' });

  // The app's only sign-in path is phone OTP; sync can't start without it.
  try {
    const settings = await probe.auth('settings');
    const phone = (settings.body as { external?: { phone?: boolean } } | null)?.external?.phone;
    if (phone === true) lines.push({ status: 'pass', label: 'phone auth provider enabled' });
    else if (phone === false)
      lines.push({
        status: 'warn',
        label: 'phone auth provider enabled',
        detail: 'disabled — sign-in (and therefore sync) won\'t work. Auth → Providers → Phone.',
      });
    else lines.push({ status: 'warn', label: 'phone auth provider enabled', detail: 'could not read auth settings' });
  } catch {
    lines.push({ status: 'warn', label: 'phone auth provider enabled', detail: 'could not read auth settings' });
  }

  return { lines, reachable: true };
}

export async function runHealthCheck(probe: HealthProbe, checks = MIGRATION_CHECKS): Promise<HealthReport> {
  const { lines: connection, reachable } = await checkConnection(probe);
  if (!reachable) return { connection, migrations: [], appliedThrough: null, ok: false };

  const migrations: MigrationReport[] = [];
  for (const m of checks) {
    const lines: CheckLine[] = [];
    for (const x of m.expect) lines.push(await checkExpectation(probe, x));
    migrations.push({ migration: m.migration, lines, ok: lines.every((l) => l.status !== 'fail') });
  }

  let appliedThrough: string | null = null;
  for (const m of migrations) {
    if (!m.ok) break;
    appliedThrough = m.migration;
  }

  const ok = connection.every((l) => l.status !== 'fail') && migrations.every((m) => m.ok);
  return { connection, migrations, appliedThrough, ok };
}

/**
 * Flags a key that must never ship in an EXPO_PUBLIC_* var: a legacy JWT whose
 * role is service_role, or a new-style `sb_secret_` key. Returns null if fine.
 */
export function keyWarning(key: string): string | null {
  if (key.startsWith('sb_secret_')) return 'this is a SECRET key — use the publishable/anon key; EXPO_PUBLIC_* vars ship in the app bundle';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const json = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      if (json?.role === 'service_role')
        return 'this is the service_role key — use the anon key; EXPO_PUBLIC_* vars ship in the app bundle';
    } catch {
      // Not a decodable JWT; let the server decide whether it's valid.
    }
  }
  return null;
}
