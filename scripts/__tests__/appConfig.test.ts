// Guards app.config.js's "EAS release builds must be on live Supabase" check:
// a shared APK/IPA that silently falls back to mock data is the failure mode.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { assertLiveBackendForEasRelease } = require('../../app.config.js') as {
  assertLiveBackendForEasRelease: (env: Record<string, string | undefined>) => void;
};

const LIVE = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://abcd1234.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_x',
};

describe('assertLiveBackendForEasRelease', () => {
  it('ignores local and CI config evaluation (not on an EAS worker)', () => {
    expect(() => assertLiveBackendForEasRelease({})).not.toThrow();
    expect(() => assertLiveBackendForEasRelease({ EAS_BUILD_PROFILE: 'preview' })).not.toThrow();
  });

  it('allows dev-client builds on mock data', () => {
    expect(() =>
      assertLiveBackendForEasRelease({ EAS_BUILD: 'true', EAS_BUILD_PROFILE: 'development' }),
    ).not.toThrow();
  });

  it('allows the demo profile, which is mock-only on purpose', () => {
    expect(() =>
      assertLiveBackendForEasRelease({
        EAS_BUILD: 'true',
        EAS_BUILD_PROFILE: 'demo',
        EXPO_PUBLIC_KNOWABLE_DEMO: '1',
      }),
    ).not.toThrow();
    expect(() =>
      assertLiveBackendForEasRelease({ EAS_BUILD: 'true', EAS_BUILD_PROFILE: 'demo' }),
    ).toThrow();
  });

  it('fails preview and production builds without Supabase vars', () => {
    for (const profile of ['preview', 'production']) {
      expect(() =>
        assertLiveBackendForEasRelease({ EAS_BUILD: 'true', EAS_BUILD_PROFILE: profile }),
      ).toThrow(/EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY/);
    }
    expect(() =>
      assertLiveBackendForEasRelease({
        EAS_BUILD: 'true',
        EAS_BUILD_PROFILE: 'preview',
        ...LIVE,
        EXPO_PUBLIC_SUPABASE_ANON_KEY: '  ',
      }),
    ).toThrow(/EXPO_PUBLIC_SUPABASE_ANON_KEY/);
  });

  it('passes a preview build with both vars set', () => {
    expect(() =>
      assertLiveBackendForEasRelease({ EAS_BUILD: 'true', EAS_BUILD_PROFILE: 'preview', ...LIVE }),
    ).not.toThrow();
  });
});
