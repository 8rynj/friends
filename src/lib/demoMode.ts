/**
 * Demo builds (`npm run build:android:demo`, eas.json `demo` profile) are a
 * shareable, offline showcase: mock data, no sign-in, no Supabase, and a blank
 * profile so whoever installs it goes through onboarding as themselves instead
 * of opening the app as the seeded developer profile. Set at bundle time via
 * `EXPO_PUBLIC_KNOWABLE_DEMO=1`; it wins over any Supabase vars in the build's
 * EAS environment.
 */
export const isDemoBuild = process.env.EXPO_PUBLIC_KNOWABLE_DEMO === '1';
