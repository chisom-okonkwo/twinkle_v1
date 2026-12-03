import { AppearanceProvider, useAppearance } from '../components/design/appearance';
import { CaptureConnectionsProvider } from '../providers/capture-connections-provider';
import { Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';

import { stillFonts } from '../components/design/still-fonts';
import { ActivityIndicator, Text } from 'react-native';

import { Screen, useUIStyles } from '../components/ui';
import { configurationError } from '../lib/supabase';
import { RecallNotificationBridge } from '../components/recall-notification-bridge';
import { AuthProvider, useAuth } from '../providers/auth-provider';

function Routes() {
  const styles = useUIStyles();
  const { colors } = useAppearance();

  const { session, loading } = useAuth();
  const segments = useSegments();
  const isDesignPreview = segments[0] === 'preview';
  if (configurationError && !isDesignPreview)
    return (
      <Screen>
        <Text style={styles.title}>Set up Twinkle</Text>
        <Text style={styles.subtitle}>{configurationError}</Text>
      </Screen>
    );
  if (loading && !isDesignPreview)
    return (
      <Screen>
        <ActivityIndicator accessibilityLabel="Restoring your session" />
      </Screen>
    );
  return (
    <CaptureConnectionsProvider key={session?.user.id ?? 'signed-out'}>
      {session ? <RecallNotificationBridge key={session.user.id} userId={session.user.id} /> : null}
      <Stack screenOptions={{ headerShown: false,contentStyle:{backgroundColor:colors.paper} }}>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(session)}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="note" />
          <Stack.Screen name="search" />
          <Stack.Screen name="twin" />
          <Stack.Screen name="discover" />
          <Stack.Screen name="themes" />
          <Stack.Screen name="home-discovery" />
          <Stack.Screen name="reflect" />
          <Stack.Screen name="import" />
          <Stack.Screen name="flashback" />
          <Stack.Screen name="recall-settings" />
        </Stack.Protected>
        <Stack.Screen name="preview" />
      </Stack>
    </CaptureConnectionsProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(stillFonts);
  return (
    <AuthProvider><AppearanceProvider>
      <StatusBar style="dark" />
      {fontsLoaded || fontError ? <Routes /> : <Screen><ActivityIndicator accessibilityLabel="Opening your space" /></Screen>}
    </AppearanceProvider></AuthProvider>
  );
}
