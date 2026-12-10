/**
 * Dynamic wrapper around app.json (which stays the source of truth).
 *
 * KNOWABLE_FREE_SIGNING=1 makes a dev build that a free Apple ID ("Personal
 * Team") can sign onto a real iPhone. Personal Teams can't hold the NFC Tag
 * Reading or Push Notifications capabilities, so Xcode refuses to sign any
 * build whose entitlements ask for them. With the flag set:
 *   - the react-native-nfc-manager plugin is dropped (no NFC entitlement or
 *     usage string). The JS module still links, but tapConnect.ts's
 *     isNfcAvailable() resolves false, so bump shows "NFC isn't available"
 *     instead of crashing.
 *   - aps-environment is stripped. expo-notifications is auto-applied by
 *     prebuild even when it isn't listed, so the key is deleted after every
 *     other plugin has run, instead of removing the plugin. Local nudge
 *     reminders still work; remote push (already not live, there's no EAS
 *     project id) just stays off.
 *
 * Use it only for local test builds:
 *   KNOWABLE_FREE_SIGNING=1 npx expo prebuild -p ios --clean
 *   KNOWABLE_FREE_SIGNING=1 npx expo run:ios --device
 * Never for EAS/TestFlight builds, which need the real entitlements.
 */
const { withEntitlementsPlist } = require('expo/config-plugins');

const FREE_SIGNING = process.env.KNOWABLE_FREE_SIGNING === '1';

/**
 * Release builds on EAS must point at live Supabase. `.env.local` is
 * gitignored, so EAS never uploads it: without the vars set as EAS
 * environment variables (`eas env:set ... --environment preview`), a cloud
 * build silently bundles mock data and skips sign-in. EAS_BUILD /
 * EAS_BUILD_PROFILE only exist on the EAS worker (not when eas-cli reads this
 * file locally), so this fails the cloud build early, before any APK/IPA
 * exists, and never affects local dev, CI, or dev-client builds.
 */
function assertLiveBackendForEasRelease(env = process.env) {
  if (env.EAS_BUILD !== 'true') return;
  if (env.EAS_BUILD_PROFILE === 'development') return;
  // Demo builds are mock-only on purpose (src/lib/demoMode.ts).
  if (env.EXPO_PUBLIC_KNOWABLE_DEMO === '1') return;
  const missing = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'].filter(
    (name) => !env[name] || !env[name].trim(),
  );
  if (missing.length === 0) return;
  throw new Error(
    `EAS "${env.EAS_BUILD_PROFILE}" build is missing ${missing.join(' and ')}, so it would ship on mock data. ` +
      'Set them for this profile\'s EAS environment, e.g. ' +
      '`npx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_URL --value <url> --environment preview --visibility plaintext`, then rebuild.',
  );
}

const STRIPPED_ENTITLEMENTS = [
  'aps-environment',
  'com.apple.developer.nfc.readersession.formats',
  'com.apple.developer.nfc.readersession.iso7816.select-identifiers',
  'com.apple.developer.nfc.readersession.felica.systemcodes',
];

function withoutPaidEntitlements(config) {
  return withEntitlementsPlist(config, (c) => {
    for (const key of STRIPPED_ENTITLEMENTS) delete c.modResults[key];
    return c;
  });
}

module.exports = ({ config }) => {
  assertLiveBackendForEasRelease();
  if (!FREE_SIGNING) return config;
  const plugins = (config.plugins ?? []).filter(
    (p) => (Array.isArray(p) ? p[0] : p) !== 'react-native-nfc-manager',
  );
  // First on purpose: config-plugin mods run in reverse order of
  // registration, so the first-listed plugin's entitlements mod runs last,
  // after expo-notifications has added aps-environment.
  return { ...config, plugins: [withoutPaidEntitlements, ...plugins] };
};

module.exports.assertLiveBackendForEasRelease = assertLiveBackendForEasRelease;
