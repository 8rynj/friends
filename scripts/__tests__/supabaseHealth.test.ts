import {
  HealthProbe,
  MIGRATION_CHECKS,
  ProbeError,
  keyWarning,
  runHealthCheck,
} from '../supabaseHealth';

/**
 * A fake PostgREST: `tables` maps table → its columns; `fns` maps function →
 * its overloads' argument names. A call matches an overload when its argument
 * names are a subset of it (i.e. the rest have defaults), like PostgREST.
 */
function fakeProbe(opts: {
  tables: Record<string, string[]>;
  fns: Record<string, string[][]>;
  phone?: boolean;
  healthStatus?: number;
  keyRejected?: boolean;
}): HealthProbe {
  const rejected: ProbeError = { message: 'Invalid API key', status: 401 };
  return {
    async select(table, columns) {
      if (opts.keyRejected) return { error: rejected };
      const cols = opts.tables[table];
      if (!cols) return { error: { code: 'PGRST205', message: `Could not find the table 'public.${table}'` } };
      if (columns !== '*') {
        const bad = columns.split(',').find((c) => !cols.includes(c));
        if (bad) return { error: { code: '42703', message: `column ${table}.${bad} does not exist` } };
      }
      return { error: null };
    },
    async rpc(fn, args) {
      if (opts.keyRejected) return { error: rejected };
      const names = Object.keys(args);
      const match = (opts.fns[fn] ?? []).some((sig) => names.every((n) => sig.includes(n)));
      if (!match) return { error: { code: 'PGRST202', message: `Could not find the function public.${fn}` } };
      // Real functions mostly raise for an anon caller — still proves existence.
      return { error: { code: 'P0001', message: 'not signed in' } };
    },
    async auth(path) {
      if (path === 'health') {
        const status = opts.healthStatus ?? 200;
        return { ok: status === 200, status, body: {} };
      }
      return { ok: true, status: 200, body: { external: { phone: opts.phone ?? true } } };
    },
  };
}

const T = (cols: string[] = ['id']) => cols;
const baseTables = {
  profiles: T(),
  connections: T(['id', 'met_context']),
  connection_members: T(),
  contact_log: T(),
  handles: T(),
  nudges: T(),
  pending_connections: T(),
};
const baseFns = {
  search_profiles: [['q']],
  log_outreach: [['p_connection', 'p_what']],
};

const fullySchema = {
  tables: {
    ...baseTables,
    connections: T(['id']),
    requests: T(['id', 'message']),
    push_tokens: T(),
    crushes: T(),
    connection_notes: T(['connection_id', 'owner_id', 'body']),
    connect_codes: T(),
  },
  fns: {
    ...baseFns,
    accept_request: [['p_request', 'my_shares']],
    get_profile_preview: [['p_id']],
    preview_pending_connection: [['p_token']],
    claim_pending_connection: [['p_token', 'my_shares']],
    list_incoming_requests: [[]],
    confirm_connection: [['other', 'my_shares', 'p_method']],
    toggle_crush: [['p_connection']],
    preview_connect_code: [['p_code']],
    redeem_connect_code: [['p_code', 'my_shares']],
  },
};

describe('runHealthCheck', () => {
  it('passes a project with every migration through 0007 applied', async () => {
    const report = await runHealthCheck(fakeProbe(fullySchema));
    const failures = report.migrations.flatMap((m) => m.lines.filter((l) => l.status !== 'pass'));
    expect(failures).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.appliedThrough).toBe('0007_expiring_connect_codes');
  });

  it('reports a project stopped at 0006 (no expiring codes yet)', async () => {
    const report = await runHealthCheck(
      fakeProbe({
        tables: { ...fullySchema.tables, connect_codes: undefined as unknown as string[] },
        fns: { ...fullySchema.fns, preview_connect_code: undefined as unknown as string[][], redeem_connect_code: undefined as unknown as string[][] },
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.appliedThrough).toBe('0006_notes_drop_met_context');
  });

  it('reports a project stopped at 0005 (met_context + old overload still there)', async () => {
    const report = await runHealthCheck(
      fakeProbe({
        tables: {
          ...fullySchema.tables,
          connections: T(['id', 'met_context']),
          requests: T(['id', 'note', 'met_context']),
          connection_notes: undefined as unknown as string[],
        },
        fns: {
          ...fullySchema.fns,
          confirm_connection: [['other', 'my_shares', 'p_method', 'p_met_context']],
        },
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.appliedThrough).toBe('0005_crush');
    const m6 = report.migrations.find((m) => m.migration.startsWith('0006'))!;
    expect(m6.lines.filter((l) => l.status === 'fail').map((l) => l.label)).toEqual([
      'table connection_notes (connection_id,owner_id,body)',
      'table requests (message)',
      'connections.met_context dropped',
      'requests.met_context dropped',
      'rpc confirm_connection(other, p_met_context) removed',
    ]);
  });

  it('reports only the baseline applied', async () => {
    const report = await runHealthCheck(fakeProbe({ tables: baseTables, fns: baseFns }));
    expect(report.appliedThrough).toBe('0001_baseline');
    expect(report.migrations.find((m) => m.migration === '0002_extend')!.ok).toBe(false);
  });

  it('stops early when the project is unreachable', async () => {
    const report = await runHealthCheck(fakeProbe({ ...fullySchema, healthStatus: 503 }));
    expect(report.ok).toBe(false);
    expect(report.migrations).toEqual([]);
    expect(report.connection[0].status).toBe('fail');
  });

  it('never treats a rejected key as "function exists"', async () => {
    const report = await runHealthCheck(fakeProbe({ ...fullySchema, keyRejected: true }));
    expect(report.ok).toBe(false);
    expect(report.appliedThrough).toBeNull();
    const rpcLines = report.migrations.flatMap((m) => m.lines).filter((l) => l.label.startsWith('rpc ') && !l.label.endsWith('removed'));
    expect(rpcLines.every((l) => l.status === 'fail')).toBe(true);
  });

  it('warns (but does not fail) when the phone provider is off', async () => {
    const report = await runHealthCheck(fakeProbe({ ...fullySchema, phone: false }));
    expect(report.connection.find((l) => l.label.startsWith('phone'))!.status).toBe('warn');
    expect(report.ok).toBe(true);
  });
});

describe('MIGRATION_CHECKS', () => {
  it('covers every migration file in supabase/migrations', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const files = fs
      .readdirSync(path.join(__dirname, '../../supabase/migrations'))
      .filter((f: string) => f.endsWith('.sql'))
      .map((f: string) => f.replace(/\.sql$/, ''))
      .sort();
    expect(MIGRATION_CHECKS.map((m) => m.migration)).toEqual(files);
  });
});

describe('keyWarning', () => {
  const jwt = (payload: object) =>
    ['e30', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.');

  it('flags service_role and secret keys', () => {
    expect(keyWarning(jwt({ role: 'service_role' }))).toMatch(/service_role/);
    expect(keyWarning('sb_secret_abc')).toMatch(/SECRET/);
  });

  it('accepts anon and publishable keys', () => {
    expect(keyWarning(jwt({ role: 'anon' }))).toBeNull();
    expect(keyWarning('sb_publishable_abc')).toBeNull();
  });
});
