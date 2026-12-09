/**
 * `npm run check:supabase` — is the configured Supabase project reachable, and
 * has every migration in supabase/migrations/ been applied?
 *
 * Reads EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY the same way
 * Expo does: the shell environment wins, then .env.local, then .env. Uses only
 * the anon key and never writes (see scripts/supabaseHealth.ts for how each
 * probe stays read-only). Exits 0 when everything passes, 1 otherwise —
 * including when Supabase isn't configured at all, since the app then runs on
 * mock data.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { HealthProbe, CheckLine, keyWarning, runHealthCheck } from './supabaseHealth';

const root = resolve(__dirname, '..');
const loaded: string[] = [];
// process.loadEnvFile never overrides vars already set, so load highest priority first.
for (const name of ['.env.local', '.env']) {
  const p = resolve(root, name);
  if (existsSync(p)) {
    process.loadEnvFile(p);
    loaded.push(name);
  }
}

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number, s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const ICON = { pass: paint(32, '✔'), fail: paint(31, '✘'), warn: paint(33, '!') } as const;
const print = (l: CheckLine) =>
  console.log(`  ${ICON[l.status]} ${l.label}${l.detail ? paint(2, ` — ${l.detail}`) : ''}`);

async function main(): Promise<number> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

  console.log(paint(1, 'Supabase health check'));
  console.log(paint(2, `  env files: ${loaded.length ? loaded.join(', ') : 'none found (using shell env only)'}`));

  if (!url || !key) {
    const missing = [!url && 'EXPO_PUBLIC_SUPABASE_URL', !key && 'EXPO_PUBLIC_SUPABASE_ANON_KEY'].filter(Boolean);
    console.log(`  ${ICON.fail} not configured — ${missing.join(' and ')} unset`);
    console.log('\n  The app is running on MOCK DATA (no network, no sign-in).');
    console.log('  To go live: cp .env.example .env.local, fill both vars from Supabase → Settings → API.');
    return 1;
  }

  let host = url;
  try {
    host = new URL(url).host;
  } catch {
    console.log(`  ${ICON.fail} EXPO_PUBLIC_SUPABASE_URL is not a valid URL: ${url}`);
    return 1;
  }
  console.log(paint(2, `  project: ${host}\n`));

  const danger = keyWarning(key);
  if (danger) console.log(`  ${ICON.fail} EXPO_PUBLIC_SUPABASE_ANON_KEY — ${danger}\n`);

  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const base = url.replace(/\/+$/, '');

  const probe: HealthProbe = {
    async select(table, columns) {
      const { error, status } = await client.from(table).select(columns).limit(0);
      return { error: error ? { code: error.code, message: error.message, status } : null };
    },
    async rpc(fn, args) {
      const { error, status } = await client.rpc(fn, args, { get: true });
      return { error: error ? { code: error.code, message: error.message, status } : null };
    },
    async auth(path) {
      const res = await fetch(`${base}/auth/v1/${path}`, { headers: { apikey: key } });
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        // non-JSON body; status is what matters
      }
      return { ok: res.ok, status: res.status, body };
    },
  };

  const report = await runHealthCheck(probe);

  console.log(paint(1, 'Connection'));
  report.connection.forEach(print);

  for (const m of report.migrations) {
    console.log(paint(1, `\n${m.ok ? ICON.pass : ICON.fail} ${m.migration}`));
    m.lines.forEach(print);
  }

  const latest = report.migrations[report.migrations.length - 1]?.migration;
  console.log('');
  if (report.ok && !danger) {
    console.log(paint(32, `PASS — live Supabase at ${host}, migrations applied through ${latest}.`));
    return 0;
  }
  if (report.migrations.length) {
    console.log(
      paint(
        31,
        `FAIL — ${report.appliedThrough ? `applied through ${report.appliedThrough}` : 'no migrations detected'}` +
          `; expected through ${latest}.`,
      ),
    );
    console.log('Run the missing files from supabase/migrations/ in order in the SQL editor (they are idempotent).');
  } else {
    console.log(paint(31, 'FAIL — could not reach the project; see above.'));
  }
  return 1;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(paint(31, `FAIL — unexpected error: ${(e as Error).stack ?? e}`));
    process.exit(1);
  },
);
