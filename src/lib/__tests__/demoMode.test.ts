// A demo build must seed a blank, not-yet-onboarded profile on mock data,
// even when Supabase vars are present in the build environment.
describe('demo build', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.resetModules();
  });

  function load(env: Record<string, string>) {
    process.env = { ...saved, ...env };
    let out: { store: typeof import('../../store/useStore'); supabase: typeof import('../supabase') } | undefined;
    jest.isolateModules(() => {
      out = { store: require('../../store/useStore'), supabase: require('../supabase') };
    });
    return out!;
  }

  const live = {
    EXPO_PUBLIC_SUPABASE_URL: 'https://abcd1234.supabase.co',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_x',
  };

  it('starts in onboarding with a blank profile and ignores Supabase vars', () => {
    const { store, supabase } = load({ EXPO_PUBLIC_KNOWABLE_DEMO: '1', ...live });
    const s = store.useStore.getState();
    expect(s.onboarded).toBe(false);
    expect(s.user.name).toBe('');
    expect(s.user.handles).toEqual([]);
    expect(s.connections.length).toBeGreaterThan(0);
    expect(supabase.isSupabaseConfigured).toBe(false);
    expect(supabase.backendMode.kind).toBe('mock');
  });

  it('leaves normal builds unchanged', () => {
    const { store, supabase } = load(live);
    expect(store.useStore.getState().onboarded).toBe(true);
    expect(store.useStore.getState().user.name).not.toBe('');
    expect(supabase.isSupabaseConfigured).toBe(true);
  });
});
