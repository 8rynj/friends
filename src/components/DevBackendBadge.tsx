/**
 * DevBackendBadge — a small pill pinned to the top-right corner in development
 * builds only, saying whether the app is on mock data or a live Supabase
 * project (src/lib/backendMode.ts). Renders nothing in release builds
 * (`__DEV__` is false), and ignores touches so it can never block navigation.
 */
import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backendMode } from '../lib/supabase';
import { Pill } from './Pill';

export function DevBackendBadge() {
  const insets = useSafeAreaInsets();
  if (!__DEV__) return null;
  return (
    <View
      pointerEvents="none"
      accessibilityLabel={`Development build: ${backendMode.label}`}
      style={{ position: 'absolute', top: insets.top + 4, right: 8, opacity: 0.85, zIndex: 1000 }}
    >
      <Pill label={backendMode.label} variant={backendMode.kind === 'live' ? 'connected' : 'dark'} />
    </View>
  );
}
