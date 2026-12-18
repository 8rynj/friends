/**
 * QR bump (Spec §5B Method 1, camera version). Two halves:
 *
 * - "My code" shows a QR of `knowable:<my id>` (src/lib/connectCode.ts), the
 *   same text an NFC sticker carries.
 * - "Scan theirs" reads the other person's code with expo-camera, then runs
 *   the same path as an NFC bump: `previewCandidate` → an explicit Connect
 *   tap → `confirmNfcConnection(candidate, 'qr')` → /icebreaker.
 *
 * Unlike NFC this works iPhone to iPhone (iPhones can't act as an NFC tag for
 * each other) and in the free-signing build, since the camera needs no paid
 * entitlement.
 *
 * In a live build the QR carries an expiring code from `issue_connect_code`
 * (`knowable:code:<code>`), never the profile id: it lasts 5 minutes, the
 * screen swaps in a new one before then, and each new one retires the last,
 * so a screenshot stops working. Scanning one goes `previewConnectCode` →
 * Connect tap → `redeemConnectCode`. Offline (mock) builds keep the plain
 * `knowable:<id>` form against the mock pool.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { Avatar, Button, CollageCard, OutlineText } from '../src/components';
import { border, colors, palette, spacing, type } from '../src/theme';
import { CandidatePreview, useStore } from '../src/store/useStore';
import { encodeConnectCode, encodeTimedCode, parseScannedCode } from '../src/lib/connectCode';
import { isSupabaseConfigured } from '../src/lib/supabase';

/** Swap in a fresh code this long before the current one expires. */
const REFRESH_MARGIN_MS = 15_000;

type Mode = 'show' | 'scan';
type ScanStatus = 'scanning' | 'checking' | 'confirm' | 'error';

export default function QrScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const myId = useStore((s) => s.user.id);
  const connections = useStore((s) => s.connections);
  const previewCandidate = useStore((s) => s.previewCandidate);
  const confirmNfcConnection = useStore((s) => s.confirmNfcConnection);
  const issueConnectCode = useStore((s) => s.issueConnectCode);
  const previewConnectCode = useStore((s) => s.previewConnectCode);
  const redeemConnectCode = useStore((s) => s.redeemConnectCode);
  const [permission, requestPermission] = useCameraPermissions();

  const [mode, setMode] = useState<Mode>('show');
  const [status, setStatus] = useState<ScanStatus>('scanning');
  const [found, setFound] = useState<CandidatePreview | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // The timed code a confirmed scan will redeem (live builds only).
  const [scannedCode, setScannedCode] = useState<string | null>(null);

  // Live "My code": an expiring code, replaced shortly before it runs out.
  const [issued, setIssued] = useState<{ code: string; expiresAt: string } | null>(null);
  const [issueFailed, setIssueFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const issuing = useRef(false);

  const issue = async () => {
    if (issuing.current) return;
    issuing.current = true;
    const next = await issueConnectCode();
    issuing.current = false;
    setIssued(next);
    setIssueFailed(!next);
  };

  useEffect(() => {
    if (!isSupabaseConfigured || mode !== 'show') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [mode]);

  const msLeft = issued ? new Date(issued.expiresAt).getTime() - now : 0;
  useEffect(() => {
    if (!isSupabaseConfigured || mode !== 'show' || issueFailed) return;
    if (!issued || msLeft < REFRESH_MARGIN_MS) issue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, issued, msLeft < REFRESH_MARGIN_MS, issueFailed]);
  // onBarcodeScanned fires many times a second while a code is in frame, so
  // a ref (not state) guards against handling the same code twice.
  const handling = useRef(false);

  const fail = (message: string) => {
    setErrorMessage(message);
    setStatus('error');
  };

  const onScanned = async ({ data }: BarcodeScanningResult) => {
    if (handling.current) return;
    handling.current = true;
    setStatus('checking');
    const scanned = parseScannedCode(data);
    if (!scanned) return fail("That isn't a Knowable code.");
    if (scanned.kind === 'person' && scanned.id === myId) return fail("That's your own code. Scan the other person's.");
    // A live build only trusts expiring codes; a bare profile id could be an old screenshot.
    if (isSupabaseConfigured && scanned.kind === 'person') {
      return fail('That code is out of date. Ask them to open My code again.');
    }
    if (!isSupabaseConfigured && scanned.kind === 'timed') return fail("That code is from the live app, so it won't work here.");
    try {
      const candidate =
        scanned.kind === 'timed' ? await previewConnectCode(scanned.code) : await previewCandidate(scanned.id);
      if (!candidate) {
        return fail(
          scanned.kind === 'timed'
            ? "That code has expired or isn't valid. Ask them to show it again."
            : "We couldn't find that person.",
        );
      }
      if (connections.some((c) => c.id === candidate.id)) {
        return fail(`You're already connected with ${candidate.name.split(' ')[0]}.`);
      }
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setScannedCode(scanned.kind === 'timed' ? scanned.code : null);
      setFound(candidate);
      setStatus('confirm');
    } catch {
      fail("Couldn't look that code up. Check your connection and try again.");
    }
  };

  const scanAgain = () => {
    setFound(null);
    setScannedCode(null);
    setErrorMessage(null);
    setStatus('scanning');
    handling.current = false;
  };

  // Scanning only identifies who's there; nothing connects until this tap.
  const confirmConnect = async () => {
    if (!found) return;
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const id = scannedCode ? await redeemConnectCode(scannedCode) : await confirmNfcConnection(found, 'qr');
    if (id) {
      router.replace(`/icebreaker?id=${id}`);
    } else {
      fail(
        scannedCode
          ? "Couldn't connect. Their code may have just expired, so ask them to show it again."
          : "Couldn't connect right now. Give it another try.",
      );
    }
  };

  const tab = (key: Mode, label: string) => (
    <Pressable
      key={key}
      onPress={() => {
        setMode(key);
        scanAgain();
      }}
      accessibilityRole="tab"
      accessibilityState={{ selected: mode === key }}
      style={{
        flex: 1,
        paddingVertical: 10,
        alignItems: 'center',
        borderRadius: 999,
        borderWidth: border.small,
        borderColor: colors.border,
        backgroundColor: mode === key ? palette.navy : colors.cream,
      }}
    >
      <Text style={[type.cardTitle, { fontSize: 15, color: mode === key ? palette.offWhite : colors.nearBlack }]}>{label}</Text>
    </Pressable>
  );

  const renderMyCode = () => {
    const live = isSupabaseConfigured;
    if (live && issueFailed) {
      return (
        <CollageCard background={colors.cream} rotate="-0.4deg" style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Text style={[type.cardTitle, { color: colors.nearBlack, textAlign: 'center' }]}>Couldn't make your code</Text>
          <Text style={[type.body, { color: colors.textMutedOnLight, marginTop: 4, textAlign: 'center' }]}>
            Check your connection and try again.
          </Text>
          <Button label="Try again" variant="primary" onPress={() => setIssueFailed(false)} style={{ marginTop: spacing.md }} />
        </CollageCard>
      );
    }
    const value = live ? (issued ? encodeTimedCode(issued.code) : null) : encodeConnectCode(myId);
    const secondsLeft = Math.max(0, Math.ceil((msLeft - REFRESH_MARGIN_MS) / 1000));
    return (
      <CollageCard background={colors.cream} rotate="-0.5deg" taped style={{ alignItems: 'center', paddingVertical: 24 }}>
        <View accessible accessibilityLabel="Your Knowable connect code" style={{ width: 236, height: 236, alignItems: 'center', justifyContent: 'center' }}>
          {value ? (
            <QRCode value={value} size={220} color={colors.nearBlack} backgroundColor={colors.cream} quietZone={8} />
          ) : (
            <Text style={[type.body, { color: colors.textMutedOnLight }]}>Making your code…</Text>
          )}
        </View>
        <Text style={[type.cardTitle, { color: colors.nearBlack, marginTop: spacing.md, textAlign: 'center' }]}>
          Have them scan this
        </Text>
        <Text style={[type.body, { color: colors.textMutedOnLight, marginTop: 4, textAlign: 'center' }]}>
          {live
            ? `They open Add a person, then Scan theirs. This code changes every few minutes, so a photo of it stops working.${
                issued ? ` New code in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}.` : ''
              }`
            : 'They open Add a person, then Scan theirs.'}
        </Text>
      </CollageCard>
    );
  };

  const renderScanner = () => {
    if (!permission) return null; // still asking the OS what it already knows
    if (!permission.granted) {
      return (
        <CollageCard background={colors.cream} rotate="-0.4deg" style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Text style={[type.cardTitle, { color: colors.nearBlack, textAlign: 'center' }]}>Camera access needed</Text>
          <Text style={[type.body, { color: colors.textMutedOnLight, marginTop: 4, textAlign: 'center' }]}>
            Knowable only uses the camera to read the other person's code.
          </Text>
          <Button
            label={permission.canAskAgain ? 'Allow camera' : 'Open Settings'}
            variant="primary"
            onPress={permission.canAskAgain ? () => requestPermission() : () => Linking.openSettings()}
            style={{ marginTop: spacing.md }}
          />
        </CollageCard>
      );
    }
    return (
      <View
        style={{
          aspectRatio: 1,
          borderRadius: 16,
          overflow: 'hidden',
          borderWidth: border.small,
          borderColor: colors.border,
          backgroundColor: colors.nearBlack,
        }}
      >
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={status === 'scanning' ? onScanned : undefined}
        />
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.appBg }}>
      <View
        style={{
          paddingTop: insets.top + 12,
          paddingHorizontal: spacing.screen,
          paddingBottom: spacing.sm,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: spacing.md,
        }}
      >
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={{
            width: 44, height: 44, borderRadius: 22, marginTop: 6,
            backgroundColor: colors.cream, borderWidth: border.small, borderColor: colors.border,
            alignItems: 'center', justifyContent: 'center',
          }}
        >
          <Text allowFontScaling={false} style={{ fontSize: 18, color: colors.nearBlack, lineHeight: 20 }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[type.display, { color: colors.nearBlack }]}>Connect by</Text>
          <OutlineText fontSize={32} stroke={colors.nearBlack} strokeWidth={2}>
            code
          </OutlineText>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.screen,
          paddingTop: spacing.md,
          paddingBottom: insets.bottom + 40,
          gap: spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm }}>
          {tab('show', 'My code')}
          {tab('scan', 'Scan theirs')}
        </View>

        {mode === 'show' ? (
          renderMyCode()
        ) : (
          <>
            {renderScanner()}
            <Text style={[type.body, { color: colors.textMutedOnLight, textAlign: 'center' }]}>
              Point your camera at their code. You'll confirm before anything connects.
            </Text>
          </>
        )}
      </ScrollView>

      <Modal
        visible={mode === 'scan' && (status === 'confirm' || status === 'error')}
        transparent
        animationType="fade"
        onRequestClose={scanAgain}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(20,18,14,0.6)',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: spacing.screen,
          }}
        >
          {status === 'confirm' && found && (
            <CollageCard background={palette.cream} rotate="0.5deg" taped style={{ alignItems: 'center', paddingVertical: 26 }}>
              <Avatar name={found.name} color={found.avatarColor} size={64} shadowed />
              <Text style={[type.cardTitle, { color: colors.nearBlack, marginTop: 12, textAlign: 'center' }]}>
                Connect with {found.name}?
              </Text>
              <View style={{ gap: spacing.sm, marginTop: spacing.md, alignSelf: 'stretch' }}>
                <Button label="Connect" variant="primary" fullWidth onPress={confirmConnect} />
                <Button label="Not now" variant="secondary" fullWidth onPress={scanAgain} />
              </View>
            </CollageCard>
          )}

          {status === 'error' && (
            <CollageCard background={palette.orange} rotate="0.4deg" style={{ alignItems: 'center', paddingVertical: 24 }}>
              <Text style={[type.cardTitle, { color: colors.nearBlack, textAlign: 'center' }]}>{errorMessage}</Text>
              <Button label="Scan again" variant="secondary" onPress={scanAgain} style={{ marginTop: spacing.md }} />
            </CollageCard>
          )}
        </View>
      </Modal>
    </View>
  );
}
