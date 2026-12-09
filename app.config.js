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
  if (!FREE_SIGNING) return config;
  const plugins = (config.plugins ?? []).filter(
    (p) => (Array.isArray(p) ? p[0] : p) !== 'react-native-nfc-manager',
  );
  // First on purpose: config-plugin mods run in reverse order of
  // registration, so the first-listed plugin's entitlements mod runs last,
  // after expo-notifications has added aps-environment.
  return { ...config, plugins: [withoutPaidEntitlements, ...plugins] };
};
